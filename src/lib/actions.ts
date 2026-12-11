"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Problem, requireOpen } from "./auth";
import { db, loadMoney, type Money } from "./db";
import { shiftDay, today } from "./calc";
import { run } from "./run";
import { gapDate, lineKey, matchLines } from "./statement";
import { OTHER, type Account, type Bill, type Category, type Result, type Tx } from "./types";
import { lineFingerprint, openAccount, openTx, sealAccount, sealBill, sealBudget, sealTx } from "./vault";
import type { Query } from "./db";

type Row = Record<string, unknown> & { id: string; sealed?: string | null };
const ACCOUNT_COLS = `id, sealed, name, last4, opening::float8 as opening, min_balance::float8 as min`;
const TX_COLS = `id, kind, sealed, amount::float8 as amount, note, account_id, to_account_id, category, to_char(date, 'YYYY-MM-DD') as date, gap`;

/** Changes an account's starting balance. The account row must already be locked by the caller. */
async function setOpening(q: Query, userId: string, id: string, change: (opening: number) => number) {
  const { rows } = await q<Row>(`select ${ACCOUNT_COLS} from accounts where id = $1 and user_id = $2`, [id, userId]);
  if (!rows[0]) return;
  const a = openAccount(rows[0]);
  await q(`update accounts set sealed = $3, name = null, last4 = null, opening = null, min_balance = null where id = $1 and user_id = $2`, [id, userId, sealAccount(id, { ...a, opening: change(a.opening) })]);
}

/** The signed effect of an entry on one account: money in is positive. */
const effect = (r: Row, account: string) => (r.kind === "received" || r.to_account_id === account ? 1 : -1) * openTx(r).amount;

/** The name of the one entry that stands in for whatever a statement doesn't explain. */
const GAP = "Not on statement";
const MAX = 99_999_999_999;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => {
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
});

const accountSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(40),
  type: z.enum(["bank", "card", "wallet", "cash"]),
  last4: z.string().regex(/^\d{4}$/).nullable(),
  opening: z.number().int().min(-MAX).max(MAX),
  min: z.number().int().min(0).max(MAX).nullable(),
});

const txSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(["spent", "received", "transfer"]),
    amount: z.number().int().positive().max(MAX),
    accountId: z.uuid(),
    toAccountId: z.uuid().nullable(),
    category: z.string().max(30).nullable(),
    note: z.string().trim().max(140).nullable(),
    date,
    createdAt: z.iso.datetime(),
  })
  .refine((t) =>
    t.kind === "transfer"
      ? t.toAccountId !== null && t.toAccountId !== t.accountId && t.category === null
      : t.toAccountId === null && t.category !== null,
  );

export async function saveAccount(input: Account): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    const a = accountSchema.parse(input);
    const { rows } = await (await db()).query(
      `insert into accounts (id, user_id, type, sealed) values ($1,$2,$3,$4)
       on conflict (id) do update set type = $3, sealed = $4, name = null, last4 = null, opening = null, min_balance = null where accounts.user_id = $2 returning id`,
      [a.id, userId, a.type, sealAccount(a.id, { name: a.name, last4: a.last4, opening: a.opening, min: a.min })],
    );
    if (!rows.length) throw new Problem("Couldn't save that account.");
  });
}

/** Deletes the account with its entries. Transfers vanish too, so the other account's starting balance takes up the difference. */
export async function removeAccount(id: string): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    const key = z.uuid().parse(id);
    await (await db()).tx(async (q) => {
      const own = await q(`select id from accounts where user_id = $1 order by id for update`, [userId]);
      if (!own.rows.some((r) => r.id === key)) return;
      // Each transfer's other side keeps its money by moving it into that account's starting balance.
      const moved = new Map<string, number>();
      const transfers = (await q<Row>(`select ${TX_COLS} from transactions where user_id = $1 and kind = 'transfer' and (account_id = $2 or to_account_id = $2)`, [userId, key])).rows;
      for (const t of transfers) {
        const { amount } = openTx(t);
        const other = (t.account_id === key ? t.to_account_id : t.account_id) as string;
        moved.set(other, (moved.get(other) ?? 0) + (t.account_id === key ? amount : -amount));
      }
      for (const [other, v] of moved) await setOpening(q, userId, other, (o) => o + v);
      await q(`delete from transactions where user_id = $1 and (account_id = $2 or to_account_id = $2)`, [userId, key]);
      await q(`delete from accounts where id = $2 and user_id = $1`, [userId, key]);
    });
    return { money: await loadMoney(userId) };
  });
}

