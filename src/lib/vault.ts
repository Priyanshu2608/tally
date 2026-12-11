import { keyed } from "./codes.ts";
import { sealer, type Sealer } from "./seal.ts";
import { secret } from "./secret.ts";
import type { Query } from "./db.ts";

/**
 * Money details are stored encrypted. Rows written before encryption still hold plain columns,
 * so every reader accepts either, and `sealLegacy` converts old rows when the server starts.
 */
let cached: Sealer | undefined;
const box = () => (cached ??= sealer(secret()));

type AccountSecret = { name: string; last4: string | null; opening: number; min: number | null };
type TxSecret = { amount: number; note: string | null };
type BillSecret = { name: string; amount: number; match: string | null };

export const sealAccount = (id: string, a: AccountSecret) => box().seal(`accounts:${id}`, a);
export const sealTx = (id: string, t: TxSecret) => box().seal(`transactions:${id}`, t);
export const sealBill = (id: string, b: BillSecret) => box().seal(`bills:${id}`, b);
export const sealBudget = (scope: "users" | "categories", id: string, budget: number | null) => (budget === null ? null : box().seal(`${scope}:${id}:budget`, budget));
export const sealText = (scope: string, id: string, text: string) => box().seal(`${scope}:${id}`, text);

/** A statement line's date, amount and balance, as a fingerprint: equal lines match, but the figures can't be read back. */
export const lineFingerprint = (key: string) => keyed(secret(), "statement-line", key);

type Row = Record<string, unknown> & { id: string; sealed?: string | null };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function openAccount(r: Row): AccountSecret {
  if (r.sealed) return box().open<AccountSecret>(`accounts:${r.id}`, r.sealed);
  return { name: String(r.name ?? ""), last4: (r.last4 as string | null) ?? null, opening: num(r.opening) ?? 0, min: num(r.min) };
}
export function openTx(r: Row): TxSecret {
  if (r.sealed) return box().open<TxSecret>(`transactions:${r.id}`, r.sealed);
  return { amount: num(r.amount) ?? 0, note: (r.note as string | null) ?? null };
}
export function openBill(r: Row): BillSecret {
  if (r.sealed) return box().open<BillSecret>(`bills:${r.id}`, r.sealed);
  return { name: String(r.name ?? ""), amount: num(r.amount) ?? 0, match: (r.match as string | null) ?? null };
}
export function openBudget(scope: "users" | "categories", id: string, sealed: string | null | undefined, plain: unknown): number | null {
  return sealed ? box().open<number>(`${scope}:${id}:budget`, sealed) : num(plain);
}
export const openText = (scope: string, id: string, sealed: string | null | undefined, plain: unknown) => (sealed ? box().open<string>(`${scope}:${id}`, sealed) : String(plain ?? ""));

/** Seals a value and checks it opens to the same thing before the plain copy is removed. */
function sure<T>(sealed: string, scope: string, value: T): string {
  if (JSON.stringify(box().open(scope, sealed)) !== JSON.stringify(value)) throw new Error(`Sealing check failed for ${scope}`);
  return sealed;
}

/**
 * Encrypts rows saved before encryption existed, then clears their plain columns.
 * Each row is changed on its own and only if still unsealed, so it is safe to run on every start and from several servers at once.
 */
export async function sealLegacy(query: Query): Promise<number> {
  let done = 0;
  const each = async <R extends Row>(select: string, write: (r: R) => Promise<unknown>) => {
    for (;;) {
      const { rows } = await query<R>(`${select} limit 500`);
      for (const r of rows) await write(r);
      done += rows.length;
      if (rows.length < 500) return;
    }
  };
  await each(`select id, name, last4, opening::float8 as opening, min_balance::float8 as min from accounts where sealed is null`, async (r) => {
    const a = openAccount(r);
    await query(`update accounts set sealed = $2, name = null, last4 = null, opening = null, min_balance = null where id = $1 and sealed is null`, [r.id, sure(sealAccount(r.id, a), `accounts:${r.id}`, a)]);
  });
  await each(`select id, amount::float8 as amount, note from transactions where sealed is null`, async (r) => {
    const t = openTx(r);
    await query(`update transactions set sealed = $2, amount = null, note = null where id = $1 and sealed is null`, [r.id, sure(sealTx(r.id, t), `transactions:${r.id}`, t)]);
  });
  await each(`select id, name, amount::float8 as amount, match from bills where sealed is null`, async (r) => {
    const b = openBill(r);
    await query(`update bills set sealed = $2, name = null, amount = null, match = null where id = $1 and sealed is null`, [r.id, sure(sealBill(r.id, b), `bills:${r.id}`, b)]);
  });
  await each(`select id, budget::float8 as budget from categories where sealed is null and budget is not null`, async (r) => {
    await query(`update categories set sealed = $2, budget = null where id = $1 and sealed is null`, [r.id, sure(sealBudget("categories", r.id, Number(r.budget))!, `categories:${r.id}:budget`, Number(r.budget))]);
  });
  await each(`select id, budget::float8 as budget from users where budget_sealed is null and budget is not null`, async (r) => {
    await query(`update users set budget_sealed = $2, budget = null where id = $1 and budget_sealed is null`, [r.id, sure(sealBudget("users", r.id, Number(r.budget))!, `users:${r.id}:budget`, Number(r.budget))]);
  });
  await each(`select id::text as id, message from feedback where sealed is null and message is not null`, async (r) => {
    await query(`update feedback set sealed = $2, message = null where id = $1 and sealed is null`, [r.id, sure(sealText("feedback", r.id, String(r.message)), `feedback:${r.id}`, String(r.message))]);
  });
  // Plain statement line keys read "date|amount|balance". Fingerprints are hex, so they never contain "|".
  await each(`select account_id || ':' || key as id, account_id, key from statement_lines where key like '%|%'`, async (r) => {
    await query(`update statement_lines set key = $3 where account_id = $1 and key = $2`, [r.account_id, r.key, lineFingerprint(String(r.key))]);
  });
  return done;
}
