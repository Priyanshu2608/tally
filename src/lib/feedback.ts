import "server-only";
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { openText } from "./vault";

export type FeedbackRow = { id: string; name: string; kind: string; message: string; version: string; device: string; at: string };

/** Everything sent so far, newest first, for whoever holds FEEDBACK_KEY. Null when the key is wrong or unset. */
export async function readFeedback(key: string): Promise<FeedbackRow[] | null> {
  const real = process.env.FEEDBACK_KEY ?? "";
  const given = Buffer.from(key);
  if (real.length < 16 || given.length !== Buffer.byteLength(real) || !timingSafeEqual(given, Buffer.from(real))) return null;
  const { rows } = await (await db()).query<FeedbackRow & { sealed: string | null }>(
    `select f.id::text as id, u.name, f.kind, f.sealed, f.message, f.version, f.device, to_char(f.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI') as at
     from feedback f join users u on u.id = f.user_id order by f.created_at desc limit 1000`,
  );
  return rows.map(({ sealed, ...r }) => ({ ...r, message: openText("feedback", r.id, sealed, r.message) }));
}