export async function saveTx(input: Tx): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    const t = txSchema.parse(input);
    // A day's grace, because a phone's clock can be slightly ahead.
    if (t.date > shiftDay(today(), 1)) throw new Problem("That date hasn't happened yet.");
    const { rows } = await (await db()).query(
      `insert into transactions (id, user_id, kind, sealed, account_id, to_account_id, category, date, created_at, gap)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       on conflict (id) do update set kind = $3, sealed = $4, amount = null, note = null, account_id = $5, to_account_id = $6, category = $7, date = $8
       where transactions.user_id = $2 returning id`,
      [t.id, userId, t.kind, sealTx(t.id, { amount: t.amount, note: t.note || null }), t.accountId, t.toAccountId, t.category, t.date, t.createdAt, (t.note || null) === GAP],
    );
    if (!rows.length) throw new Problem("Couldn't save that tally.");
  });
}

export async function removeTx(id: string): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).query(`delete from transactions where id = $1 and user_id = $2`, [z.uuid().parse(id), userId]);
  });
}

/** null removes the budget. */
export async function saveBudget(paise: number | null): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).query(`update users set budget_sealed = $2, budget = null where id = $1`, [userId, sealBudget("users", userId, z.number().int().positive().max(MAX).nullable().parse(paise))]);
  });
}

const lineSchema = z.object({
  date,
  amount: z.number().int().min(-MAX).max(MAX).refine((n) => n !== 0),
  balance: z.number().int().min(-MAX).max(MAX),
  note: z.string().trim().min(1).max(140),
  category: z.string(),
});
const importSchema = z.object({
  account: accountSchema,
  isNew: z.boolean(),
  lines: z.array(lineSchema).min(1),
  balanceNow: z.number().int().min(-MAX).max(MAX),
});

/**
 * Brings a statement into one account. Afterwards the account agrees with the bank on the statement's last day.
 * Uploading the same or an overlapping statement again adds nothing twice.
 */
