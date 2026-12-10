import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

// No I, L, O or U, so a handwritten code cannot be misread.
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 20 characters, 100 bits: far too many to guess, so the code alone can identify its owner. */
export const newRecoveryCode = () => Array.from({ length: 20 }, () => LETTERS[randomInt(32)]).join("").replace(/(.{4})(?=.)/g, "$1-");

/** Accepts any spacing or case, and the letters people swap by mistake. Returns null if it cannot be a code. */
export function readRecoveryCode(text: string): string | null {
  const t = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return t.length === 20 && [...t].every((c) => LETTERS.includes(c)) ? t : null;
}

export const keyed = (secret: string, purpose: string, value: string) => createHmac("sha256", secret).update(`${purpose}:${value}`).digest("hex");

/** A six-digit code is quick to guess offline, so the server secret is mixed in: a stolen database is not enough. */
function stretch(secret: string, passcode: string, salt: string) {
  return new Promise<Buffer>((ok, no) => scrypt(keyed(secret, "passcode", passcode), salt, 32, (e, k) => (e ? no(e) : ok(k))));
}
export async function hashPasscode(secret: string, passcode: string) {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: (await stretch(secret, passcode, salt)).toString("hex") };
}
export async function checkPasscode(secret: string, passcode: string, salt: string, hash: string) {
  return timingSafeEqual(await stretch(secret, passcode, salt), Buffer.from(hash, "hex"));
}

/** Rejects the codes a stranger would try first. */
export function weakPasscode(p: string): boolean {
  const step = (Number(p[1]) - Number(p[0]) + 10) % 10;
  const run = [...p].every((c, i) => i === 0 || (Number(c) - Number(p[i - 1]) + 10) % 10 === step);
  return (run && [0, 1, 9].includes(step)) || p.slice(0, 2).repeat(3) === p || p.slice(0, 3).repeat(2) === p || p === "112233";
}
