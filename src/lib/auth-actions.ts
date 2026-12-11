"use server";

import { randomUUID } from "node:crypto";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { deviceName, endSession, LockedError, limit, openSession, Problem, provePasscode, readSession, requireOpen, secret, setCookie, site, startSession } from "./auth";
import { hashPasscode, keyed, newRecoveryCode, readRecoveryCode, weakPasscode } from "./codes";
import { db, SEED_CATEGORIES } from "./db";
import { seedSample } from "./sample";
import { AVATAR, ROLES } from "./profile";
import { run } from "./run";

const nameSchema = z.string().trim().min(1).max(40);
const aboutSchema = z.object({
  avatar: z.string().regex(AVATAR),
  role: z.enum(ROLES.map((r) => r.value) as [string, ...string[]]).nullable(),
  // A real date of birth: after 1900 and not in the future.
  birthday: z.iso.date().refine((d) => d >= "1900-01-01" && d <= new Date().toISOString().slice(0, 10)).nullable(),
});
export type About = z.infer<typeof aboutSchema>;

async function saveAbout(userId: string, about: About) {
  const a = aboutSchema.parse(about);
  await (await db()).query(`update users set avatar = $2, role = $3, birthday = $4 where id = $1`, [userId, a.avatar, a.role, a.birthday]);
}

async function newPasscode(passcode: string) {
  if (!/^\d{6}$/.test(passcode)) throw new Problem("Use six digits.");
  if (weakPasscode(passcode)) throw new Problem("That passcode is too easy to guess. Try another.");
  return hashPasscode(secret(), passcode);
}
const recoveryHash = (code: string) => keyed(secret(), "recovery", readRecoveryCode(code)!);

async function createUser(name: string, passcode: string) {
  const { salt, hash } = await newPasscode(passcode);
  const id = randomUUID();
  const recovery = newRecoveryCode();
  await (await db()).tx(async (q) => {
    await q(`insert into users (id, name, pass_salt, pass_hash, recovery_hash) values ($1,$2,$3,$4,$5)`, [id, name, salt, hash, recoveryHash(recovery)]);
    await q(`${SEED_CATEGORIES} and u.id = $1`, [id]);
  });
  await startSession(id);
  return { id, recovery };
}

export async function createProfile(name: string, passcode: string, invite: string, about?: About) {
  return run(async () => {
    const clean = nameSchema.parse(name);
    if (about) aboutSchema.parse(about);
    await limit("signup", 10, 3600);
    if (process.env.INVITE_CODE && invite.trim().toLowerCase() !== process.env.INVITE_CODE.trim().toLowerCase()) throw new Problem("That invite code isn't right.");
    const user = await createUser(clean, passcode);
    if (about) await saveAbout(user.id, about);
    return { recovery: user.recovery };
  });
}

const sampleAllowed = () => process.env.TALLY_DEMO === "1" && !process.env.DATABASE_URL;

/** Local demo only: a throwaway profile with made-up entries. Its passcode is 258036. */
export async function openSample() {
  return run(async () => {
    if (!sampleAllowed()) throw new Problem("Sample data isn't available here.");
    const { id } = await createUser("Asha", "258036");
    await seedSample(await db(), id);
  });
}

export async function checkNewPasscode(passcode: string) {
  return run(async () => void (await newPasscode(passcode)));
}

// ── Getting in ────────────────────────────────────────────────────────────

export async function unlockWithPasscode(passcode: string) {
  return run(async () => {
    const s = await readSession();
    if (!s) throw new LockedError();
    await provePasscode(s, passcode);
    await openSession(s.id);
  });
}

export async function recover(code: string, passcode: string) {
  return run(async () => {
    await limit("recover", 10, 3600);
    const { salt, hash } = await newPasscode(passcode);
    const clean = readRecoveryCode(code);
    if (!clean) throw new Problem("That doesn't look like a recovery code. It has 20 letters and numbers.");
    const recovery = newRecoveryCode();
    const userId = await (await db()).tx(async (q) => {
      const { rows } = await q<{ id: string }>(`update users set pass_salt = $2, pass_hash = $3, recovery_hash = $4, setup = 'recovery' where recovery_hash = $1 returning id`, [recoveryHash(clean), salt, hash, recoveryHash(recovery)]);
      if (rows[0]) await q(`delete from sessions where user_id = $1`, [rows[0].id]);
      return rows[0]?.id;
    });
    if (!userId) throw new Problem("No profile matches that code. Check it and try again.");
    await startSession(userId);
    return { recovery };
  });
}