export async function importStatement(input: z.input<typeof importSchema>): Promise<Result<{ added: number; matched: number; repeated: number; extra: number; money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    const { account, isNew, lines, balanceNow } = importSchema.parse(input);
    if (lines.length > 5000) throw new Problem("That statement is too long. Try one covering a shorter time.");
    for (let i = 1; i < lines.length; i++) if (lines[i - 1].balance + lines[i].amount !== lines[i].balance) throw new Problem("This statement doesn't add up, so nothing was imported.");
    const now = today();
    const dates = lines.map((l) => l.date).sort();
    const [from, to] = [dates[0], dates[dates.length - 1]];
    if (to > shiftDay(now, 1)) throw new Problem("This statement has dates in the future, so nothing was imported.");
    const closing = lines[lines.length - 1].balance;

    const counts = await (await db()).tx(async (q) => {
      if (isNew) await q(`insert into accounts (id, user_id, type, sealed) values ($1,$2,$3,$4) on conflict (id) do nothing`, [account.id, userId, account.type, sealAccount(account.id, { name: account.name, last4: account.last4, opening: 0, min: account.min })]);
      // Also makes a second upload to the same account wait for this one.
      const own = await q(`select id from accounts where id = $1 and user_id = $2 for update`, [account.id, userId]);
      if (!own.rows.length) throw new Problem("That account wasn't found.");

      // An earlier "not on statement" figure for these days is replaced by the real entries.
      await q(`delete from transactions where user_id = $1 and account_id = $2 and gap and date between $3 and $4`, [userId, account.id, from, to]);

      const seen = new Set((await q<{ key: string }>(`select key from statement_lines where account_id = $1`, [account.id])).rows.map((r) => r.key));
      const fresh = lines.filter((l) => !seen.has(lineFingerprint(lineKey(l))));
      const nearby = await q<Row>(
        `select ${TX_COLS} from transactions t where t.user_id = $1 and (t.account_id = $2 or t.to_account_id = $2) and not t.gap
           and t.date between $3::date - 2 and $4::date + 2
           and not exists (select 1 from statement_lines s where s.tx_id = t.id and s.account_id = $2)`,
        [userId, account.id, from, to],
      );
      const mine = nearby.rows.map((r) => ({ id: r.id, date: r.date as string, amount: effect(r, account.id) }));
      const pairs = matchLines(fresh, mine);

      // A name you have already sorted keeps the category you gave it: the newest choice wins.
      const named = (await q<Row>(`select ${TX_COLS}, created_at from transactions where user_id = $1 and category is not null order by created_at`, [userId])).rows;
      const habit = new Map<string, string>();
      for (const r of named) {
        const note = openTx(r).note;
        if (note) habit.set(`${r.kind}:${note.toLowerCase()}`, r.category as string);
      }
      const mineNow = new Set((await q<{ key: string }>(`select kind || ':' || name as key from categories where user_id = $1`, [userId])).rows.map((r) => r.key));
      const rows = fresh.map((l, i) => {
        const kind = l.amount > 0 ? "received" : "spent";
        const category = habit.get(`${kind}:${l.note.toLowerCase()}`) ?? l.category;
        const id = pairs.get(i) ?? randomUUID();
        return { id, add: !pairs.has(i), key: lineFingerprint(lineKey(l)), kind, sealed: sealTx(id, { amount: Math.abs(l.amount), note: l.note }), category: mineNow.has(`${kind}:${category}`) ? category : OTHER, date: l.date, n: i };
      });
      await q(
        `insert into transactions (id, user_id, kind, sealed, account_id, category, date, created_at)
         select r.id, $1, r.kind, r.sealed, $2, r.category, r.date, r.date + interval '6 hours' + r.n * interval '1 ms'
         from jsonb_to_recordset($3::jsonb) as r(id uuid, add boolean, kind text, sealed text, category text, date date, n int) where r.add`,
        [userId, account.id, JSON.stringify(rows)],
      );
      await q(
        `insert into statement_lines (user_id, account_id, key, tx_id, date) select $1, $2, r.key, r.id, r.date from jsonb_to_recordset($3::jsonb) as r(id uuid, key text, date date)`,
        [userId, account.id, JSON.stringify(rows.map(({ id, key, date }) => ({ id, key, date })))],
      );

      // Starting balance: whatever makes the account equal the bank's closing balance on the last day.
      // A transfer has one date here, but each bank may book its side on a different day, so the statement's own date wins.
      const all = await q<Row & { booked: string | null }>(
        `select ${TX_COLS}, (select to_char(s.date, 'YYYY-MM-DD') from statement_lines s where s.tx_id = t.id and s.account_id = $2 limit 1) as booked
         from transactions t where t.user_id = $1 and (t.account_id = $2 or t.to_account_id = $2)`,
        [userId, account.id],
      );
      let upto = 0;
      let net = 0;
      for (const r of all.rows) {
        const v = effect(r, account.id);
        net += v;
        if ((r.booked ?? (r.date as string)) <= to) upto += v;
      }
      const opening = closing - upto;
      await setOpening(q, userId, account.id, () => opening);
      const missing = balanceNow - (opening + net);
      if (missing) {
        const id = randomUUID();
        await q(
          `insert into transactions (id, user_id, kind, sealed, account_id, category, date, gap) values ($1,$2,$3,$4,$5,'Other',$6,true)`,
          [id, userId, missing > 0 ? "received" : "spent", sealTx(id, { amount: Math.abs(missing), note: GAP }), account.id, gapDate(to, now)],
        );
      }
      const inside = mine.filter((m) => m.date >= from && m.date <= to).map((m) => m.id);
      const used = new Set(pairs.values());
      return { added: rows.filter((r) => r.add).length, matched: pairs.size, repeated: lines.length - fresh.length, extra: inside.filter((id) => !used.has(id)).length };
    });
    return { ...counts, money: await loadMoney(userId) };
  });
}

