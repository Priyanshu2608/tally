import "server-only";
import { birthdayNotices } from "./profile";
import { createECDH, createHash } from "node:crypto";
import { sendNotification } from "web-push";
import { secret, site } from "./auth";
import { today } from "./calc";
import { keyed } from "./codes";
import { db, loadMoney } from "./db";
import { bundle, evening, isPushService, morning, type Notice } from "./notices";

/** The signing key is worked out from the server secret, so there is nothing extra to store or lose. */
function keys() {
  const bytes = Buffer.from(keyed(secret(), "push", "key"), "hex");
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(bytes);
  return { publicKey: ecdh.getPublicKey("base64url"), privateKey: bytes.toString("base64url") };
}
export const pushPublicKey = () => keys().publicKey;

type Device = { endpoint: string; p256dh: string; auth: string };
export type Message = { title: string; body: string; open: Notice["open"] };

/** Returns how many devices accepted it. Devices that have turned notifications off are forgotten. */
export async function sendTo(devices: Device[], message: Message): Promise<number> {
  const { query } = await db();
  // Push services want an https contact address; only local testing runs without one.
  const { origin, secure } = await site();
  const vapidDetails = { subject: secure ? origin : "https://example.com", ...keys() };
  const results = await Promise.all(
    devices.filter((d) => isPushService(d.endpoint)).map(async (d) => {
      try {
        await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(message), { vapidDetails, TTL: 6 * 3600, timeout: 10_000 });
        return true;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await query(`delete from push_devices where endpoint = $1`, [d.endpoint]);
        else console.error("Push failed", code ?? (e as Error).message);
        return false;
      }
    }),
  );
  return results.filter(Boolean).length;
}

export const devicesOf = async (userId: string) =>
  (await (await db()).query<Device>(`select p.endpoint, p.p256dh, p.auth from push_devices p join sessions s on s.id = p.session_id where p.user_id = $1 and s.expires_at > now()`, [userId])).rows;

/** Checks everyone who has notifications on. Claiming each cause first means a run delivered twice still notifies once. */
export async function notifyEveryone(slot: "morning" | "evening") {
  const { query } = await db();
  const now = today();
  const { rows: people } = await query<{ id: string; amounts: boolean; name: string; birthday: string | null }>(
    `select id, notify_amounts as amounts, name, to_char(birthday, 'YYYY-MM-DD') as birthday from users u where setup = 'done' and (notify_evening or $1 = 'morning') and exists (select 1 from push_devices p where p.user_id = u.id)`,
    [slot],
  );
  await query(`delete from notices_sent where sent_at < now() - interval '100 days'`);
  let sent = 0;
  const one = async ({ id, amounts, name, birthday }: { id: string; amounts: boolean; name: string; birthday: string | null }) => {
    const devices = await devicesOf(id);
    if (!devices.length) return;
    const book = await loadMoney(id);
    const list = slot === "morning" ? [...birthdayNotices(birthday, now, name), ...morning(book, now, amounts)] : evening(book, now);
    if (!list.length) return;
    const claimed = new Set((await query<{ key: string }>(`insert into notices_sent (user_id, key) select $1, unnest($2::text[]) on conflict do nothing returning key`, [id, list.map((n) => n.key)])).rows.map((r) => r.key));
    const fresh = list.filter((n) => claimed.has(n.key));
    if (!fresh.length) return;
    if (await sendTo(devices, bundle(fresh))) sent++;
    else await query(`delete from notices_sent where user_id = $1 and key = any($2::text[])`, [id, [...claimed]]);
  };
  for (let i = 0; i < people.length; i += 5) {
    await Promise.all(people.slice(i, i + 5).map((p) => one(p).catch((e) => console.error("Notify failed for one person", createHash("sha256").update(p.id).digest("hex").slice(0, 8), e))));
  }
  console.log(`${slot}: ${sent} of ${people.length} notified`);
}
