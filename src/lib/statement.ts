import { shiftDay } from "./calc.ts";

/** A word on the page. x and r are its left and right edges; y grows downwards and keeps growing across pages. */
export type Word = { t: string; x: number; r: number; y: number };
export type Line = { date: string; /** Paise. Negative is money out. */ amount: number; balance: number; note: string; category: string };
export type Statement = { bank: string; last4: string | null; opening: number; closing: number; from: string; to: string; lines: Line[]; /** Lines left out because their direction could not be proved. */ dropped: number };

export class StatementError extends Error {
  /** The page's shape with all content hidden, for working out a new layout. */
  report?: string;
  constructor(message: string, report?: string) {
    super(message);
    this.report = report;
  }
}
export const SUPPORTED = "HDFC, ICICI and SBI";

const BANKS: Record<string, { name: string; words: RegExp }> = {
  HDFC: { name: "HDFC", words: /hdfc bank/i },
  ICIC: { name: "ICICI", words: /icici bank/i },
  SBIN: { name: "SBI", words: /state bank of india|\bsbi\b/i },
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const AMOUNT = /^\(?-?(?:₹|rs\.?|inr)?(\d{1,3}(?:,\d{2,3})+|\d+)\.(\d{2})\)?(cr|dr)?\.?$/i;

/** Splits text runs into words, sharing a run's width between its characters. */
export function toWords(items: { str: string; x: number; width: number; y: number }[]): Word[] {
  return items.flatMap((it) => {
    const each = it.width / Math.max(1, it.str.length);
    return [...it.str.matchAll(/\S+/g)].map((m) => ({ t: m[0], x: it.x + m.index * each, r: it.x + (m.index + m[0].length) * each, y: it.y }));
  });
}

type Row = Word[];
function toRows(words: Word[]): Row[] {
  const rows: Row[] = [];
  for (const w of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].y - w.y) < 2.6) last.push(w);
    else rows.push([w]);
  }
  for (const r of rows) r.sort((a, b) => a.x - b.x);
  return rows;
}

