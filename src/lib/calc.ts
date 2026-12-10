import type { Account, Category, Tx } from "./types";

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function inr(paise: number): string {
  const abs = Math.abs(paise);
  const text = abs % 100 === 0 ? whole.format(abs / 100) : exact.format(abs / 100);
  return `${paise < 0 ? "−" : ""}₹${text}`;
}

/** "1,240.5" → 124050. Returns null for anything that is not a plain amount. */
export function toPaise(text: string): number | null {
  const t = text.replace(/[,\s₹]/g, "");
  const m = /^(\d{0,9})(?:\.(\d{0,2}))?$/.exec(t);
  if (!m || !/\d/.test(t)) return null;
  return Number(m[1] || 0) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** Applies one keypad press to the typed amount. */
export function pressKey(value: string, key: string): string {
  if (key === "del") return value.slice(0, -1);
  if (key === ".") return value.includes(".") ? value : `${value || "0"}.`;
  const [rupees, paise] = value.split(".");
  if (paise !== undefined) return paise.length >= 2 ? value : value + key;
  if (rupees.length >= 9) return value;
  return rupees === "0" ? key : value + key;
}

const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
export const today = (now = new Date()) => indiaDate.format(now);

export const monthOf = (date: string) => date.slice(0, 7);
export function daysIn(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
export function showDate(date: string, options: Intl.DateTimeFormatOptions): string {
  const full = date.length === 7 ? `${date}-01` : date;
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${full}T00:00:00Z`));
}

export function balances(accounts: Account[], txs: Tx[]): Map<string, number> {
  const out = new Map(accounts.map((a) => [a.id, a.opening]));
  const add = (id: string | null, n: number) => {
    if (id && out.has(id)) out.set(id, out.get(id)! + n);
  };
  for (const t of txs) {
    add(t.accountId, t.kind === "received" ? t.amount : -t.amount);
    if (t.kind === "transfer") add(t.toAccountId, t.amount);
  }
  return out;
}

/** Transfers between your own accounts are neither spending nor income. */
export function totals(txs: Tx[]) {
  let spent = 0;
  let received = 0;
  for (const t of txs) {
    if (t.kind === "spent") spent += t.amount;
    if (t.kind === "received") received += t.amount;
  }
  return { spent, received };
}

export function dailySpend(txs: Tx[], month: string): number[] {
  const days = Array<number>(daysIn(month)).fill(0);
  for (const t of txs) if (t.kind === "spent" && monthOf(t.date) === month) days[Number(t.date.slice(8)) - 1] += t.amount;
  return days;
}

/** Spending added up day by day, for comparing one month's pace with another's. */
export function runningSpend(txs: Tx[], month: string, upTo = 31): number[] {
  let sum = 0;
  return dailySpend(txs, month).slice(0, upTo).map((d) => (sum += d));
}

/** Days this month with nothing spent, counted from when the person started keeping track. */
export function quietDays(txs: Tx[], now: string): { quiet: number; of: number } {
  const month = monthOf(now);
  const first = txs.reduce((d, t) => (t.date < d ? t.date : d), now);
  const start = monthOf(first) === month ? Number(first.slice(8)) : 1;
  const days = dailySpend(txs, month).slice(start - 1, Number(now.slice(8)));
  return { quiet: days.filter((d) => d === 0).length, of: days.length };
}

/** One rent payment would flatten every other bar, so very tall days are cut at 4× a typical day. */
export function stripScale(days: number[]): number {
  const used = days.filter((d) => d > 0).sort((a, b) => a - b);
  if (!used.length) return 1;
  return Math.min(used[used.length - 1], used[Math.floor((used.length - 1) / 2)] * 4);
}

/** `upTo` limits last month to the same days, so a month in progress is compared fairly. */
export function byCategory(txs: Tx[], month: string, upTo = 31) {
  const prev = shiftMonth(month, -1);
  const rows = new Map<string, { now: number; before: number }>();
  for (const t of txs) {
    if (t.kind !== "spent") continue;
    const m = monthOf(t.date);
    if (m !== month && (m !== prev || Number(t.date.slice(8)) > upTo)) continue;
    const key = t.category ?? "Other";
    const row = rows.get(key) ?? { now: 0, before: 0 };
    if (m === month) row.now += t.amount;
    else row.before += t.amount;
    rows.set(key, row);
  }
  return [...rows].map(([category, r]) => ({ category, ...r })).sort((a, b) => b.now - a.now || b.before - a.before);
}

/** Categories paid about once a month. They count against the budget but not towards the daily pace. */
export const fixedNames = (categories: Category[]) => categories.filter((c) => c.fixed && c.kind === "spent").map((c) => c.name);

export function budgetStatus(txs: Tx[], budget: number, now: string, fixed: string[], toCome = 0) {
  const month = monthOf(now);
  const day = Number(now.slice(8));
  const last = daysIn(month);
  let spent = 0;
  let everyday = 0;
  for (const t of txs) {
    if (t.kind !== "spent" || monthOf(t.date) !== month || t.date > now) continue;
    spent += t.amount;
    if (!fixed.includes(t.category ?? "")) everyday += t.amount;
  }
  const left = budget - spent;
  // Money already promised to bills is not free to spend.
  const free = left - toCome;
  const daysLeft = last - day + 1;
  let runsOut: string | null = null;
  if (free > 0 && day >= 5 && everyday > 0) {
    const on = day + Math.ceil(free / (everyday / day));
    if (on <= last) runsOut = `${month}-${String(on).padStart(2, "0")}`;
  }
  return { spent, left, free, daysLeft, perDay: free > 0 ? Math.floor(free / daysLeft / 100) * 100 : 0, runsOut };
}

export function shiftDay(date: string, by: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + by * 864e5).toISOString().slice(0, 10);
}

/** Warns when an account is under its limit, or will be within ten days at the pace of the last two weeks. */
export function accountRisk(a: Account, balance: number, txs: Tx[], now: string, fixed: string[]): { below: number } | { on: string } | null {
  if (a.min === null) return null;
  if (balance < a.min) return { below: a.min - balance };
  const since = shiftDay(now, -13);
  const recent = txs.filter((t) => t.kind === "spent" && t.accountId === a.id && t.date >= since && t.date <= now && !fixed.includes(t.category ?? ""));
  if (new Set(recent.map((t) => t.date)).size < 3) return null;
  const perDay = recent.reduce((sum, t) => sum + t.amount, 0) / 14;
  const days = Math.floor((balance - a.min) / perDay) + 1;
  return days <= 10 ? { on: shiftDay(now, days) } : null;
}

export type Pair = { out: Tx; in: Tx };
export const pairKey = (out: string, into: string) => `${out}:${into}`;

/**
 * Money leaving one of your accounts and the same amount reaching another within three days is probably a transfer.
 * It is only ever suggested: paying a friend ₹500 and being paid ₹500 looks exactly the same.
 */
export function findTransfers(txs: Tx[], dismissed: string[]): Pair[] {
  const no = new Set(dismissed);
  const real = (t: Tx) => t.note !== "Not on statement";
  const arrivals = new Map<number, Tx[]>();
  for (const t of txs) if (t.kind === "received" && real(t) && !["Salary", "Refund", "Interest"].includes(t.category ?? "")) arrivals.set(t.amount, [...(arrivals.get(t.amount) ?? []), t]);
  const gap = (p: Pair) => Math.abs(Date.parse(p.out.date) - Date.parse(p.in.date)) / 864e5;
  const pairs = txs
    .filter((t) => t.kind === "spent" && real(t))
    .flatMap((out) => (arrivals.get(out.amount) ?? []).filter((t) => t.accountId !== out.accountId && !no.has(pairKey(out.id, t.id))).map((t) => ({ out, in: t })))
    .filter((p) => gap(p) <= 3)
    .sort((a, b) => gap(a) - gap(b) || b.out.date.localeCompare(a.out.date));
  const used = new Set<string>();
  return pairs.filter((p) => {
    if (used.has(p.out.id) || used.has(p.in.id)) return false;
    used.add(p.out.id).add(p.in.id);
    return true;
  });
}

export function dayName(date: string, now: string): string {
  if (date === now) return "Today";
  if (date === shiftDay(now, -1)) return "Yesterday";
  return showDate(date, { weekday: "short", day: "numeric", month: "short" });
}

export const newestFirst = (a: Tx, b: Tx) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function toCsv(accounts: Account[], txs: Tx[]): string {
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [...txs].sort(newestFirst).map((t) =>
    [t.date, t.kind, (t.amount / 100).toFixed(2), name.get(t.accountId) ?? "", name.get(t.toAccountId ?? "") ?? "", t.category ?? "", t.note ?? ""].map(cell).join(","),
  );
  return ["Date,Type,Amount (INR),Account,To account,Category,Note", ...rows].join("\r\n");
}
