import "server-only";
import type { Role } from "./profile";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cookies, headers } from "next/headers";
import { checkPasscode, keyed } from "./codes";
import { db } from "./db";

const DAYS = 90;
export const MAX_TRIES = 6;
/** The open app checks in every 30 seconds; this covers the gap between check-ins. */
const GRACE = 45;

export type Setup = "recovery" | "accounts" | "done";
export type Session = { id: string; userId: string; name: string; avatar: string | null; role: Role | null; birthday: string | null; lockAfter: number; setup: Setup; open: boolean; passkeys: number };

export class LockedError extends Error {}
/** A message that is safe to show to the person using the app. */
export class Problem extends Error {}

export function secret(): string {
  const env = process.env.TALLY_SECRET;
  if (env && env.length >= 32) return env;
  if (process.env.DATABASE_URL || process.env.VERCEL) throw new Error("TALLY_SECRET must be set to at least 32 random characters.");
  const file = path.join(process.cwd(), ".data", "secret");
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return readFileSync(file, "utf8");
}

/** Face ID is tied to one web address. When hosted it comes from configuration, never from the request. */
export async function site() {
  const fixed = process.env.APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (!fixed && process.env.DATABASE_URL && process.env.NODE_ENV === "production") throw new Error("APP_URL is not set.");
  const url = new URL(fixed || `http://${(await headers()).get("host")}`);
  return { origin: url.origin, rpID: url.hostname, secure: url.protocol === "https:" };
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const cookieName = (secure: boolean) => (secure ? "__Host-tally" : "tally");

export async function setCookie(name: string, value: string, maxAge: number) {
  const { secure } = await site();
  (await cookies()).set(name, value, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge });
}

async function device() {
  const ua = (await headers()).get("user-agent") ?? "";
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android phone" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : "Other device";
}
export { device as deviceName };

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(cookieName((await site()).secure))?.value;
  if (!token) return null;
  const { rows } = await (await db()).query<Session>(
    `select s.id, s.user_id as "userId", u.name, u.avatar, u.role, to_char(u.birthday, 'YYYY-MM-DD') as birthday, u.lock_after as "lockAfter", u.setup,
            (s.unlocked and s.seen_at > now() - (case when u.setup = 'done' then u.lock_after + ${GRACE} else 1800 end) * interval '1 second') as open,
            (select count(*)::int from passkeys p where p.user_id = u.id) as passkeys
     from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha(token)],
  );
  return rows[0] ?? null;
}

/** Every action that touches money or settings starts here. */
export async function requireOpen(): Promise<Session> {
  const s = await readSession();
  if (!s?.open) throw new LockedError();
  return s;
}

export async function startSession(userId: string) {
  const { query } = await db();
  const token = randomBytes(32).toString("base64url");
  const id = randomUUID();
  await query(`delete from sessions where user_id = $1 and expires_at < now()`, [userId]);
  await query(`insert into sessions (id, token_hash, user_id, device, expires_at) values ($1, $2, $3, $4, now() + ${DAYS} * interval '1 day')`, [id, sha(token), userId, await device()]);
  await setCookie(cookieName((await site()).secure), token, DAYS * 86400);
  return id;
}

export async function endSession(id: string) {
  await (await db()).query(`delete from sessions where id = $1`, [id]);
  await setCookie(cookieName((await site()).secure), "", 0);
}

export async function openSession(id: string) {
  await (await db()).query(`update sessions set unlocked = true, fails = 0, seen_at = now(), expires_at = now() + ${DAYS} * interval '1 day' where id = $1`, [id]);
  const name = cookieName((await site()).secure);
  await setCookie(name, (await cookies()).get(name)!.value, DAYS * 86400);
}

/** Counts the try before checking it, so many guesses sent at once cannot slip past the limit. */
export async function provePasscode(s: Session, passcode: string) {
  const { query } = await db();
  const { rows } = await query<{ fails: number; salt: string; hash: string }>(
    `update sessions s set fails = s.fails + 1 from users u
     where s.id = $1 and s.user_id = u.id and s.fails < ${MAX_TRIES} returning s.fails, u.pass_salt as salt, u.pass_hash as hash`,
    [s.id],
  );
  const row = rows[0];
  if (row && /^\d{6}$/.test(passcode) && (await checkPasscode(secret(), passcode, row.salt, row.hash))) {
    await query(`update sessions set fails = 0 where id = $1`, [s.id]);
    return;
  }
  const left = row ? MAX_TRIES - row.fails : 0;
  if (left <= 0) {
    await endSession(s.id);
    throw new Problem("Too many wrong tries. Sign in with Face ID or your recovery code.");
  }
  throw new Problem(left <= 3 ? `Wrong passcode. ${left} ${left === 1 ? "try" : "tries"} left.` : "Wrong passcode.");
}

/** Limits how often one network address can do something. Addresses are stored only as keyed hashes. */
export async function limit(what: string, max: number, seconds: number) {
  const h = await headers();
  const ip = (process.env.VERCEL ? h.get("x-real-ip") : null) ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const { rows } = await (await db()).query<{ hits: number }>(
    `insert into rate_limits (key, hits, resets_at) values ($1, 1, now() + $2 * interval '1 second')
     on conflict (key) do update set
       hits = case when rate_limits.resets_at < now() then 1 else rate_limits.hits + 1 end,
       resets_at = case when rate_limits.resets_at < now() then excluded.resets_at else rate_limits.resets_at end
     returning hits`,
    [keyed(secret(), what, ip), seconds],
  );
  if (rows[0].hits > max) throw new Problem("Too many tries. Please wait a while and try again.");
}
