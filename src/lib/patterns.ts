import { byCategory, daysIn, inr, monthOf, runningSpend, shiftDay, shiftMonth, showDate, totals } from "./calc.ts";
import type { Tx } from "./types.ts";

/** Weekdays, Monday first. */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
/** Whole rupees, so a pattern reads as a figure rather than an exact amount. */
const rupees = (paise: number) => inr(Math.round(paise / 100) * 100);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const SMALL = 20000;

export type Pattern = {
  id: string;
  icon: "up" | "down" | "pace" | "calendar" | "coins" | "place" | "receipt" | "kept" | "leaf" | "pie";
  title: string;
  text: string;
  tone?: "good" | "warn";
};

/** Average spending on each weekday over the last 12 weeks, Monday first. Fixed costs such as rent are left out, as they say nothing about habits. */
export function weekdaySpend(txs: Tx[], now: string, fixed: string[]): { avg: number[]; weeks: number } {
  const first = txs.reduce((d, t) => (t.date < d ? t.date : d), now);
  const start = [shiftDay(now, -83), first].sort().at(-1)!;
  const sums = Array<number>(7).fill(0);
  const counts = Array<number>(7).fill(0);
  for (let d = start; d <= now; d = shiftDay(d, 1)) counts[weekday(d)]++;
  for (const t of txs) if (t.kind === "spent" && t.date >= start && t.date <= now && !fixed.includes(t.category ?? "")) sums[weekday(t.date)] += t.amount;
  let days = 0;
  for (let d = start; d <= now; d = shiftDay(d, 1)) days++;
  return { avg: sums.map((s, i) => (counts[i] ? Math.round(s / counts[i]) : 0)), weeks: Math.floor(days / 7) };
}

/** Spending added up day by day for a month and the one before, for drawing both on one chart. `upTo` is today for the current month. */
export function pace(txs: Tx[], month: string, now: string) {
  const prev = shiftMonth(month, -1);
  const upTo = month === monthOf(now) ? Number(now.slice(8)) : daysIn(month);
  return { month, prev, upTo, days: daysIn(month), current: runningSpend(txs, month, upTo), before: runningSpend(txs, prev, daysIn(prev)) };
}

/**
 * Plain observations about one month's spending, most useful first.
 * Each needs enough data to be worth saying, so a new profile sees few or none.
 */
