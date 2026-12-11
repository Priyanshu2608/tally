"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Problem, requireOpen } from "./auth";
import { db, loadMoney, type Money } from "./db";
import { shiftDay, today } from "./calc";
import { run } from "./run";
import { gapDate, lineKey, matchLines } from "./statement";
import { OTHER, type Account, type Bill, type Category, type Result, type Tx } from "./types";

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
      `insert into accounts (id, user_id, name, type, last4, opening, min_balance) values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (id) do update set name = $3, type = $4, last4 = $5, opening = $6, min_balance = $7 where accounts.user_id = $2 returning id`,
      [a.id, userId, a.name, a.type, a.last4, a.opening, a.min],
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
      await q(
        `update accounts a set opening = a.opening + m.v from (
           select other, sum(v) as v from (
             select to_account_id as other, amount as v from transactions where user_id = $1 and kind = 'transfer' and account_id = $2
             union all
             select account_id, -amount from transactions where user_id = $1 and kind = 'transfer' and to_account_id = $2
           ) t group by other
         ) m where a.id = m.other and a.user_id = $1`,
        [userId, key],
      );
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
      `insert into transactions (id, user_id, kind, amount, account_id, to_account_id, category, note, date, created_at, gap)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, $8 is not distinct from '${GAP}')
       on conflict (id) do update set kind = $3, amount = $4, account_id = $5, to_account_id = $6, category = $7, note = $8, date = $9
       where transactions.user_id = $2 returning id`,
      [t.id, userId, t.kind, t.amount, t.accountId, t.toAccountId, t.category, t.note || null, t.date, t.createdAt],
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
    await (await db()).query(`update users set budget = $2 where id = $1`, [userId, z.number().int().positive().max(MAX).nullable().parse(paise)]);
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
      if (isNew) await q(`insert into accounts (id, user_id, name, type, last4, opening, min_balance) values ($1,$2,$3,$4,$5,0,$6) on conflict (id) do nothing`, [account.id, userId, account.name, account.type, account.last4, account.min]);
      // Also makes a second upload to the same account wait for this one.
      const own = await q(`select id from accounts where id = $1 and user_id = $2 for update`, [account.id, userId]);
      if (!own.rows.length) throw new Problem("That account wasn't found.");

      // An earlier "not on statement" figure for these days is replaced by the real entries.
      await q(`delete from transactions where user_id = $1 and account_id = $2 and gap and date between $3 and $4`, [userId, account.id, from, to]);

      const seen = new Set((await q<{ key: string }>(`select key from statement_lines where account_id = $1`, [account.id])).rows.map((r) => r.key));
      const fresh = lines.filter((l) => !seen.has(lineKey(l)));
      const mine = await q<{ id: string; date: string; amount: number }>(
        `select t.id, to_char(t.date, 'YYYY-MM-DD') as date,
                (case when t.kind = 'received' or t.to_account_id = $2 then t.amount else -t.amount end)::float8 as amount
         from transactions t where t.user_id = $1 and (t.account_id = $2 or t.to_account_id = $2) and not t.gap
           and t.date between $3::date - 2 and $4::date + 2
           and not exists (select 1 from statement_lines s where s.tx_id = t.id and s.account_id = $2)`,
        [userId, account.id, from, to],
      );
      const pairs = matchLines(fresh, mine.rows);

      // A name you have already sorted keeps the category you gave it.
      const habits = await q<{ kind: string; note: string; category: string }>(
        `select distinct on (kind, lower(note)) kind, lower(note) as note, category from transactions
         where user_id = $1 and note is not null and category is not null order by kind, lower(note), created_at desc`,
        [userId],
      );
      const habit = new Map(habits.rows.map((h) => [`${h.kind}:${h.note}`, h.category]));
      const mineNow = new Set((await q<{ key: string }>(`select kind || ':' || name as key from categories where user_id = $1`, [userId])).rows.map((r) => r.key));
      const rows = fresh.map((l, i) => {
        const kind = l.amount > 0 ? "received" : "spent";
        const category = habit.get(`${kind}:${l.note.toLowerCase()}`) ?? l.category;
        return { id: pairs.get(i) ?? randomUUID(), add: !pairs.has(i), key: lineKey(l), kind, amount: Math.abs(l.amount), category: mineNow.has(`${kind}:${category}`) ? category : OTHER, note: l.note, date: l.date, n: i };
      });
      await q(
        `insert into transactions (id, user_id, kind, amount, account_id, category, note, date, created_at)
         select r.id, $1, r.kind, r.amount, $2, r.category, r.note, r.date, r.date + interval '6 hours' + r.n * interval '1 ms'
         from jsonb_to_recordset($3::jsonb) as r(id uuid, add boolean, kind text, amount bigint, category text, note text, date date, n int) where r.add`,
        [userId, account.id, JSON.stringify(rows)],
      );
      await q(
        `insert into statement_lines (user_id, account_id, key, tx_id) select $1, $2, r.key, r.id from jsonb_to_recordset($3::jsonb) as r(id uuid, key text)`,
        [userId, account.id, JSON.stringify(rows.map(({ id, key }) => ({ id, key })))],
      );

      // Starting balance: whatever makes the account equal the bank's closing balance on the last day.
      const net = await q<{ upto: number; all: number }>(
        // A transfer has one date here, but each bank may book its side on a different day, so the statement's own date wins.
        `with m as (select coalesce((select split_part(s.key, '|', 1)::date from statement_lines s where s.tx_id = t.id and s.account_id = $2), t.date) as date, case when t.kind = 'received' or t.to_account_id = $2 then t.amount else -t.amount end as v
                    from transactions t where t.user_id = $1 and (t.account_id = $2 or t.to_account_id = $2))
         select coalesce(sum(v) filter (where date <= $3), 0)::float8 as upto, coalesce(sum(v), 0)::float8 as all from m`,
        [userId, account.id, to],
      );
      const opening = closing - net.rows[0].upto;
      await q(`update accounts set opening = $3 where id = $1 and user_id = $2`, [account.id, userId, opening]);
      const missing = balanceNow - (opening + net.rows[0].all);
      if (missing) {
        await q(
          `insert into transactions (id, user_id, kind, amount, account_id, category, note, date, gap) values ($1,$2,$3,$4,$5,'Other','${GAP}',$6,true)`,
          [randomUUID(), userId, missing > 0 ? "received" : "spent", Math.abs(missing), account.id, gapDate(to, now)],
        );
      }
      const inside = mine.rows.filter((m) => m.date >= from && m.date <= to).map((m) => m.id);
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
        const { rows } = await q(
          `select 1 from transactions o join transactions i on i.user_id = o.user_id and i.amount = o.amount and i.account_id <> o.account_id
           where o.user_id = $1 and o.id = $2 and i.id = $3 and o.kind = 'spent' and i.kind = 'received' for update`,
          [userId, p.out, p.in],
        );
        if (!rows.length) throw new Problem("Those have changed since. Close this and try again.");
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
        `insert into categories (id, user_id, kind, name, icon, budget, fixed, position)
         values ($1,$2,$3,$4,$5,$6,$7,(select coalesce(max(position), 0) + 1 from categories where user_id = $2))
         on conflict (id) do update set name = $4, icon = $5, budget = $6, fixed = $7 where categories.user_id = $2 and categories.kind = $3 returning id`,
        [c.id, userId, c.kind, c.name, c.icon, spent ? c.budget : null, spent && c.fixed],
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
      `insert into bills (id, user_id, name, amount, every, due, category, account_id, match, settled, settled_on) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       on conflict (id) do update set name = $3, amount = $4, every = $5, due = $6, category = $7, account_id = $8, match = $9, settled = $10, settled_on = $11
       where bills.user_id = $2 returning id`,
      [b.id, userId, b.name, b.amount, b.every, b.due, b.category, b.accountId, b.match || null, b.settled, b.settledOn],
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
