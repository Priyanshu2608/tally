import assert from "node:assert/strict";
import { test } from "node:test";
import { accountRisk, balances, budgetStatus, byCategory, dailySpend, dayName, daysIn, findTransfers, inr, pressKey, quietDays, runningSpend, shiftMonth, streak, stripScale, toCsv, usuals, toPaise, today, totals } from "../src/lib/calc.ts";
import type { Account, Tx } from "../src/lib/types.ts";

const FIXED = ["Rent", "Bills"];
const acc = (id: string, opening: number): Account => ({ id, name: id, type: "bank", last4: null, opening, min: null });
const tx = (p: Partial<Tx>): Tx => ({ id: "x", kind: "spent", amount: 100, accountId: "a", toAccountId: null, category: "Food", note: null, date: "2026-12-10", createdAt: "2026-12-10T00:00:00.000Z", ...p });

test("formats rupees the Indian way", () => {
  assert.equal(inr(12345600), "₹1,23,456");
  assert.equal(inr(-24050), "−₹240.50");
  assert.equal(inr(0), "₹0");
});

test("reads typed amounts without float errors", () => {
  assert.equal(toPaise("1,240.5"), 124050);
  assert.equal(toPaise("19.99"), 1999);
  assert.equal(toPaise(".5"), 50);
  for (const bad of ["", ".", "12.345", "-5", "1e3", "abc"]) assert.equal(toPaise(bad), null, bad);
});

test("keypad cannot build an invalid amount", () => {
  const type = (keys: string[]) => keys.reduce(pressKey, "");
  assert.equal(type(["0", "0", "5"]), "5");
  assert.equal(type([".", "5", "0", "9"]), "0.50");
  assert.equal(type(["1", ".", ".", "2"]), "1.2");
  assert.equal(type(["1", "2", "del"]), "1");
  assert.equal(type(Array(12).fill("9")).length, 9);
});

test("dates follow India, not the server", () => {
  assert.equal(today(new Date("2026-12-31T19:00:00Z")), "2027-01-01");
  assert.equal(daysIn("2028-02"), 29);
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
});

test("transfers move money without counting as spending", () => {
  const txs = [tx({ amount: 500 }), tx({ kind: "received", amount: 2000 }), tx({ kind: "transfer", amount: 300, toAccountId: "b", category: null })];
  const b = balances([acc("a", 1000), acc("b", -300)], txs);
  assert.equal(b.get("a"), 2200);
  assert.equal(b.get("b"), 0);
  assert.deepEqual(totals(txs), { spent: 500, received: 2000 });
});

test("daily and category totals stay inside their month", () => {
  const txs = [tx({ amount: 100 }), tx({ amount: 250 }), tx({ amount: 70, date: "2026-11-10" }), tx({ amount: 9, date: "2026-10-10" })];
  assert.equal(dailySpend(txs, "2026-12")[9], 350);
  assert.deepEqual(byCategory(txs, "2026-12"), [{ category: "Food", now: 350, before: 70 }]);
});

test("one huge day does not flatten the strip", () => {
  assert.equal(stripScale([100, 100, 100, 9000]), 400);
  assert.equal(stripScale([0, 0]), 1);
});

test("export escapes commas, quotes and formulas", () => {
  const csv = toCsv([acc("a", 0)], [tx({ note: 'Tea, "large"' }), tx({ note: "=1+1" })]);
  assert.ok(csv.includes('"Tea, ""large"""'));
  assert.ok(csv.includes("'=1+1"));
});

test("a month in progress is compared with the same days last month", () => {
  const txs = [tx({ amount: 100 }), tx({ amount: 70, date: "2026-11-10" }), tx({ amount: 900, date: "2026-11-11" })];
  assert.equal(byCategory(txs, "2026-12", 10)[0].before, 70);
});

test("budget warns before the money runs out, and rent does not set the pace", () => {
  const rent = tx({ amount: 1_000_000, category: "Rent", date: "2026-12-02" });
  const calm = budgetStatus([rent, tx({ amount: 100_000 })], 2_000_000, "2026-12-10", FIXED);
  assert.equal(calm.left, 900_000);
  assert.equal(calm.daysLeft, 22);
  assert.equal(calm.runsOut, null);
  // ₹500 a day with ₹5,000 left on the 10th lasts exactly 10 more days.
  assert.equal(budgetStatus([rent, tx({ amount: 500_000 })], 2_000_000, "2026-12-10", FIXED).runsOut, "2026-12-20");
  assert.equal(budgetStatus([tx({ amount: 300 })], 200, "2026-12-10", FIXED).left, -100);
  assert.equal(budgetStatus([tx({ amount: 300 })], 200, "2026-12-10", FIXED).perDay, 0);
  assert.equal(budgetStatus([tx({ amount: 900, date: "2026-12-03" })], 1000, "2026-12-03", FIXED).runsOut, null);
});

