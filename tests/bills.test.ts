import assert from "node:assert/strict";
import { test } from "node:test";
import { findBills, monthly, nextDue, occurrence, paymentsOf, shortfalls, stillToCome } from "../src/lib/bills.ts";
import { budgetStatus } from "../src/lib/calc.ts";
import type { Bill, Tx } from "../src/lib/types.ts";

const NOW = "2026-12-10";
let n = 0;
const pay = (date: string, amount: number, note: string | null, p: Partial<Tx> = {}): Tx => ({ id: `t${++n}`, kind: "spent", amount, accountId: "a", toAccountId: null, category: "Fun", note, date, createdAt: `${date}T00:00:00.000Z`, ...p });
const bill = (p: Partial<Bill> = {}): Bill => ({ id: "b", name: "Netflix", amount: 64900, every: "month", due: "2026-11-15", category: "Fun", accountId: "a", match: "netflix", settled: null, settledOn: null, ...p });
const found = (txs: Tx[], bills: Bill[] = [], no: string[] = []) => findBills(txs, bills, no, NOW).map((f) => [f.name, f.every]);

test("month ends are handled and the original day comes back", () => {
  assert.deepEqual([0, 1, 2].map((i) => occurrence("2027-01-31", "month", i)), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.equal(occurrence("2026-12-31", "week", 1), "2027-01-07");
  assert.equal(occurrence("2028-02-29", "year", 1), "2029-02-28");
});

test("steady payments are found, everyday ones are not", () => {
  const netflix = [pay("2026-10-15", 64900, "Netflix"), pay("2026-11-15", 64900, "Netflix")];
  assert.deepEqual(found(netflix), [["Netflix", "month"]]);
  assert.deepEqual(found(netflix, [], ["note:netflix"]), []);
  assert.deepEqual(found(netflix, [bill()]), []);
  assert.deepEqual(found(["2026-11-02", "2026-11-09", "2026-11-11", "2026-12-04"].map((d) => pay(d, 24000, "Zomato"))), []);
  assert.deepEqual(found([pay("2026-10-15", 10000, "Ravi"), pay("2026-11-15", 90000, "Ravi")]), []);
  assert.deepEqual(found([pay("2026-06-15", 64900, "Old gym"), pay("2026-07-15", 64900, "Old gym")]), []);
  assert.deepEqual(found(["2026-09-08", "2026-10-08", "2026-11-08"].map((d, i) => pay(d, 100000 + i * 30000, "Electricity"))), [["Electricity", "month"]]);
  assert.deepEqual(found([pay("2026-11-02", 1200000, null, { category: "Rent" }), pay("2026-12-02", 1200000, null, { category: "Rent" })]), [["Rent", "month"]]);
});

test("paying moves a bill to its next date, early or late", () => {
  assert.equal(nextDue(bill(), [], NOW).date, "2026-11-15");
  assert.equal(nextDue(bill(), [], NOW).days, -25);
  assert.equal(nextDue(bill(), [pay("2026-11-15", 64900, "Netflix Com")], NOW).date, "2026-12-15");
  assert.equal(nextDue(bill(), [pay("2026-11-19", 64900, "Netflix")], NOW).date, "2026-12-15");
  assert.equal(nextDue(bill(), [pay("2026-12-09", 64900, "Netflix")], NOW).date, "2027-01-15");
  assert.equal(nextDue(bill({ settled: "2026-11-15", settledOn: NOW }), [], NOW).date, "2026-12-15");
});

test("a very late payment ticked off by hand does not skip the next month", () => {
  const late = bill({ settled: "2026-11-15", settledOn: NOW });
  assert.equal(nextDue(late, [pay(NOW, 64900, "Netflix")], NOW).date, "2026-12-15");
  assert.equal(nextDue(late, [pay(NOW, 64900, "Netflix"), pay("2026-12-15", 64900, "Netflix")], "2026-12-16").date, "2027-01-15");
});

test("the latest payment sets the amount, and a rise is noticed", () => {
  const d = nextDue(bill(), [pay("2026-10-15", 64900, "Netflix"), pay("2026-11-15", 69900, "Netflix")], NOW);
  assert.deepEqual([d.amount, d.was], [69900, 64900]);
});

test("short names only match exactly", () => {
  assert.equal(paymentsOf(bill({ name: "Vi", match: "vi" }), [pay(NOW, 100, "Vijay Stores"), pay(NOW, 100, "Vi")]).length, 1);
});

test("bills ahead are set aside from what is free to spend", () => {
  const dues = [nextDue(bill({ due: "2026-12-15" }), [], NOW), nextDue(bill({ id: "c", name: "Milk", match: "milk", every: "week", amount: 10000, due: "2026-12-12" }), [], NOW), nextDue(bill({ id: "d", name: "Next", match: "next", due: "2027-01-02" }), [], NOW)];
  assert.equal(stillToCome(dues, NOW), 64900 + 3 * 10000);
  const s = budgetStatus([], 314900, NOW, [], 94900);
  assert.deepEqual([s.left, s.free, s.perDay], [314900, 220000, 10000]);
  assert.equal(monthly(120000, "year"), 10000);
});

test("an account that cannot cover a coming bill is flagged, earlier bills first", () => {
  const dues = [nextDue(bill({ due: "2026-12-15" }), [], NOW), nextDue(bill({ id: "r", name: "Rent", match: "rent", amount: 1200000, due: "2026-12-12" }), [], NOW), nextDue(bill({ id: "z", name: "Later", match: "later", amount: 9900000, due: "2026-12-30" }), [], NOW)];
  const out = shortfalls(dues, new Map([["a", 1230000]]), new Map());
  assert.deepEqual(out.map((s) => [s.due.bill.name, s.short]), [["Netflix", 34900]]);
  assert.equal(shortfalls(dues, new Map([["a", 1230000]]), new Map([["a", 100000]]))[0].short, 70000);
});
