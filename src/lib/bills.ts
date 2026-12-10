import { daysIn, shiftDay, shiftMonth } from "./calc.ts";
import type { Bill, Every, Tx } from "./types.ts";

const gapDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const CYCLE: Record<Every, { months: number; days: number; low: number; high: number }> = {
  week: { months: 0, days: 7, low: 6, high: 8 },
  month: { months: 1, days: 30, low: 26, high: 35 },
  quarter: { months: 3, days: 91, low: 84, high: 98 },
  year: { months: 12, days: 365, low: 355, high: 376 },
};

/** The nth date counting from `start`. A bill on the 31st falls on the last day of shorter months, then returns to the 31st. */
export function occurrence(start: string, every: Every, n: number): string {
  const c = CYCLE[every];
  if (!c.months) return shiftDay(start, n * c.days);
  const month = shiftMonth(start.slice(0, 7), n * c.months);
  return `${month}-${String(Math.min(Number(start.slice(8)), daysIn(month))).padStart(2, "0")}`;
}

/** What identifies a payee. Entries without a note can only be recognised by category. */
const payee = (t: Tx) => t.note?.trim().toLowerCase() ?? null;

/** Payments that belong to a bill, oldest first. */
export function paymentsOf(b: Bill, txs: Tx[]): Tx[] {
  const names = [b.match, b.name.toLowerCase()].filter((n): n is string => Boolean(n));
  return txs
    .filter((t) => {
      if (t.kind !== "spent") return false;
      const note = payee(t);
      if (note) return names.some((n) => note === n || (n.length >= 4 && note.includes(n)));
      return b.match === null && t.category === b.category && Math.abs(t.amount - b.amount) <= b.amount * 0.3;
    })
    .sort((x, y) => x.date.localeCompare(y.date) || x.createdAt.localeCompare(y.createdAt));
}

export type Due = { bill: Bill; date: string; /** Negative when overdue. */ days: number; amount: number; /** The previous amount, if the latest payment was higher. */ was: number | null };

/** The next date a bill needs paying: the one after the date ticked off by hand, or after whichever date the last payment was closest to. */
export function nextDue(b: Bill, txs: Tx[], now: string): Due {
  const paid = paymentsOf(b, txs).filter((t) => t.date <= now);
  const last = paid[paid.length - 1];
  const byHand = b.settled && b.settledOn && (!last || last.date <= b.settledOn);
  const after = byHand ? b.settled : last?.date;
  let n = 0;
  if (after) {
    while (occurrence(b.due, b.every, n) <= after) n++;
    // Paying a few days early still settles the date ahead.
    if (!byHand && gapDays(after, occurrence(b.due, b.every, n)) <= CYCLE[b.every].days * 0.4) n++;
  }
  const date = occurrence(b.due, b.every, n);
  const before = paid[paid.length - 2];
  return { bill: b, date, days: gapDays(now, date), amount: last?.amount ?? b.amount, was: last && before && last.amount > before.amount * 1.02 ? before.amount : null };
}

export const monthly = (amount: number, every: Every) => Math.round(every === "week" ? (amount * 52) / 12 : amount / CYCLE[every].months);

/** What bills will still take before the month ends, including any that are overdue. */
export function stillToCome(dues: Due[], now: string): number {
  const end = `${now.slice(0, 7)}-${daysIn(now.slice(0, 7))}`;
  let sum = 0;
  for (const d of dues) for (let n = 0, at = d.date; at <= end && n < 6; n++, at = occurrence(d.date, d.bill.every, n)) sum += d.amount;
  return sum;
}

export type Found = { key: string; name: string; match: string | null; amount: number; every: Every; due: string; category: string; accountId: string; times: number };

/**
 * Finds payments that repeat on a steady rhythm. Somewhere you visit often, like a food app, has irregular gaps and is left out.
 * Two payments are enough only when the amounts nearly agree.
 */
export function findBills(txs: Tx[], bills: Bill[], dismissed: string[], now: string): Found[] {
  const covered = new Set(bills.flatMap((b) => paymentsOf(b, txs).map((t) => t.id)));
  const no = new Set(dismissed);
  const groups = new Map<string, Tx[]>();
  for (const t of txs) {
    const note = payee(t);
    if (t.kind !== "spent" || covered.has(t.id) || t.date > now || note === "not on statement" || note === "atm withdrawal" || note === "bank entry" || note === "from statement") continue;
    const key = note ? `note:${note}` : `category:${t.category}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const found: Found[] = [];
  for (const [key, list] of groups) {
    if (no.has(key) || list.length < 2) continue;
    const run = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const gaps = run.slice(1).map((t, i) => gapDays(run[i].date, t.date));
    const every = (Object.keys(CYCLE) as Every[]).find((e) => gaps.every((g) => g >= CYCLE[e].low && g <= CYCLE[e].high));
    if (!every) continue;
    const amounts = run.map((t) => t.amount);
    const spread = (Math.max(...amounts) - Math.min(...amounts)) / Math.max(...amounts);
    const enough = every === "week" ? run.length >= 4 && spread <= 0.1 : run.length >= 3 ? spread <= 0.6 : spread <= 0.15;
    const last = run[run.length - 1];
    const due = occurrence(last.date, every, 1);
    if (!enough || gapDays(due, now) > 14) continue;
    found.push({ key, name: last.note ?? last.category ?? "Bill", match: payee(last), amount: last.amount, every, due: last.date, category: last.category ?? "Other", accountId: last.accountId, times: run.length });
  }
  return found.sort((a, b) => b.amount - a.amount);
}

/** Bills due within a week that an account cannot cover, taking earlier ones first and keeping its limit intact. */
export function shortfalls(dues: Due[], balance: Map<string, number>, floor: Map<string, number>): { due: Due; short: number }[] {
  const left = new Map(balance);
  const out: { due: Due; short: number }[] = [];
  for (const d of [...dues].filter((x) => x.days <= 7).sort((a, b) => a.date.localeCompare(b.date))) {
    const id = d.bill.accountId;
    if (!id || !left.has(id)) continue;
    const after = left.get(id)! - d.amount;
    left.set(id, after);
    const min = floor.get(id) ?? 0;
    if (after < min) out.push({ due: d, short: min - after });
  }
  return out;
}

export function whenDue(days: number, name: string): string {
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return "1 day overdue";
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return days <= 14 ? `Due in ${days} days` : `Due ${name}`;
}
