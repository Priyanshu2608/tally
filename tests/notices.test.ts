import assert from "node:assert/strict";
import { test } from "node:test";
import { bundle, evening, isPushService, morning } from "../src/lib/notices.ts";
import type { Account, Bill, Tx } from "../src/lib/types.ts";

const acc = (p: Partial<Account> = {}): Account => ({ id: "a", name: "HDFC", type: "bank", last4: null, opening: 1_000_000, min: null, ...p });
const bill = (p: Partial<Bill> = {}): Bill => ({ id: "b", name: "Rent", amount: 1_200_000, every: "month", due: "2026-12-11", category: "Rent", accountId: null, match: "rent", settled: null, settledOn: null, ...p });
const tx = (p: Partial<Tx> = {}): Tx => ({ id: "t", kind: "spent", amount: 10_000, accountId: "a", toAccountId: null, category: "Food", note: null, date: "2026-12-10", createdAt: "", ...p });
const book = (p = {}) => ({ accounts: [acc()], txs: [] as Tx[], budget: null as number | null, categories: [], bills: [] as Bill[], ...p });
const NOW = "2026-12-10";

test("quiet days stay quiet", () => assert.deepEqual(morning(book(), NOW, true), []));

test("bills are announced three days ahead, the day before, on the day and once when late", () => {
  const say = (due: string) => morning(book({ bills: [bill({ due })] }), NOW, false).map((n) => n.text);
  assert.deepEqual(say("2026-12-11"), ["Rent is due tomorrow."]);
  assert.deepEqual(say("2026-12-10"), ["Rent is due today."]);
  assert.match(say("2026-12-07")[0], /overdue/);
  assert.deepEqual(say("2026-12-13"), ["Rent is due in 3 days, on Sunday, 13 December."]);
  assert.deepEqual(say("2026-12-14"), []);
  // The early reminder is sent once, even if the morning run is missed and it arrives a day later.
  const ahead = (now: string) => morning(book({ bills: [bill({ due: "2026-12-13" })] }), now, false)[0].key;
  assert.equal(ahead("2026-12-10"), ahead("2026-12-11"));
  const key = (now: string) => morning(book({ bills: [bill({ due: "2026-12-07" })] }), now, false)[0].key;
  assert.equal(key("2026-12-10"), key("2026-12-12"));
});

test("no amounts reach the lock screen unless asked for", () => {
  const b = book({ accounts: [acc({ min: 2_000_000 })], budget: 5_000, txs: [tx()], bills: [bill({ accountId: "a" })] });
  const hidden = morning(b, NOW, false);
  assert.ok(hidden.length >= 4);
  for (const n of hidden) assert.doesNotMatch(n.text, /₹/);
  assert.ok(morning(b, NOW, true).filter((n) => n.text.includes("₹")).length >= 4);
});

test("statements are asked for early in the month, the evening nudge only on empty days", () => {
  assert.match(morning(book(), "2026-12-03", false)[0].text, /^November is over/);
  assert.equal(evening(book(), NOW).length, 1);
  assert.equal(evening(book({ txs: [tx()] }), NOW).length, 0);
  assert.equal(evening(book({ accounts: [] }), NOW).length, 0);
  assert.equal(evening(book({ quiet: [NOW] }), NOW).length, 0);
});

test("several notices arrive as one", () => {
  const n = (text: string) => ({ key: text, text, open: "bills" as const });
  assert.deepEqual(bundle([n("One.")]), { title: "Tally", body: "One.", open: "bills" });
  assert.deepEqual(bundle([n("One."), n("Two.")]), { title: "2 things to check", body: "One.\nTwo.", open: "bills" });
});

test("only real push services are contacted", () => {
  for (const ok of ["https://web.push.apple.com/abc", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x"]) assert.equal(isPushService(ok), true, ok);
  for (const bad of ["http://web.push.apple.com/a", "https://169.254.169.254/", "https://evil.com/push.apple.com", "https://push.apple.com.evil.com/", "https://web.push.apple.com:8443/", "https://xpush.apple.com/", "nope"]) assert.equal(isPushService(bad), false, bad);
});
