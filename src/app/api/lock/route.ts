import { lockNow } from "@/lib/auth-actions";

/** Called as the app goes into the background, when an ordinary request might be cut off. */
export async function POST() {
  await lockNow();
  return new Response(null, { status: 204 });
}
