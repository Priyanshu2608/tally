import assert from "node:assert/strict";
import { person, wait } from "./lib.mjs";
import { opened } from "./lib.mjs";

export default async function money({ app, browser, step, statements }) {
  const a = await person(browser, { now: app.now });
  const { p, tap, has, field, add } = a;
  const inr = (v) => `₹${(v / 100).toLocaleString("en-IN", v % 100 ? { minimumFractionDigits: 2 } : {})}`;
  await a.signUp();

  await tap("Upload a statement");
  for (const [f, why] of [["other", "Only HDFC, ICICI and SBI"], ["card", "Credit card statements"], ["broken", "doesn’t add up"]]) {
    await a.upload(f);
    await has(why);
  }
  await a.upload("locked");
  await p.type("input[type=password]", "nope");
  await tap("Open statement", 1200);
  await has("didn’t work");
  await p.$eval("input[type=password]", (e) => e.select());
  await p.type("input[type=password]", "ASHA0101");
  await tap("Open statement", 1800);
  await has(`All ${statements.count} lines add up`);
  const real = statements.close - 100_000;
  await field("Balance now", String(real / 100));
  await has("₹1,000 difference");
  await tap(`Add ${statements.count} tallies`, 1800);
  await tap("Close");
  await has(inr(real));
  await a.account("SBI", 5000);
  await a.finish();
  step("statement import in onboarding, with a password");

  const again = async () => {
    await a.card("HDFC");
    await tap("Upload statement");
    await a.upload("hdfc");
    await tap(`Add ${statements.count} tallies`, 1800);
    await has("Nothing new to add");
    await tap("Close");
    await has(inr(real));
  };
  await again();
  const posted = a.sent.join("\n");
  for (const secret of ["ASHA0101", "%PDF", "50100123456789", "ASHA RAO"]) assert.ok(!posted.includes(secret), `${secret} left the device`);
  step("uploading again adds nothing, and the file stays on the device");

  // Undoing the removal of the stand-in entry must not leave it behind for good.
  await tap("Ledger");
  await p.type(".search", "not on");
  // Matching days fold open first.
  await wait(600);
  await tap("Not on statement");
  await tap("Delete tally", 900);
  await tap("Undo", 1200);
  assert.equal((await opened(app.db, "transactions", "gap")).filter((t) => t.note === "Not on statement").length, 1);
  step("the stand-in entry survives delete and undo");

  await tap("Today");
  const before = await a.spent();
  await add(2000, "From someone", { received: true, from: "SBI", date: "2026-11-10" });
  await tap("Is this a transfer?");
  await has("ATM withdrawal");
  await tap("I moved it", 1200);
  await has("All sorted");
  await tap("Close");
  await add(700, "Fun", { from: "SBI" });
  await add(700, "From someone", { received: true, from: "HDFC" });
  await tap("Is this a transfer?");
  await tap("Not a transfer", 1200);
  await tap("Close");
  await a.reload();
  await has("Is this a transfer?", false);
  assert.notEqual(await a.spent(), before);
  step("transfers between own accounts are joined, or left alone, as told");

  await tap("Accounts");
  const sbi = await p.evaluate(() => [...document.querySelectorAll(".screen:not([hidden]) .note")].find((x) => x.innerText.includes("SBI")).querySelector(".note-top > span").innerText);
  await a.card("HDFC");
  await tap("Edit");
  await tap("Delete account");
  await has("Your other accounts keep their balances");
  await tap("Yes, delete HDFC", 1500);
  await has("HDFC", false);
  await has(sbi);
  await a.reload();
  await tap("Accounts");
  await has(sbi);
  step("deleting an account with entries leaves the others' balances alone");

  await tap("Settings");
  await tap("Categories");
  await tap("Food");
  await field("Name", "Eating out");
  await field("Monthly budget", "100");
  await tap("Save", 1000);
  await tap("Add category");
  await field("Name", "groceries");
  await tap("Save", 900);
  await has("already have a category");
  for (const n of ["Pets", "Gym"]) {
    await field("Name", n);
    await tap("Save", 1000);
    if (n === "Pets") await tap("Add category");
  }
  await tap("Back");
  await tap("Back");
  await add(150, "Eating out");
  assert.match(await a.toast(), /Eating out is now ₹50 over its budget/);
  await tap("Settings");
  await tap("Categories");
  await tap("Eating out");
  await tap("Delete category");
  await tap("Yes, delete Eating out", 1200);
  await tap("Back");
  await tap("Back");
  assert.equal((await app.db.query("select count(*)::int n from transactions where category = 'Eating out'")).rows[0].n, 0);
  step("categories: rename, budget, duplicate names, delete");

  await a.card("SBI");
  await tap("Edit");
  await field("Don’t go below", "4000");
  await tap("Save", 900);
  await tap("New tally");
  for (const k of "99999") await tap(k, 40);
  await has("under your ₹4,000 limit");
  await tap("Close");
  await wait(300);
  step("the balance limit warns before saving");

  // Nothing readable about money reaches the database: amounts, names, notes, balances and statement figures are all sealed.
  const plain = (await app.db.query(`select
    (select count(*) from accounts where name is not null or opening is not null or last4 is not null or min_balance is not null) +
    (select count(*) from transactions where amount is not null or note is not null or sealed not like 'v1.%') +
    (select count(*) from bills where name is not null or amount is not null) +
    (select count(*) from categories where budget is not null) +
    (select count(*) from users where budget is not null) +
    (select count(*) from statement_lines where key like '%|%') as n`)).rows[0].n;
  assert.equal(Number(plain), 0);
  const dump = JSON.stringify((await app.db.query("select * from transactions")).rows) + JSON.stringify((await app.db.query("select * from accounts")).rows);
  const names = (await opened(app.db, "accounts")).map((x) => x.name);
  assert.ok(names.length && names.every((n) => typeof n === "string" && n.length), "but the app can still read it");
  for (const n of [...names, "Not on statement"]) assert.ok(!dump.includes(n), `"${n}" is stored readable`);
  step("money details are stored encrypted");
  return [a];
}
