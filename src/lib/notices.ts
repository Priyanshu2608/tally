import { nextDue, shortfalls, stillToCome, type Due } from "./bills.ts";
import { accountRisk, balances, budgetStatus, fixedNames, inr, monthOf, shiftDay, showDate } from "./calc.ts";
import type { Account, Bill, Category, Tx } from "./types.ts";

/** `key` names the cause. Each cause is sent once, so a warning never repeats day after day. */
export type Notice = { key: string; text: string; open: "bills" | "today" | "statement" | "add" };
type Book = { accounts: Account[]; txs: Tx[]; budget: number | null; categories: Category[]; bills: Bill[]; quiet?: string[] };

const names = (list: string[]) => (list.length < 3 ? list.join(" and ") : `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`);

/** What is worth a notification this morning, most urgent first. Amounts are left out unless the person asked for them. */
export function morning(book: Book, now: string, amounts: boolean): Notice[] {
  const { accounts, txs, budget, categories, bills } = book;
  const month = monthOf(now);
  const money = (p: number) => (amounts ? ` (${inr(p)})` : "");
  const dues = bills.map((b) => nextDue(b, txs, now));
  const out: Notice[] = [];

  const bill = (d: Due, stage: string, text: string) => out.push({ key: `bill:${d.bill.id}:${d.date}:${stage}`, text, open: "bills" });
  for (const d of dues.sort((a, b) => a.date.localeCompare(b.date))) {
    if (d.days === 3 || d.days === 2) bill(d, "ahead", `${d.bill.name}${money(d.amount)} is due in ${d.days} days, on ${showDate(d.date, { weekday: "long", day: "numeric", month: "long" })}.`);
    else if (d.days === 0) bill(d, "today", `${d.bill.name}${money(d.amount)} is due today.`);
    else if (d.days === 1) bill(d, "soon", `${d.bill.name}${money(d.amount)} is due tomorrow.`);
    else if (d.days <= -2 && d.days >= -10) bill(d, "late", `${d.bill.name}${money(d.amount)} looks overdue. Tick it off if you’ve paid.`);
  }

  const balance = balances(accounts, txs);
  const floor = new Map(accounts.flatMap((a) => (a.min === null ? [] : [[a.id, a.min] as const])));
  const short = shortfalls(dues, balance, floor);
  for (const a of accounts) {
    if (a.type === "card") continue;
    const mine = short.filter((s) => s.due.bill.accountId === a.id);
    if (mine.length) out.push({ key: `short:${a.id}:${mine.map((m) => m.due.date).join()}`, text: `${a.name} may not cover ${names(mine.map((m) => m.due.bill.name))} this week${amounts ? `. It’s ${inr(mine[mine.length - 1].short)} short` : ""}.`, open: "today" });
    const risk = accountRisk(a, balance.get(a.id) ?? 0, txs, now, fixedNames(categories));
    if (risk && "below" in risk) out.push({ key: `low:${a.id}:${month}`, text: `${a.name} is${amounts ? ` ${inr(risk.below)}` : ""} under the limit you set.`, open: "today" });
    else if (risk) out.push({ key: `lowsoon:${a.id}:${month}`, text: `${a.name} may go under your limit around ${showDate(risk.on, { day: "numeric", month: "long" })}.`, open: "today" });
  }

  if (budget !== null) {
    const s = budgetStatus(txs, budget, now, fixedNames(categories), stillToCome(dues, now));
    if (s.left < 0) out.push({ key: `budget:over:${month}`, text: `You’re${amounts ? ` ${inr(-s.left)}` : ""} over this month’s budget.`, open: "today" });
    else if (s.runsOut) out.push({ key: `budget:pace:${month}`, text: `At this pace your budget runs out on ${showDate(s.runsOut, { day: "numeric", month: "long" })}.`, open: "today" });
  }
  const over = categories.filter((c) => c.kind === "spent" && c.budget !== null && budgetStatus(txs.filter((t) => t.category === c.name), c.budget, now, []).left < 0);
  for (const c of over) out.push({ key: `category:${c.id}:${month}`, text: `${c.name} is over its budget this month.`, open: "today" });

  const day = Number(now.slice(8));
  if (day >= 2 && day <= 5 && accounts.some((a) => a.type === "bank")) out.push({ key: `statement:${month}`, text: `${showDate(shiftDay(`${month}-01`, -1), { month: "long" })} is over. Upload your bank statement to check nothing was missed.`, open: "statement" });
  return out;
}

/** The evening nudge, only when nothing has been recorded for today and the day wasn't marked as spending nothing. */
export function evening(book: Book, now: string): Notice[] {
  return book.accounts.length && !book.txs.some((t) => t.date === now) && !book.quiet?.includes(now) ? [{ key: `evening:${now}`, text: "Spent anything today? It takes a few seconds to add.", open: "add" }] : [];
}

/** Several notices become one notification. */
export function bundle(list: Notice[]): { title: string; body: string; open: Notice["open"] } {
  if (list.length === 1) return { title: "Tally", body: list[0].text, open: list[0].open };
  return { title: `${list.length} things to check`, body: list.slice(0, 4).map((n) => n.text).join("\n"), open: list.every((n) => n.open === list[0].open) ? list[0].open : "today" };
}

/** Addresses come from the browser, so only the real push services are ever contacted. */
export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}
