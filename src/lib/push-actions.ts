"use server";

import { z } from "zod";
import { limit, Problem, requireOpen } from "./auth";
import { db } from "./db";
import { isPushService } from "./notices";
import { pushPublicKey, sendTo } from "./push";
import { run } from "./run";

export type NotifyState = { key: string; on: boolean; amounts: boolean; evening: boolean };

export async function notifyState() {
  return run<NotifyState>(async () => {
    const s = await requireOpen();
    const { rows } = await (await db()).query<Omit<NotifyState, "key">>(
      `select exists (select 1 from push_devices where session_id = $2) as on, notify_amounts as amounts, notify_evening as evening from users where id = $1`,
      [s.userId, s.id],
    );
    return { key: pushPublicKey(), ...rows[0] };
  });
}

const deviceSchema = z.object({ endpoint: z.string().max(1000).refine(isPushService), keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=*$/), auth: z.string().regex(/^[\w-]{20,30}=*$/) }) });

/** Tied to this sign-in, so signing out or being signed out also stops the notifications. */
export async function turnOn(input: unknown) {
  return run(async () => {
    const s = await requireOpen();
    const d = deviceSchema.parse(input);
    await (await db()).tx(async (q) => {
      await q(`delete from push_devices where endpoint = $1 or session_id = $2`, [d.endpoint, s.id]);
      await q(`insert into push_devices (endpoint, user_id, session_id, p256dh, auth) values ($1,$2,$3,$4,$5)`, [d.endpoint, s.userId, s.id, d.keys.p256dh, d.keys.auth]);
    });
  });
}

export async function turnOff() {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`delete from push_devices where session_id = $1`, [s.id]);
  });
}

export async function setNotify(amounts: boolean, evening: boolean) {
  return run(async () => {
    const s = await requireOpen();
    await (await db()).query(`update users set notify_amounts = $2, notify_evening = $3 where id = $1`, [s.userId, z.boolean().parse(amounts), z.boolean().parse(evening)]);
  });
}

export async function sendTest() {
  return run(async () => {
    const s = await requireOpen();
    await limit("push-test", 10, 3600);
    const { rows } = await (await db()).query<{ endpoint: string; p256dh: string; auth: string }>(`select endpoint, p256dh, auth from push_devices where session_id = $1`, [s.id]);
    if (!(await sendTo(rows, { title: "Tally", body: "Notifications are working.", open: "today" }))) throw new Problem("The test couldn't be sent. Turn notifications off and on, then try again.");
  });
}