export async function checkRecoveryCode(code: string) {
  return run(async () => {
    await limit("recover-check", 20, 3600);
    const clean = readRecoveryCode(code);
    if (!clean) throw new Problem("That doesn't look like a recovery code. It has 20 letters and numbers.");
    const { rows } = await (await db()).query(`select 1 from users where recovery_hash = $1`, [recoveryHash(clean)]);
    if (!rows.length) throw new Problem("No profile matches that code. Check it and try again.");
  });
}

// ── Face ID (passkeys) ────────────────────────────────────────────────────

async function saveChallenge(challenge: string, purpose: string, userId: string | null) {
  const id = randomUUID();
  const { query } = await db();
  await query(`delete from challenges where expires_at < now()`);
  await query(`insert into challenges (id, challenge, purpose, user_id, expires_at) values ($1,$2,$3,$4, now() + interval '5 minutes')`, [id, challenge, purpose, userId]);
  await setCookie("tally-challenge", id, 300);
}
/** Each challenge works once. */
async function takeChallenge(purpose: string, userId: string | null) {
  const id = (await cookies()).get("tally-challenge")?.value;
  if (!z.uuid().safeParse(id).success) throw new Problem("That took too long. Please try again.");
  const { rows } = await (await db()).query<{ challenge: string }>(
    `delete from challenges where id = $1 and purpose = $2 and user_id is not distinct from $3 and expires_at > now() returning challenge`,
    [id, purpose, userId],
  );
  if (!rows[0]) throw new Problem("That took too long. Please try again.");
  return rows[0].challenge;
}

export async function passkeyCreateOptions(passcode: string | null) {
  return run(async () => {
    const s = await requireOpen();
    // Once set up, adding a new way in needs the passcode, not just an unlocked phone.
    if (s.setup === "done") await provePasscode(s, passcode ?? "");
    const { rpID } = await site();
    const { rows } = await (await db()).query<{ id: string }>(`select id from passkeys where user_id = $1`, [s.userId]);
    const options = await generateRegistrationOptions({
      rpName: "Tally", rpID, userName: s.name, userDisplayName: s.name, userID: new Uint8Array(Buffer.from(s.userId)), attestationType: "none",
      excludeCredentials: rows, authenticatorSelection: { residentKey: "required", userVerification: "required" }, preferredAuthenticatorType: "localDevice",
    });
    await saveChallenge(options.challenge, "create", s.userId);
    return { options };
  });
}

export async function passkeyCreate(response: RegistrationResponseJSON) {
  return run(async () => {
    const s = await requireOpen();
    const { origin, rpID } = await site();
    const expectedChallenge = await takeChallenge("create", s.userId);
    const r = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!r.verified) throw new Problem("Face ID couldn't be set up. Please try again.");
    const c = r.registrationInfo.credential;
    await (await db()).query(`insert into passkeys (id, user_id, public_key, counter, transports, device) values ($1,$2,$3,$4,$5,$6)`, [c.id, s.userId, Buffer.from(c.publicKey).toString("base64url"), c.counter, (c.transports ?? []).join(","), await deviceName()]);
  });
}

/** On a locked device this asks for that person's passkeys; on a new device the phone offers whichever it has. */
export async function passkeyUseOptions() {
  return run(async () => {
    await limit("passkey", 60, 3600);
    const s = await readSession();
    const { rpID } = await site();
    const { rows } = s ? await (await db()).query<{ id: string }>(`select id from passkeys where user_id = $1`, [s.userId]) : { rows: [] };
    const options = await generateAuthenticationOptions({ rpID, userVerification: "required", allowCredentials: rows });
    await saveChallenge(options.challenge, "use", s?.userId ?? null);
    return { options };
  });
}

export async function passkeyUse(response: AuthenticationResponseJSON) {
  return run(async () => {
    const s = await readSession();
    const expectedChallenge = await takeChallenge("use", s?.userId ?? null);
    const { query } = await db();
    const { rows } = await query<{ userId: string; key: string; counter: number }>(`select user_id as "userId", public_key as key, counter::float8 as counter from passkeys where id = $1`, [z.string().max(2000).parse(response?.id)]);
    const p = rows[0];
    if (!p || (s && s.userId !== p.userId)) throw new Problem("This Face ID sign-in doesn't belong to this profile.");
    const { origin, rpID } = await site();
    const r = await verifyAuthenticationResponse({
      response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: response.id, publicKey: new Uint8Array(Buffer.from(p.key, "base64url")), counter: p.counter },
    });
    if (!r.verified) throw new Problem("Face ID didn't match. Please try again.");
    await query(`update passkeys set counter = $2 where id = $1`, [response.id, r.authenticationInfo.newCounter]);
    if (s) await openSession(s.id);
    else await startSession(p.userId);
  });
}

