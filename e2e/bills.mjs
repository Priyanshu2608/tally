import assert from "node:assert/strict";
import { person } from "./lib.mjs";

export default async function bills({ app, browser, step }) {
  const a = await person(browser, { now: app.now });
  const { tap, has, field, add } = a;
  await a.signUp();
  await a.account("HDFC", 10000);
  await a.finish(20000);
  for (const [n, c, note, date] of [[649, "Fun", "Netflix", "2026-10-15"], [649, "Fun", "Netflix", "2026-11-15"], [300, "Food", "Zomato", "2026-11-20"], [300, "Food", "Zomato", "2026-12-01"]]) await add(n, c, { note, date });
  await tap("1 repeating payment found");
  await has("Paid 2 times, every month");
  await tap("Add bill");
  await tap("Save", 1000);
  await has("Due in 5 days");
  step("finds Netflix, not Zomato");

  await tap("Add bill");
  await field("Name", "Rent");
  await field("Amount", "12000");
  await field("Due on", "2026-12-12");
  await field("Paid from", "HDFC");
  await tap("Save", 1000);
  await has("Still to pay in December");
  await has("Due in the next 7 days");
  await has("three days before");
  await tap("Today", 900);
  await has("short for 2 bills");
  await has("after ₹12,649 of bills");
  step("warns when an account can't cover what's coming");

  await tap("Mark Netflix as paid");
  await field("Paid", "699");
  await tap("Add ₹699 payment", 1500);
  await tap("Undo", 1500);
  await has("Due in 5 days");
  await a.p.setOfflineMode(true);
  await tap("Mark Netflix as paid");
  await tap("Add ₹649 payment", 1500);
  await a.p.setOfflineMode(false);
  await a.reload();
  await has("Due in 5 days");
  assert.equal((await app.db.query("select count(*)::int n from bills where settled is not null and name = 'Netflix'")).rows[0].n, 0);
  step("a payment that wasn't saved doesn't tick the bill off");

  await tap("Mark Netflix as paid");
  await field("Paid", "699");
  await tap("Add ₹699 payment", 1800);
  await tap("See all");
  await has("Due 15 Jan");
  await has("was ₹649");
  await tap("Mark Rent as paid");
  await tap("Skip this one", 1000);
  await has("Due 12 Jan");
  step("paying and skipping move to the next date");

  await tap("Insights", 900);
  await has("What stands out");
  await has("Through the month");
  await has("By day of the week");
  await has("Fun is");
  step("insights explain patterns, not only totals");
  return [a];
}
