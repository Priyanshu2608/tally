import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts small records for storage with AES-256-GCM.
 * The key is derived from the server secret, so it never sits in the database.
 * Each value is bound to its "scope" (table and row id): a sealed value copied onto another row fails to open.
 */
export type Sealer = {
  seal: (scope: string, value: unknown) => string;
  open: <T>(scope: string, sealed: string) => T;
};

const PREFIX = "v1.";

export function sealer(secret: string): Sealer {
  const key = Buffer.from(hkdfSync("sha256", secret, "tally", "stored data v1", 32));
  return {
    seal(scope, value) {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, iv);
      c.setAAD(Buffer.from(scope));
      const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
      return PREFIX + Buffer.concat([iv, body, c.getAuthTag()]).toString("base64url");
    },
    open<T>(scope: string, sealed: string): T {
      if (!sealed.startsWith(PREFIX)) throw new Error("Unknown sealed format");
      const raw = Buffer.from(sealed.slice(PREFIX.length), "base64url");
      const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
      d.setAAD(Buffer.from(scope));
      d.setAuthTag(raw.subarray(raw.length - 16));
      return JSON.parse(Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8")) as T;
    },
  };
}
