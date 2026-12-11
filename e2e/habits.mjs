import assert from "node:assert/strict";
import { person, wait } from "./lib.mjs";

/** 10 December, 7:30 pm in India: late enough in the day to offer "Spent nothing". */
export const now = "2026-12-10T14:00:00Z";

/** The Today card: a no-spend day, the streak, and adding the usual again with one tap. */
export default async function habits({ app, browser, step }) {
  const a = await person(browser, { now: app.now });
  await a.signUp();
  await a.account("HDFC", 100000);
  await a.finish();

  await a.has("How did today go?");
  // iPhone taps are felt through a real switch the finger toggles via an invisible label on each button.
  assert.ok(await a.p.$eval("#tally-tick", (e) => e.type === "checkbox" && e.hasAttribute("switch")));
  assert.ok(await a.p.$('button.add label.tick-zone[for="tally-tick"]'));
  assert.ok(await a.p.$(".add.calling"), "the + button should invite the first tally of the day");
  await a.tap("Spent nothing");
  await a.has("A no-spend day");
  assert.equal(await a.p.$eval(".streak", (e) => e.getAttribute("aria-label")), "1 day in a row");
  assert.equal(await a.p.$(".add.calling"), null);
  await a.p.reload({ waitUntil: "networkidle0" });
  await a.has("A no-spend day");
  await a.tap("Undo, I did spend today");
  await a.has("How did today go?");
  await a.p.reload({ waitUntil: "networkidle0" });
  await a.has("How did today go?");
  step("a no-spend day is remembered, and can be taken back");

  await a.add(20, "Food", { note: "Chai", settle: 300 });
  await a.has("Your first tally");
  await wait(2400);
  await a.has("₹20 spent");
  await a.has("1 tally");
  await a.has("Chai", false);
  await a.add(20, "Food", { note: "Chai" });
  await a.has("2 tallies");
  await a.tap("Add ₹20 Chai again", 2600);
  await a.has("₹60 spent");
  await a.has("3 tallies");
  await a.tap("Undo");
  await a.has("₹40 spent");
  step("the usual is one tap away, and undo still works");

  await a.tap("Today: ₹40 spent, 2 tallies. Show on the dial");
  await a.has("Back to the whole month");
  await a.has("Chai");
  step("tapping today turns the dial to it");
  return [a];
}
