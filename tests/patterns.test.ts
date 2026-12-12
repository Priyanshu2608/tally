import assert from "node:assert/strict";
import { test } from "node:test";
import { pace, patterns, weekdaySpend } from "../src/lib/patterns.ts";
import type { Tx } from "../src/lib/types.ts";

let n = 0;
const tx = (p: Partial<Tx>): Tx => ({ id: `t${n++}`, kind: "spent", amount: 10_000, accountId: "a", toAccountId: null, category: "Food", note: null, date: "2026-12-10", createdAt: "", ...p });
const FIXED = ["Rent"];
const ids = (list: { id: string }[]) => list.map((p) => p.id);

test("a new profile with little data gets no patterns", () => {
  assert.deepEqual(patterns([tx({})], "2026-12", "2026-12-10", FIXED), []);
});

test("compares with the same point last month, and projects the month end without counting rent twice", () => {
  const txs = [
    tx({ date: "2026-11-05", amount: 200_000 }),
    tx({ date: "2026-11-25", amount: 900_000 }),
    tx({ date: "2026-12-01", category: "Rent", amount: 1_500_000 }),
    tx({ date: "2026-12-04", amount: 300_000 }),
    tx({ date: "2026-12-09", amount: 200_000 }),
  ];
  const p = patterns(txs, "2026-12", "2026-12-10", FIXED);
  const vs = p.find((x) => x.id === "pace")!;
  assert.equal(vs.title, "₹18,000 more than this time in November");
  assert.match(vs.text, /against ₹2,000 by this point in November/);
  // ₹5,000 over 10 days is ₹500 a day: 31 days makes ₹15,500, plus ₹15,000 rent.
  assert.equal(p.find((x) => x.id === "projection")!.title, "About ₹30,500 by the end of the month");
});

test("finds small spends, the most frequent place, the largest spend and what was kept", () => {
  const txs = [
    ...Array.from({ length: 6 }, (_, i) => tx({ date: `2026-12-0${i + 1}`, amount: 4_000, note: i % 2 ? "Chai Point" : "chai point" })),
    tx({ date: "2026-12-07", amount: 450_000, category: "Shopping", note: "Myntra" }),
    tx({ date: "2026-12-01", kind: "received", amount: 5_000_000, category: "Salary" }),
  ];
  const p = patterns(txs, "2026-12", "2026-12-10", FIXED);
  assert.match(p.find((x) => x.id === "small")!.text, /^6 spends under ₹200 came to ₹240\.$/);
  assert.equal(p.find((x) => x.id === "place")!.title, "chai point, 6 times");
  assert.equal(p.find((x) => x.id === "largest")!.title, "Largest spend: ₹4,500");
  assert.equal(p.find((x) => x.id === "kept")!.title, "91% of your money in is left over");
  assert.equal(p.find((x) => x.id === "none")!.title, "3 no-spend days");
});

test("spots the costliest weekday over the last twelve weeks, ignoring rent", () => {
  const txs: Tx[] = [];
  // Every Saturday from October: ₹1,000. Other days: ₹100. Rent on a Tuesday would otherwise win.
  for (let d = new Date("2026-10-01T00:00:00Z"); d <= new Date("2026-12-10T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    txs.push(tx({ date, amount: d.getUTCDay() === 6 ? 100_000 : 10_000 }));
  }
  txs.push(tx({ date: "2026-12-01", category: "Rent", amount: 2_000_000 }));
  const w = weekdaySpend(txs, "2026-12-10", FIXED);
  assert.equal(w.avg[5], 100_000);
  assert.equal(w.avg[1], 10_000);
  const p = patterns(txs, "2026-12", "2026-12-10", FIXED);
  // Saturday wins, but that is a weekend story, so it is told once.
  assert.ok(!ids(p).includes("weekday"));
  assert.match(p.find((x) => x.id === "weekend")!.text, /Saturday is the costliest day/);
});

test("a busy weekday is called out by name, and rent never counts as a habit", () => {
  const txs: Tx[] = [];
  for (let d = new Date("2026-10-01T00:00:00Z"); d <= new Date("2026-12-10T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    txs.push(tx({ date, amount: d.getUTCDay() === 3 ? 100_000 : 10_000, category: "Food" }));
  }
  txs.push(tx({ date: "2026-12-01", category: "Rent", amount: 2_000_000 }), tx({ date: "2026-12-02", category: "Fun", amount: 50_000 }));
  const p = patterns(txs, "2026-12", "2026-12-10", FIXED);
  assert.equal(p.find((x) => x.id === "weekday")!.title, "Wednesdays cost the most");
  assert.equal(p.find((x) => x.id === "share")!.title, "Food is your biggest daily spend");
});

test("a category with nothing yet says so plainly", () => {
  const txs = [tx({ date: "2026-11-03", category: "Shopping", amount: 300_000 }), ...Array.from({ length: 4 }, (_, i) => tx({ date: `2026-12-0${i + 2}` }))];
  const p = patterns(txs, "2026-12", "2026-12-10", FIXED);
  assert.equal(p.find((x) => x.id === "cat-down")!.title, "No Shopping so far this month");
  assert.equal(p.find((x) => x.id === "cat-down")!.text, "Against ₹3,000 by this point in November.");
});

test("the pace chart covers the month so far and all of the month before", () => {
  const p = pace([tx({ date: "2026-11-30", amount: 500 }), tx({ date: "2026-12-02", amount: 700 })], "2026-12", "2026-12-10");
  assert.equal(p.current.length, 10);
  assert.equal(p.before.length, 30);
  assert.equal(p.current[9], 700);
  assert.equal(p.before[29], 500);
});