function iso(d: number, m: number, y: number): string | null {
  const year = y < 100 ? 2000 + y : y;
  const t = new Date(Date.UTC(year, m - 1, d));
  return year > 1990 && year < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

const monthOf = (s?: string) => (/^[a-z]{3,9}$/i.test(s ?? "") ? MONTHS.indexOf(s!.slice(0, 3).toLowerCase()) + 1 : 0);

/** Reads a date starting at word i, in any of the shapes the three banks print. `below` is the next two rows, where a narrow column wraps the month or year. */
function dateAt(row: Row, i: number, below: Row[]): { date: string; used: number } | null {
  const t = row[i]?.t;
  if (!t) return null;
  const m = /^(\d{1,2})[/.-](\d{1,2}|[a-z]{3,9})[/.-](\d{4}|\d{2})$/i.exec(t);
  if (m) {
    const date = iso(+m[1], +m[2] || monthOf(m[2]), +m[3]);
    return date ? { date, used: 1 } : null;
  }
  if (!/^\d{1,2}$/.test(t)) return null;
  const same = [row[i + 1], row[i + 2]].filter((w, k) => w && w.x - row[i].x < 50 && (k === 0 ? monthOf(w.t) : monthOf(row[i + 1]?.t) && /^(19|20)\d{2}$/.test(w.t)));
  const stacked = below.flatMap((r) => r.filter((w) => Math.abs(w.x - row[i].x) < 6 || (w.x > row[i].x && w.x - row[i].x < 30 && /^(19|20)\d{2}$/.test(w.t))));
  const rest = [...same, ...stacked].map((w) => w.t);
  const year = rest.find((w) => /^(19|20)\d{2}$/.test(w));
  const date = monthOf(rest[0]) && year ? iso(+t, monthOf(rest[0]), +year) : null;
  return date ? { date, used: 1 + same.length } : null;
}

type Money = { value: number; x: number; r: number; at: number };
/** Some statements print 500.0 or 500. Those count only inside the amount columns, and the running balance still has to agree. */
const LOOSE = /^\(?-?(?:₹|rs\.?|inr)?(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?\)?(cr|dr)?\.?$/i;
type Zone = { from: number; edges: number[] } | null;

function moneyIn(row: Row, zone: Zone = null): Money[] {
  return row.flatMap((w, at) => {
    const loose = zone && w.x >= zone.from - 4 && (/\.\d/.test(w.t) || zone.edges.some((e) => Math.abs(e - w.r) < 3)) ? LOOSE.exec(w.t) : null;
    const m = AMOUNT.exec(w.t) ?? loose;
    if (!m) return [];
    const next = row[at + 1]?.t.toLowerCase().replace(/[().]/g, "");
    const minus = w.t.includes("-") || m[3]?.toLowerCase() === "dr" || (!m[3] && next === "dr");
    const value = Number(m[1].replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
    return [{ value: minus ? -value : value, x: w.x, r: w.r, at }];
  });
}

const textOf = (rows: Row[]) => rows.map((r) => r.map((w) => w.t).join(" ")).join("\n");

function whichBank(head: string, all: string) {
  const codes = [...head.matchAll(/\b([A-Z]{4})0[A-Z0-9]{6}\b/g)].map((m) => m[1]);
  const known = codes.find((c) => BANKS[c]);
  if (known) return BANKS[known].name;
  if (!codes.length) {
    for (const text of [head, all]) {
      const hits = Object.values(BANKS).filter((b) => b.words.test(text));
      if (hits.length === 1) return hits[0].name;
    }
  }
  throw new StatementError(`Only ${SUPPORTED} statements are supported for now. You can still add this account by hand.`);
}

/**
 * Reads a savings or current account statement.
 * It does not trust column positions. A line counts only if its amount is exactly the step between two running balances,
 * so a misread figure can never be imported quietly.
 */
export function parseStatement(words: Word[]): Statement {
  if (words.length < 20) throw new StatementError("This PDF is a scan or picture, so its text can’t be read. Download the original from your bank instead.");
  const rows = toRows(words);
  const all = textOf(rows);

  const strict = rows.map((r) => moneyIn(r)).filter((m) => m.length >= 2);
  const zone: Zone = strict.length ? { from: Math.min(...strict.map((m) => m[m.length - 2].x)), edges: strict.flatMap((m) => m.slice(-3).map((x) => x.r)) } : null;

  const openings: number[] = [];
  const dated: { n: number; date: string; after: number }[] = [];
  rows.forEach((row, n) => {
    const text = row.map((w) => w.t).join(" ");
    if (/opening bal|\bb\/f\b|brought forward/i.test(text)) for (const r of [row, rows[n + 1], rows[n + 2]]) openings.push(...moneyIn(r ?? [], zone).map((m) => m.value));
    const below = rows.slice(n + 1, n + 3);
    // A serial number or transaction ID may come before the date.
    const start = [0, 1, 2, 3].find((i) => row.slice(0, i).every((w) => /^([A-Z]{0,3}\d{1,16}|[-.])$/i.test(w.t)) && dateAt(row, i, below));
    if (start === undefined) return;
    const d = dateAt(row, start, below)!;
    let after = start + d.used;
    for (let next = dateAt(row, after, below); next; next = dateAt(row, after, below)) after += next.used;
    dated.push({ n, date: d.date, after });
  });

  type Anchor = { row: number; date: string; after: number; money: Money[]; sure: boolean };
  const anchors: Anchor[] = [];
  const taken = new Set(dated.map((d) => d.n));
  for (const d of dated) {
    let money = moneyIn(rows[d.n], zone).filter((m) => m.at >= d.after);
    // The amounts can sit slightly above or below the date when a cell is centred.
    for (const n of [d.n - 1, d.n + 1]) {
      if (money.length >= 2 || !rows[n] || taken.has(n) || Math.abs(rows[n][0].y - rows[d.n][0].y) > 9) continue;
      const near = moneyIn(rows[n], zone);
      if (near.length < 2) continue;
      taken.add(n);
      money = near.map((m) => ({ ...m, at: rows[d.n].length }));
    }
    if (money.length >= 2) anchors.push({ row: d.n, date: d.date, after: d.after, money, sure: true });
  }
  // Entries after the first on a day are sometimes printed without a date. They are kept only if the balance proves them.
  rows.forEach((row, n) => {
    const before = dated.filter((d) => d.n < n).at(-1);
    const money = moneyIn(row, zone);
    if (!taken.has(n) && before && money.length >= 2) anchors.push({ row: n, date: before.date, after: 0, money, sure: false });
  });
  anchors.sort((a, b) => a.row - b.row);

  const head = textOf(rows.slice(0, anchors[0]?.row ?? 60));
  if (/minimum amount due|total amount due|credit card statement|payment due date/i.test(head)) throw new StatementError("Credit card statements aren’t supported yet. Savings and current accounts are.");
  const bank = whichBank(head, all);
  if (!anchors.length) throw new StatementError("No transactions were found in this PDF. Check that it’s an account statement.", describe(rows, [], 0, "no lines"));

  const step = (a: Anchor, before: number) => {
    const change = a.money[a.money.length - 1].value - before;
    const hit = a.money.slice(0, -1).find((m) => m.value !== 0 && Math.abs(m.value) === Math.abs(change));
    return hit && change ? { change, r: hit.r } : null;
  };
  const balanceOf = (a: Anchor) => a.money[a.money.length - 1].value;
  const sure = anchors.filter((a) => a.sure);
  const score = (list: Anchor[]) => list.slice(1).filter((a, i) => step(a, balanceOf(list[i]))).length;
  // The dates say whether the newest entries come first. Only a single-day statement needs the balances to decide.
  const turns = sure.slice(1).reduce((n, x, i) => n + Math.sign(Date.parse(x.date) - Date.parse(sure[i].date)), 0);
  const backwards = turns ? turns < 0 : score([...sure].reverse()) > score(sure);
  const order = backwards ? [...anchors].reverse() : anchors;

  // Follow the balance from line to line. Within one day the printed order may differ from the order the bank applied.
  const proved: { a: Anchor; change: number; r: number }[] = [];
  let opener = order.find((a) => a.sure);
  if (!opener) throw new StatementError("No transactions were found in this PDF. Check that it’s an account statement.");
  const days: Anchor[][] = [];
  for (const a of order) {
    if (days.at(-1)?.[0].date === a.date) days.at(-1)!.push(a);
    else days.push([a]);
  }
  let tries = 0;
  const follow = (left: Anchor[], balance: number): typeof proved | null => {
    if (!left.some((a) => a.sure)) {
      const more = left.findIndex((a) => step(a, balance));
      if (more < 0) return [];
      const s = step(left[more], balance)!;
      return [{ a: left[more], ...s }, ...(follow(left.filter((_, i) => i !== more), balanceOf(left[more])) ?? [])];
    }
    if (++tries > 20_000) return null;
    for (let i = 0; i < left.length; i++) {
      const s = step(left[i], balance);
      const rest = s && follow(left.filter((_, k) => k !== i), balanceOf(left[i]));
      if (s && rest) return [{ a: left[i], ...s }, ...rest];
    }
    return null;
  };
  for (const [d, day] of days.entries()) {
    const at = proved.at(-1)?.a ?? (d ? opener : null);
    let found: typeof proved | null = null;
    if (at) found = follow(day, balanceOf(at));
    else {
      for (const a of day.filter((x) => x.sure)) {
        found = follow(day.filter((x) => x !== a), balanceOf(a));
        if (found) { opener = a; break; }
      }
    }
    if (!found) {
      const report = describe(rows, anchors, day[0].row, `lines ${sure.length}+${anchors.length - sure.length}, in order ${score(sure)}, reversed ${score([...sure].reverse())}, proved ${proved.length}, stuck on a day with ${day.length}`);
      throw new StatementError(`This statement doesn’t add up around ${day[0].date.split("-").reverse().join("/")}, so nothing was imported. Its layout may be new to Tally.`, report);
    }
    proved.push(...found);
  }

  // The first line has no balance before it, so its direction comes from the printed opening balance or the column it sits in.
  const first = opener;
  const size = Math.abs((first.money.slice(0, -1).find((m) => m.value !== 0) ?? first.money[0]).value);
  const place = first.money.slice(0, -1).find((m) => Math.abs(m.value) === size)!.r;
  const edge = (sign: number) => {
    const hits = proved.filter((p) => Math.sign(p.change) === sign).map((p) => p.r);
    return hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : null;
  };
  const [out, into] = [edge(-1), edge(1)];
  const ways = [-1, 1].filter((s) => openings.includes(balanceOf(first) - s * size));
  let sign = ways.length === 1 ? ways[0] : 0;
  if (!sign && out !== null && into !== null && Math.abs(out - into) > 15) sign = Math.abs(place - out) < Math.abs(place - into) ? -1 : 1;
  const dropped = sign ? 0 : 1;
  if (sign) proved.unshift({ a: first, change: sign * size, r: place });
  if (!proved.length) throw new StatementError("There’s only one transaction here, and Tally can’t tell which way it went. Add it by hand.");

  const kept = new Set(proved.map((p) => p.a));
  const notes = readNotes(rows, anchors.filter((a) => kept.has(a)));
  const lines = proved.map(({ a, change }) => {
    const note = cleanNote(notes.get(a.row) ?? "");
    return { date: a.date, amount: change, balance: balanceOf(a), note, category: guessCategory(notes.get(a.row) ?? "", change > 0) };
  });
  const dates = lines.map((l) => l.date).sort();
  const number = /(?:account|a\/c)[^\dX*\n]{0,30}([X*\d]{6,20})/i.exec(head)?.[1];
  return {
    bank, dropped, lines, last4: /\d{4}$/.exec(number ?? "")?.[0] ?? null,
    opening: lines[0].balance - lines[0].amount, closing: lines[lines.length - 1].balance, from: dates[0], to: dates[dates.length - 1],
  };
}

const LABELS = /^(s|sl|sr|no|date|value|transaction|tran|txn|posted|id|mode|particulars|narration|description|details|remarks|cheque|chq|ref|withdrawals?|deposits?|debit|credit|amount|balance|inr|dr|cr|total|page|opening|closing|b\/f|c\/f|brought|carried|forward)$/i;

/** Letters become x and digits 9, so a page can be shared without sharing what it says. Only table headings stay readable. */
export function hide(word: string): string {
  if (LABELS.test(word.replace(/[^a-z/]/gi, "")) && !/\d/.test(word)) return word.toLowerCase();
  if (/[a-z]/i.test(word) && !monthOf(word.replace(/[^a-z]/gi, "")) && !/(cr|dr)\.?$/i.test(word)) return "x";
  return word.replace(/[a-z]/gi, "x").replace(/\d/g, "9").replace(/[^x9.,/()\-:]/g, "?");
}

function describe(rows: Row[], anchors: { row: number; sure: boolean }[], stuck: number, summary: string): string {
  const first = anchors[0]?.row ?? 0;
  const kind = new Map(anchors.map((a) => [a.row, a.sure ? "L" : "l"]));
  const wanted = rows.map((_, n) => n).filter((n) => (anchors.length ? (n >= first - 5 && n <= first + 12) || Math.abs(n - stuck) <= 14 : n < 60));
  return [`Tally layout report 1 (${summary})`, ...wanted.map((n) => `${n === stuck ? ">" : " "}${kind.get(n) ?? "."} ${Math.round(rows[n][0].y)} ${rows[n].map((w) => `${hide(w.t)}@${Math.round(w.x)}-${Math.round(w.r)}`).join(" ")}`)].join("\n");
}

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** Gathers each entry's description, which often wraps over several rows. */
function readNotes(rows: Row[], anchors: { row: number; after: number; money: Money[] }[]): Map<number, string> {
  // The description is the wordiest block between the dates and the amounts; blocks are separated by wide gaps.
  const blocks = anchors.flatMap((a) => {
    const groups: Row[] = [];
    for (const w of rows[a.row].slice(a.after, a.money[0].at)) {
      const last = groups[groups.length - 1];
      if (last && w.x - last[last.length - 1].r < 9) last.push(w);
      else groups.push([w]);
    }
    const letters = (g: Row) => g.map((w) => w.t).join("").replace(/[^a-z]/gi, "").length;
    const best = groups.sort((p, q) => letters(q) - letters(p))[0];
    return best && letters(best) > 1 ? [best] : [];
  });
  if (!blocks.length) return new Map();
  const left = middle(blocks.map((b) => b[0].x));
  // The next column starts where words line up down the page with more than a word space before them.
  const after = anchors.flatMap((a) => rows[a.row].flatMap((w, i, r) => (i > 0 && w.x > left + 20 ? [{ x: w.x, gap: w.x - r[i - 1].r }] : [])));
  const columns = after.filter((w) => {
    const same = after.filter((o) => Math.abs(o.x - w.x) < 1.5);
    return same.length > anchors.length * 0.6 && middle(same.map((o) => o.gap)) > 7.5;
  });
  const right = Math.min(...columns.map((w) => w.x - 1), ...anchors.map((a) => a.money[0].x));
  const cell = (n: number) => (rows[n] ?? []).filter((w) => w.x >= left - 4 && w.x < right);

  const y = (n: number) => rows[n][0].y;
  const at = new Set(anchors.map((a) => a.row));
  const stray = (w: Word) => w.x < left - 4 && !/^\d{4}$/.test(w.t) && !monthOf(w.t);
  const isText = (n: number) => Boolean(rows[n]) && !at.has(n) && Math.abs((cell(n)[0]?.x ?? -99) - left) < 6 && !rows[n].some(stray) && !moneyIn(rows[n]).length;
  const steps = rows.flatMap((_, n) => (isText(n) && isText(n + 1) && y(n + 1) - y(n) < 40 ? [y(n + 1) - y(n)] : []));
  const step = steps.length ? middle(steps) : 11;

  // Some layouts centre the date against a tall description, so text also sits above its own line.
  const close = (n: number, a: number) => isText(n) && Math.abs(y(a) - y(n)) < step * 1.05;
  const first = anchors[0].row;
  const centred = close(first - 1, first) && anchors.some((a) => close(a.row + 1, a.row));

  const parts = new Map(anchors.map((a) => [a.row, [a.row]]));
  for (let i = centred ? -1 : 0; i < anchors.length; i++) {
    const here = anchors[i]?.row;
    const next = anchors[i + 1]?.row;
    for (let n = here === undefined ? Math.max(0, first - 4) : here + 1; n < (next ?? rows.length); n++) {
      if (!isText(n)) {
        if (centred) continue;
        break;
      }
      if (!centred && y(n) - y(n - 1) > step * 1.4) break;
      const owner = centred && next !== undefined && (here === undefined || y(next) - y(n) < y(n) - y(here)) ? next : here;
      if (Math.abs(y(owner) - y(n)) < step * 5) parts.get(owner)!.push(n);
    }
  }

  const full = Math.max(...[...parts.values()].flat().flatMap((n) => cell(n).slice(-1).map((w) => w.r)));
  return new Map([...parts].map(([row, list]) => {
    let text = "";
    let cut = false;
    for (const n of list.sort((p, q) => p - q)) {
      const words = cell(n);
      if (!words.length) continue;
      // A row that reaches the column's edge was cut mid-word; a shorter one ended at a space.
      text += (text && !cut ? " " : "") + words.map((w) => w.t).join(" ");
      cut = full - words[words.length - 1].r < 6;
    }
    return [row, text];
  }));
}

const NOISE = /^(upi|inb imps|dr|cr|p2[am]|payment|pay|paid|sent|using|via|to|by|from|transfer|tfr|wdl|dep|no remarks|na|null|collect|request|imps|neft|rtgs|ach|d|c|mmt|inb|bil|onl|hdfc|icici|sbi|axis|kotak|yes|yesb|utib|sbin|icic|paytm|ybl|okaxis|oksbi|okicici|okhdfcbank|.* bank( ltd| limited)?)$/i;
const tidy = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|[\s.&(])([a-z])/g, (_, a, b) => a + b.toUpperCase()).slice(0, 60);

/** "UPI-ZOMATO LTD-ZOMATO@HDFCBANK-HDFC0000001-4330…" → "Zomato Ltd" */
export function cleanNote(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  if (/\b(atm|atw|nwd|eaw|cash (wdl|withdrawal))\b/i.test(s)) return "ATM withdrawal";
  if (/\bint(erest)?\b.*\b(pd|paid|cr|credit)\b|credit interest/i.test(s)) return "Interest";
  if (/\b(upi|imps|neft|rtgs|ach|mmt|bil)\b/i.test(s)) {
    const parts = s.split(/[/|*]|-(?=\S)|(?<=\S)-/).map((p) => p.trim()).filter(Boolean);
    const name = parts.map((p) => p.replace(/^(by|to) transfer\s*/i, "").replace(/^(neft|imps|ach|upi)\s*(cr|dr|d|c)?$/i, "")).find((p) => /[a-z]{2}/i.test(p) && !/@/.test(p) && !/\d{5}/.test(p) && !/^[A-Z]{4}0\w+$/i.test(p) && !NOISE.test(p));
    if (name) return tidy(name);
    const handle = parts.find((p) => p.includes("@"))?.split("@")[0].replace(/[\d._]+/g, " ").trim();
    if (handle && handle.length > 2) return tidy(handle);
  }
  const rest = s.replace(/^(pos|ecom|pur|purchase|by transfer|to transfer|debit card)\b[\s/-]*/i, "").replace(/\b[\dX*]{6,}\b/gi, " ").replace(/[-/]{2,}/g, " ");
  return tidy(rest.replace(/^[\s\W]+|[\s\-/]+$/g, "")) || "From statement";
}

const RULES: [string, RegExp][] = [
  ["Groceries", /blinkit|grofers|zepto|big ?basket|d-?mart|instamart|jiomart|grocer|supermarket|kirana|vegetable|milk|dairy/i],
  ["Food", /zomato|swiggy|restaurant|cafe|coffee|starbucks|domino|pizza|mcdonald|kfc|burger|bakery|biryani|dhaba|food|chai|tea stall|eatery|sweets/i],
  ["Travel", /\buber|\bola\b|olacabs|rapido|irctc|metro|railway|redbus|makemytrip|goibibo|indigo|air ?india|petrol|fuel|hpcl|bpcl|indian ?oil|fastag|parking|toll/i],
  ["Bills", /airtel|\bjio\b|vodafone|\bvi\b|bsnl|electric|bescom|msedcl|tata power|broadband|recharge|water bill|\bgas\b|insurance|\blic\b|\bemi\b|dth|postpaid/i],
  ["Health", /pharm|apollo|medplus|1mg|netmeds|hospital|clinic|\bdr\.? |medical|diagnostic|\blab\b/i],
  ["Fun", /netflix|spotify|hotstar|prime video|bookmyshow|\bpvr\b|inox|youtube|steam|playstation/i],
  ["Shopping", /amazon|flipkart|myntra|ajio|meesho|nykaa|decathlon|croma|reliance digital|zudio|lifestyle|\bmall\b/i],
  ["Rent", /\brent\b|landlord|nobroker/i],
];
export function guessCategory(raw: string, received: boolean): string {
  if (received) {
    if (/salary|\bsal\b|payroll/i.test(raw)) return "Salary";
    if (/refund|revers|cashback/i.test(raw)) return "Refund";
    if (/\bint(erest)?\b.*\b(pd|paid|cr|credit)\b|credit interest|int\.?pd/i.test(raw)) return "Interest";
    return /upi|imps|neft/i.test(raw) ? "From someone" : "Other";
  }
  return RULES.find(([, r]) => r.test(raw))?.[0] ?? "Other";
}

/** The balance is part of the key, so two identical payments on one day stay separate, and re-uploading never repeats them. */
export const lineKey = (l: Pick<Line, "date" | "amount" | "balance">) => `${l.date}|${l.amount}|${l.balance}`;

/** Pairs statement lines with entries already added by hand: same amount and direction, up to two days apart, nearest first. */
export function matchLines(lines: Pick<Line, "date" | "amount">[], mine: { id: string; date: string; amount: number }[]): Map<number, string> {
  const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  const pairs = lines.flatMap((l, i) => mine.filter((m) => m.amount === l.amount && days(m.date, l.date) <= 2).map((m) => ({ i, id: m.id, gap: days(m.date, l.date) }))).sort((a, b) => a.gap - b.gap);
  const out = new Map<number, string>();
  const used = new Set<string>();
  for (const p of pairs) {
    if (out.has(p.i) || used.has(p.id)) continue;
    out.set(p.i, p.id);
    used.add(p.id);
  }
  return out;
}

/** Where money that no statement explains is recorded: the first day after the statement, but never in the future. */
export const gapDate = (to: string, now: string) => (shiftDay(to, 1) < now ? shiftDay(to, 1) : now);
