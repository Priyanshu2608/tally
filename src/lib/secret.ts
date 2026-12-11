import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** The one server secret. Passcodes, recovery codes, push keys and stored money data all depend on it, so it must never change or be lost. */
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
