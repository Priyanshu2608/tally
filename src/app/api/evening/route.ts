import { handleSchedule } from "@vercel/schedules";
import { notifyEveryone } from "@/lib/push";

export const maxDuration = 300;

/** Private on Vercel: only its scheduler can call this. See vercel.json. */
export const POST = handleSchedule(async ({ scheduledAt }) => {
  // After an outage, old runs are delivered late. A stale nudge is worse than none.
  if (Date.now() - scheduledAt.getTime() < 3 * 3600_000) await notifyEveryone("evening");
});
