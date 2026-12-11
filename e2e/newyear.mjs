import assert from "node:assert/strict";
import { person, wait } from "./lib.mjs";

/** 1 January 2027, 00:30 in India, while the server's own clock still says 31 December. */
export const now = "2026-12-31T19:00:00Z";

export default async function newyear({ app, browser, step }) {
  const a = await person(browser, { now: app.now });
  await a.signUp();
  await a.account("HDFC", 10000);
  await a.finish(3100);
  await a.has("January");
  await a.has("₹3,100 left");
  await a.has("for 31 days");
  // Just after midnight nothing has been spent yet, so the day isn't offered as a no-spend day.
  await a.has("Nothing added yet today");
  await a.has("Spent nothing", false);
  await a.add(310, "Food", { date: "2026-12-31" });
  assert.equal(await a.spent(), "₹0");
  // Yesterday's spending stays in view until morning.
  await a.has("Yesterday");
  await a.has("₹310 spent");
  await a.has("A new day has started");
  await a.add(100, "Food");
  assert.equal(await a.spent(), "₹100");
  await a.tap("Insights");
  await a.has("Spent in January");
  await a.tap("December, ₹310 spent");
  await a.has("Spent in December");
  await a.tap("Ledger");
  await a.has("December 2026");
  await a.has("Food");
  // Days open and close with a tap; only today starts open.
  const items = () => a.p.$$eval(".open .day-items .row", (x) => x.length);
  assert.equal(await items(), 1);
  await a.p.evaluate(() => [...document.querySelectorAll(".day-line")].at(-1).click());
  await wait(400);
  assert.equal(await items(), 2);
  await a.tap("Today");
  // December only holds the 31st, so on day 1 January is ahead by all of its ₹100.
  await a.has("₹100 more");
  await a.has("Most went on");
  step("the new year starts on India's midnight, and yesterday stays in view until morning");
  return [a];
}