const pairsSchema = z.array(z.object({ out: z.uuid(), in: z.uuid() })).min(1).max(500);

/** Turns a matching "spent" and "received" into one transfer. Both statement lines stay attached, so re-uploading adds nothing. */
export async function joinTransfers(input: { out: string; in: string }[]): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    const pairs = pairsSchema.parse(input);
    await (await db()).tx(async (q) => {
      for (const p of pairs) {
        const { rows } = await q<Row>(`select ${TX_COLS} from transactions where user_id = $1 and id = any($2::uuid[]) for update`, [userId, [p.out, p.in]]);
        const o = rows.find((r) => r.id === p.out);
        const i = rows.find((r) => r.id === p.in);
        if (!o || !i || o.kind !== "spent" || i.kind !== "received" || o.account_id === i.account_id || openTx(o).amount !== openTx(i).amount) throw new Problem("Those have changed since. Close this and try again.");
        await q(`update transactions set kind = 'transfer', category = null, to_account_id = (select account_id from transactions where id = $3 and user_id = $1) where id = $2 and user_id = $1`, [userId, p.out, p.in]);
        await q(`update statement_lines set tx_id = $2 where tx_id = $3 and user_id = $1`, [userId, p.out, p.in]);
        await q(`delete from transactions where id = $2 and user_id = $1`, [userId, p.in]);
      }
    });
    return { money: await loadMoney(userId) };
  });
}

export async function keepSeparate(input: { out: string; in: string }[]): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).query(
      `insert into not_transfers (user_id, out_id, in_id)
       select $1, o.id, i.id from jsonb_to_recordset($2::jsonb) as p("out" uuid, "in" uuid)
       join transactions o on o.id = p."out" and o.user_id = $1 join transactions i on i.id = p."in" and i.user_id = $1
       on conflict do nothing`,
      [userId, JSON.stringify(pairsSchema.parse(input))],
    );
    return { money: await loadMoney(userId) };
  });
}

const categorySchema = z.object({
  id: z.uuid(),
  kind: z.enum(["spent", "received"]),
  name: z.string().trim().min(1).max(20),
  icon: z.string().regex(/^[a-z]{2,12}$/),
  budget: z.number().int().positive().max(MAX).nullable(),
  fixed: z.boolean(),
});

export async function saveCategory(input: Category): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    const c = categorySchema.parse(input);
    const spent = c.kind === "spent";
    await (await db()).tx(async (q) => {
      await q(`select id from users where id = $1 for update`, [userId]);
      const all = (await q<{ id: string; name: string; kind: string }>(`select id, name, kind from categories where user_id = $1`, [userId])).rows;
      const old = all.find((x) => x.id === c.id);
      if (all.some((x) => x.id !== c.id && x.kind === c.kind && x.name.toLowerCase() === c.name.toLowerCase())) throw new Problem("You already have a category with that name.");
      if (old?.name === OTHER && c.name !== OTHER) throw new Problem("“Other” can't be renamed.");
      if (!old && all.length >= 80) throw new Problem("That's the most categories you can have.");
      const { rows } = await q(
        `insert into categories (id, user_id, kind, name, icon, sealed, fixed, position)
         values ($1,$2,$3,$4,$5,$6,$7,(select coalesce(max(position), 0) + 1 from categories where user_id = $2))
         on conflict (id) do update set name = $4, icon = $5, sealed = $6, budget = null, fixed = $7 where categories.user_id = $2 and categories.kind = $3 returning id`,
        [c.id, userId, c.kind, c.name, c.icon, sealBudget("categories", c.id, spent ? c.budget : null), spent && c.fixed],
      );
      if (!rows.length) throw new Problem("Couldn't save that category.");
    });
    return { money: await loadMoney(userId) };
  });
}

