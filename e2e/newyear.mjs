import assert from "node:assert/strict";
import { person } from "./lib.mjs";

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
  await a.add(310, "Food", { date: "2026-12-31" });
  assert.equal(await a.spent(), "₹0");
  await a.has("Yesterday");
  await a.add(100, "Food");
  assert.equal(await a.spent(), "₹100");
  await a.tap("Insights");
  await a.has("Spent in January");
  await a.tap("December, ₹310 spent");
  await a.has("Spent in December");
  await a.tap("Ledger");
  await a.has("December 2026");
  step("the new year starts on India's midnight");
  return [a];
}