// ── Staying in, locking and leaving ───────────────────────────────────────

/** Keeps an open app open. Never reopens a locked one. */
export async function checkIn() {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`update sessions set seen_at = now() where id = $1 and unlocked`, [s.id]);
  });
}
export async function lockNow() {
  return run(async () => {
    const s = await readSession();
    if (s) await (await db()).query(`update sessions set unlocked = false where id = $1`, [s.id]);
  });
}
export async function signOut() {
  return run(async () => {
    const s = await readSession();
    if (s) await endSession(s.id);
  });
}

// ── Setup and settings ────────────────────────────────────────────────────

export async function advanceSetup(to: "accounts" | "done") {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`update users set setup = $2 where id = $1 and setup <> 'done'`, [s.userId, z.enum(["accounts", "done"]).parse(to)]);
  });
}

/** The passcode is needed, except while first setting up, when a lost page could otherwise lose the only copy. */
export async function replaceRecovery(passcode: string | null) {
  return run(async () => {
    const s = await requireOpen();
    if (s.setup !== "recovery") await provePasscode(s, passcode ?? "");
    const recovery = newRecoveryCode();
    await (await db()).query(`update users set recovery_hash = $2 where id = $1`, [s.userId, recoveryHash(recovery)]);
    return { recovery };
  });
}

export async function rename(name: string) {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`update users set name = $2 where id = $1`, [s.userId, nameSchema.parse(name)]);
  });
}

/** Name, avatar, what they do and their birthday, from the profile page. */
export async function saveProfile(name: string, about: About) {
  return run(async () => {
    const s = await requireOpen();
    const clean = nameSchema.parse(name);
    await saveAbout(s.userId, about);
    await (await db()).query(`update users set name = $2 where id = $1`, [s.userId, clean]);
  });
}

export async function setLockAfter(seconds: number) {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`update users set lock_after = $2 where id = $1`, [s.userId, z.union([z.literal(0), z.literal(60), z.literal(300), z.literal(900)]).parse(seconds)]);
  });
}

export async function provePasscodeNow(passcode: string) {
  return run(async () => provePasscode(await requireOpen(), passcode));
}

export async function changePasscode(current: string, next: string) {
  return run(async () => {
    const s = await requireOpen();
    await provePasscode(s, current);
    const { salt, hash } = await newPasscode(next);
    await (await db()).query(`update users set pass_salt = $2, pass_hash = $3 where id = $1`, [s.userId, salt, hash]);
  });
}

export type Security = { passkeys: { id: string; device: string; added: string }[]; sessions: { id: string; device: string; seen: string; here: boolean }[] };

export async function loadSecurity() {
  return run<Security>(async () => {
    const s = await requireOpen();
    const { query } = await db();
    const day = (c: string) => `to_char(${c} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;
    const [p, d] = await Promise.all([
      query<Security["passkeys"][number]>(`select id, device, ${day("created_at")} as added from passkeys where user_id = $1 order by created_at`, [s.userId]),
      query<Security["sessions"][number]>(`select id, device, ${day("seen_at")} as seen, id = $2 as here from sessions where user_id = $1 and expires_at > now() order by seen_at desc`, [s.userId, s.id]),
    ]);
    return { passkeys: p.rows, sessions: d.rows };
  });
}

export async function removePasskey(id: string, passcode: string) {
  return run(async () => {
    const s = await requireOpen();
    await provePasscode(s, passcode);
    await (await db()).query(`delete from passkeys where id = $1 and user_id = $2`, [z.string().max(2000).parse(id), s.userId]);
  });
}

export async function signOutOthers() {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`delete from sessions where user_id = $1 and id <> $2`, [s.userId, s.id]);
  });
}

export async function deleteProfile(passcode: string) {
  return run(async () => {
    const s = await requireOpen();
    await provePasscode(s, passcode);
    await (await db()).tx(async (q) => {
      await q(`delete from transactions where user_id = $1`, [s.userId]);
      await q(`delete from accounts where user_id = $1`, [s.userId]);
      await q(`delete from users where id = $1`, [s.userId]);
    });
    await endSession(s.id);
  });
}