export function patterns(txs: Tx[], month: string, now: string, fixed: string[]): Pattern[] {
  const out: Pattern[] = [];
  const current = month === monthOf(now);
  const p = pace(txs, month, now);
  const prevName = showDate(p.prev, { month: "long" });
  const mine = txs.filter((t) => monthOf(t.date) === month && t.date <= now);
  const spends = mine.filter((t) => t.kind === "spent");
  const spent = totals(mine).spent;
  const before = p.before.length ? p.before[Math.min(p.upTo, p.before.length) - 1] : 0;

  // Against last month, at the same point.
  if (spent && before) {
    const diff = spent - before;
    if (Math.abs(diff) >= 50000 && Math.abs(diff) / before >= 0.05) {
      const when = current ? `by this point in ${prevName}` : `in ${prevName}`;
      out.push(diff > 0
        ? { id: "pace", icon: "up", tone: "warn", title: `${rupees(diff)} more than ${current ? "this time in" : "in"} ${prevName}`, text: `You’ve spent ${rupees(spent)}, against ${rupees(before)} ${when}.` }
        : { id: "pace", icon: "down", tone: "good", title: `${rupees(-diff)} less than ${current ? "this time in" : "in"} ${prevName}`, text: `You’ve spent ${rupees(spent)}, against ${rupees(before)} ${when}.` });
    }
  }

  // Where the month is heading, from the days actually tracked.
  const day = p.upTo;
  const first = txs.reduce((d, t) => (t.date < d ? t.date : d), now);
  const from = monthOf(first) === month ? Number(first.slice(8)) : 1;
  const tracked = day - from + 1;
  if (current && tracked >= 5 && day < p.days && spends.length >= 3) {
    const fixedSpent = spends.filter((t) => fixed.includes(t.category ?? "")).reduce((s, t) => s + t.amount, 0);
    const perDay = (spent - fixedSpent) / tracked;
    const projected = Math.round(spent + perDay * (p.days - day));
    out.push({ id: "projection", icon: "pace", title: `About ${rupees(projected)} by the end of the month`, text: `If you keep spending about ${rupees(perDay)} a day. Rent and other fixed costs are counted once.` });
  }

  // Categories that changed most.
  const rows = byCategory(txs.filter((t) => t.date <= now), month, current ? day : 31).filter((r) => r.before > 0);
  const up = rows.map((r) => ({ ...r, d: r.now - r.before })).filter((r) => r.d >= 50000 && r.d / r.before >= 0.25).sort((a, b) => b.d - a.d)[0];
  if (up) out.push({ id: "cat-up", icon: "up", tone: "warn", title: `${rupees(up.d)} more on ${up.category} than ${current ? "this time in" : "in"} ${prevName}`, text: `${rupees(up.now)} this month, against ${rupees(up.before)} ${current ? "by this point in" : "in all of"} ${prevName}.` });

  // Small spends.
  const small = spends.filter((t) => t.amount < SMALL && !fixed.includes(t.category ?? ""));
  if (small.length >= 5) out.push({ id: "small", icon: "coins", title: "Small spends add up", text: `${small.length} spends under ${inr(SMALL)} came to ${rupees(small.reduce((s, t) => s + t.amount, 0))}.` });

  // The place or item paid for most often, by note.
  const places = new Map<string, { name: string; n: number; sum: number }>();
  for (const t of spends) {
    const name = t.note?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const e = places.get(key) ?? { name, n: 0, sum: 0 };
    e.n++;
    e.sum += t.amount;
    places.set(key, e);
  }
  const often = [...places.values()].sort((a, b) => b.n - a.n || b.sum - a.sum)[0];
  if (often && often.n >= 3) out.push({ id: "place", icon: "place", title: `${often.name}, ${often.n} times`, text: `${rupees(often.sum)} in all this month, about ${rupees(often.sum / often.n)} each time.` });

  // Habits by weekday, over the last 12 weeks.
  const w = weekdaySpend(txs, current ? now : `${month}-${String(p.days).padStart(2, "0")}`, fixed);
  if (w.weeks >= 3 && w.avg.some((a) => a > 0)) {
    const top = w.avg.indexOf(Math.max(...w.avg));
    const others = w.avg.filter((_, i) => i !== top);
    const rest = others.reduce((s, a) => s + a, 0) / others.length;
    const weekendWins = top >= 5 && (w.avg[5] + w.avg[6]) / 2 >= (w.avg.slice(0, 5).reduce((s, a) => s + a, 0) / 5) * 1.3;
    if (w.avg[top] >= rest * 1.3 && !weekendWins) out.push({ id: "weekday", icon: "calendar", title: `${WEEKDAYS[top]}s cost the most`, text: `About ${rupees(w.avg[top])} on an average ${WEEKDAYS[top]}, against ${rupees(rest)} on other days.` });
    const weekend = (w.avg[5] + w.avg[6]) / 2;
    const weekdays = w.avg.slice(0, 5).reduce((s, a) => s + a, 0) / 5;
    if (weekdays > 0 && weekend / weekdays >= 1.3) out.push({ id: "weekend", icon: "calendar", title: weekend / weekdays >= 3 ? "Most spending happens at weekends" : `Weekends cost ${(weekend / weekdays).toFixed(1)} times a weekday`, text: `About ${rupees(weekend)} a day at weekends, against ${rupees(weekdays)} on weekdays. ${WEEKDAYS[top]} is the costliest day.` });
    else if (weekend > 0 && weekdays > 0 && weekend / weekdays <= 0.75) out.push({ id: "weekend", icon: "calendar", tone: "good", title: "Weekends are lighter", text: `About ${rupees(weekend)} a day at weekends, against ${rupees(weekdays)} on weekdays.` });
  }

  // The biggest share, and the biggest single spend outside fixed costs.
  const cats = byCategory(mine, month).filter((r) => r.now > 0 && !fixed.includes(r.category));
  const everyday = cats.reduce((s, r) => s + r.now, 0);
  if (cats.length >= 2 && everyday) out.push({ id: "share", icon: "pie", title: `${cats[0].category} is your biggest daily spend`, text: `${rupees(cats[0].now)} of ${rupees(everyday)} (${pct(cats[0].now / everyday)}) this month, leaving out rent and other fixed costs.` });
  const largest = spends.filter((t) => !fixed.includes(t.category ?? "")).sort((a, b) => b.amount - a.amount)[0];
  if (largest && spends.length >= 3) out.push({ id: "largest", icon: "receipt", title: `Largest spend: ${rupees(largest.amount)}`, text: `${largest.note ? `${largest.note}, ` : ""}${largest.category ?? "Other"}, on ${showDate(largest.date, { day: "numeric", month: "long" })}.` });

  // What was kept from what came in.
  const received = totals(mine).received;
  if (received > 0 && spent > 0) {
    const kept = received - spent;
    out.push(kept >= 0
      ? { id: "kept", icon: "kept", tone: "good", title: `${pct(kept / received)} of your money in is left over`, text: `${rupees(received)} came in and you spent ${rupees(spent)}.` }
      : { id: "kept", icon: "kept", tone: "warn", title: `You spent ${rupees(-kept)} more than came in`, text: `${rupees(received)} came in and you spent ${rupees(spent)} this month.` });
  }

  // Categories that fell, and days with nothing spent.
  const down = rows.map((r) => ({ ...r, d: r.before - r.now })).filter((r) => r.d >= 50000 && r.d / r.before >= 0.25).sort((a, b) => b.d - a.d)[0];
  if (down) out.push(down.now === 0
    ? { id: "cat-down", icon: "down", tone: "good", title: `No ${down.category} ${current ? "so far" : ""} this month`.replace("  ", " "), text: `Against ${rupees(down.before)} ${current ? "by this point in" : "in all of"} ${prevName}.` }
    : { id: "cat-down", icon: "down", tone: "good", title: `${rupees(down.d)} less on ${down.category} than ${current ? "this time in" : "in"} ${prevName}`, text: `${rupees(down.now)} this month, against ${rupees(down.before)} ${current ? "by this point in" : "in all of"} ${prevName}.` });
  const daily = Array<number>(p.days).fill(0);
  for (const t of spends) daily[Number(t.date.slice(8)) - 1] += t.amount;
  const counted = daily.slice(from - 1, day);
  const none = counted.filter((d) => d === 0).length;
  if (none > 0 && counted.length >= 5 && monthOf(first) <= month) out.push({ id: "none", icon: "leaf", tone: "good", title: `${none} no-spend ${none === 1 ? "day" : "days"}`, text: `Out of ${counted.length} ${current ? "days so far" : "days"} this month.` });
  return out;
}