test("days are named relative to today, across a month end", () => {
  assert.equal(dayName("2026-12-01", "2026-12-01"), "Today");
  assert.equal(dayName("2026-11-30", "2026-12-01"), "Yesterday");
});

test("an account warns below its limit, and before it gets there", () => {
  const a = { ...acc("a", 0), min: 200_000 };
  const spend = ["2026-12-05", "2026-12-07", "2026-12-09"].map((date) => tx({ date, amount: 140_000 })); // ₹300 a day over 14 days
  assert.deepEqual(accountRisk(a, 150_000, [], "2026-12-10", FIXED), { below: 50_000 });
  assert.deepEqual(accountRisk(a, 350_000, spend, "2026-12-10", FIXED), { on: "2026-12-16" });
  assert.equal(accountRisk(a, 900_000, spend, "2026-12-10", FIXED), null);
  assert.equal(accountRisk(a, 350_000, spend.map((t) => ({ ...t, category: "Rent" })), "2026-12-10", FIXED), null);
  assert.equal(accountRisk({ ...a, min: null }, 1, spend, "2026-12-10", FIXED), null);
});

test("transfers between your own accounts are suggested, one to one and nearest first", () => {
  const out = (id: string, date: string, p: Partial<Tx> = {}) => tx({ id, date, amount: 500, accountId: "a", ...p });
  const into = (id: string, date: string, p: Partial<Tx> = {}) => tx({ id, date, amount: 500, accountId: "b", kind: "received", category: "From someone", ...p });
  const ids = (txs: Tx[], no: string[] = []) => findTransfers(txs, no).map((p) => `${p.out.id}>${p.in.id}`);
  assert.deepEqual(ids([out("1", "2026-12-01"), out("2", "2026-12-03"), into("3", "2026-12-03"), into("4", "2026-12-02")]), ["2>3", "1>4"]);
  assert.deepEqual(ids([out("1", "2026-12-01"), into("3", "2026-12-05")]), []);
  assert.deepEqual(ids([out("1", "2026-12-01"), into("3", "2026-12-01", { accountId: "a" })]), []);
  assert.deepEqual(ids([out("1", "2026-12-01"), into("3", "2026-12-01", { category: "Salary" })]), []);
  assert.deepEqual(ids([out("1", "2026-12-01", { note: "Not on statement" }), into("3", "2026-12-01")]), []);
  assert.deepEqual(ids([out("1", "2026-12-01"), into("3", "2026-12-01")], ["1:3"]), []);
});

test("running totals and no-spend days", () => {
  const txs = [tx({ amount: 100, date: "2026-12-02" }), tx({ amount: 50, date: "2026-12-04" }), tx({ kind: "received", amount: 900, date: "2026-12-03" })];
  assert.deepEqual(runningSpend(txs, "2026-12", 5), [0, 100, 100, 150, 150]);
  assert.deepEqual(quietDays(txs, "2026-12-05"), { quiet: 2, of: 4 });
  assert.deepEqual(quietDays([...txs, tx({ date: "2026-11-01" })], "2026-12-05"), { quiet: 3, of: 5 });
});

test("counts a streak by the days things were added, not the days they happened", () => {
  // 18:30 UTC is midnight in India, so something added at 19:00 UTC on the 9th counts for the 10th.
  const added = (day: string, at = "06:00") => tx({ id: day + at, date: "2026-11-01", createdAt: `2026-12-${day}T${at}:00.000Z` });
  assert.deepEqual(streak([added("08"), added("09")], [], "2026-12-10"), { days: 2, today: false });
  assert.deepEqual(streak([added("08"), added("09"), added("09", "19:00")], ["2026-12-07"], "2026-12-10"), { days: 4, today: true });
  assert.deepEqual(streak([added("08")], ["2026-12-10"], "2026-12-10"), { days: 1, today: true });
  assert.deepEqual(streak([added("07")], [], "2026-12-10"), { days: 0, today: false });
});

test("offers back what is spent again and again, leaving out fixed costs", () => {
  const list = [
    tx({ id: "1", amount: 2000, note: "Chai" }), tx({ id: "2", amount: 2000, note: "Chai" }), tx({ id: "3", amount: 2000, note: "Chai" }),
    tx({ id: "4", amount: 6000, category: "Travel" }), tx({ id: "5", amount: 6000, category: "Travel" }),
    tx({ id: "6", amount: 1500000, category: "Rent" }), tx({ id: "7", amount: 1500000, category: "Rent" }),
    tx({ id: "8", amount: 9900 }),
    tx({ id: "9", amount: 2000, note: "Chai", date: "2026-09-01" }),
  ];
  const u = usuals(list, "2026-12-10", FIXED);
  assert.deepEqual(u.map((x) => [x.category, x.amount, x.note, x.times]), [["Food", 2000, "Chai", 3], ["Travel", 6000, null, 2]]);
});
