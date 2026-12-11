"use server";

import { z } from "zod";
import { Problem, requireOpen } from "./auth";
import { db } from "./db";
import { run } from "./run";
import { sealText } from "./vault";
import { randomUUID } from "node:crypto";
import type { Result } from "./types";

const KINDS = ["problem", "idea", "other"] as const;

const feedbackSchema = z.object({
  kind: z.enum(KINDS),
  message: z.string().trim().min(3).max(4000),
  device: z.string().trim().max(200).default(""),
});

/** Saves a beta tester's note, with the app version and device, so it can be followed up. */
export async function sendFeedback(input: z.input<typeof feedbackSchema>): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    const f = feedbackSchema.parse(input);
    const { query } = await db();
    const { rows } = await query<{ n: number }>(`select count(*)::int as n from feedback where user_id = $1 and created_at > now() - interval '1 day'`, [userId]);
    if (rows[0].n >= 20) throw new Problem("That’s a lot of feedback for one day. Thank you! Please send the rest tomorrow.");
    const id = randomUUID();
    await query(`insert into feedback (id, user_id, kind, sealed, version, device) values ($1, $2, $3, $4, $5, $6)`, [id, userId, f.kind, sealText("feedback", id, f.message), process.env.NEXT_PUBLIC_VERSION ?? "", f.device]);
    return {};
  });
}