/** Its entries are kept and move to Other. */
export async function removeCategory(id: string): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).tx(async (q) => {
      const { rows } = await q<{ name: string; kind: string }>(`select name, kind from categories where id = $1 and user_id = $2 for update`, [z.uuid().parse(id), userId]);
      if (!rows[0]) return;
      if (rows[0].name === OTHER) throw new Problem("“Other” can't be deleted.");
      await q(`update transactions set category = $4 where user_id = $1 and kind = $2 and category = $3`, [userId, rows[0].kind, rows[0].name, OTHER]);
      await q(`update bills set category = $4 where user_id = $1 and kind = $2 and category = $3`, [userId, rows[0].kind, rows[0].name, OTHER]);
      await q(`delete from categories where id = $1 and user_id = $2`, [id, userId]);
    });
    return { money: await loadMoney(userId) };
  });
}

export async function orderCategories(ids: string[]): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).query(`update categories c set position = o.n from unnest($2::uuid[]) with ordinality as o(id, n) where c.id = o.id and c.user_id = $1`, [userId, z.array(z.uuid()).max(100).parse(ids)]);
  });
}

const billSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(60),
  amount: z.number().int().positive().max(MAX),
  every: z.enum(["week", "month", "quarter", "year"]),
  due: date,
  category: z.string().max(30),
  accountId: z.uuid().nullable(),
  match: z.string().trim().toLowerCase().max(140).nullable(),
  settled: date.nullable(),
  settledOn: date.nullable(),
});

export async function saveBill(input: Bill): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    const b = billSchema.parse(input);
    const { query } = await db();
    if ((await query<{ n: number }>(`select count(*)::int as n from bills where user_id = $1 and id <> $2`, [userId, b.id])).rows[0].n >= 200) throw new Problem("That's the most bills you can have.");
    const { rows } = await query(
      `insert into bills (id, user_id, sealed, every, due, category, account_id, settled, settled_on) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       on conflict (id) do update set sealed = $3, name = null, amount = null, match = null, every = $4, due = $5, category = $6, account_id = $7, settled = $8, settled_on = $9
       where bills.user_id = $2 returning id`,
      [b.id, userId, sealBill(b.id, { name: b.name, amount: b.amount, match: b.match || null }), b.every, b.due, b.category, b.accountId, b.settled, b.settledOn],
    );
    if (!rows.length) throw new Problem("Couldn't save that bill.");
    return { money: await loadMoney(userId) };
  });
}

/** Payments already recorded stay in the ledger. */
export async function removeBill(id: string): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).query(`delete from bills where id = $1 and user_id = $2`, [z.uuid().parse(id), userId]);
    return { money: await loadMoney(userId) };
  });
}

export async function notABill(key: string): Promise<Result<{ money: Money }>> {
  return run(async () => {
    const { userId } = await requireOpen();
    await (await db()).query(`insert into not_bills (user_id, key) values ($1, $2) on conflict do nothing`, [userId, z.string().min(1).max(200).parse(key)]);
    return { money: await loadMoney(userId) };
  });
}

/** A day marked as having nothing to add, which keeps the streak going. Only today or yesterday can be marked. */
export async function markQuiet(date: string, on: boolean): Promise<Result> {
  return run(async () => {
    const { userId } = await requireOpen();
    const day = z.iso.date().parse(date);
    const now = today();
    if (day !== now && day !== shiftDay(now, -1)) throw new Problem("Only today or yesterday can be marked.");
    const { query } = await db();
    if (on) await query(`insert into quiet_days (user_id, date) values ($1, $2) on conflict do nothing`, [userId, day]);
    else await query(`delete from quiet_days where user_id = $1 and date = $2`, [userId, day]);
    return {};
  });
}

/** Picks up changes made on another device. */
export async function refreshMoney(): Promise<Result<Money>> {
  return run(async () => loadMoney((await requireOpen()).userId));
}
