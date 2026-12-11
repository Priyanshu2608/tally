import assert from "node:assert/strict";
import { URL_, opened, person, wait } from "./lib.mjs";

/** The end of setup explains installing, and beta testers can send feedback that the owner can read. */
export default async function feedback({ app, browser, step }) {
  const a = await person(browser, { now: app.now });
  await a.signUp("Ravi Kumar");
  await a.account("HDFC", 5000);
  await a.tap("Continue");
  await a.tap("Skip for now", 1500);
  await a.has("Add Tally to your Home Screen");
  await a.has("Add to Home Screen");
  await a.tap("Android", 200);
  await a.has("Install app");
  await a.tap("Done", 1500);
  await a.has("Nothing added yet today");
  await a.has("Spent nothing", false);
  step("setup ends by showing how to add Tally to the home screen, for iPhone and Android");

  await a.tap("Settings", 800);
  await a.tap("Send feedback", 800);
  await a.tap("Send", 300);
  await a.has("Write a few words first.");
  await a.tap("An idea", 200);
  await a.p.type("textarea.feedback-text", "Please add a way to split bills with friends.");
  await a.tap("Send", 1200);
  await a.has("Thank you. Your feedback was sent.");
  const raw = (await app.db.query(`select message, sealed from feedback`)).rows[0];
  assert.equal(raw.message, null, "feedback text is stored encrypted");
  assert.match(raw.sealed, /^v1\./);
  const row = (await opened(app.db, "feedback"))[0];
  assert.equal(row.kind, "idea");
  assert.equal(row.value, "Please add a way to split bills with friends.");
  assert.match(row.version, /^\d+\.\d+\.\d+$/);
  assert.ok(row.device.length > 3);
  step("a tester can send feedback, with the version and device attached");

  await a.reload();
  await a.tap("Insights", 900);
  await a.has("Tally is in beta");
  await a.tap("Send feedback", 900);
  await a.has("Tell us what went wrong");
  assert.ok(await a.p.$("textarea.feedback-text"));
  step("Insights invites beta feedback, opening straight to the form");

  const owner = await browser.createBrowserContext();
  const p = await owner.newPage();
  assert.equal((await p.goto(`${URL_}/feedback`)).status(), 404);
  assert.equal((await p.goto(`${URL_}/feedback?key=wrong-key-wrong-key-00`)).status(), 404);
  await p.goto(`${URL_}/feedback?key=test-feedback-key-0123456789`, { waitUntil: "networkidle0" });
  const page = await p.evaluate(() => document.body.innerText);
  assert.match(page, /Ravi Kumar/);
  assert.match(page, /split bills with friends/);
  await p.goto(`${URL_}/feedback?key=test-feedback-key-0123456789&kind=problem`, { waitUntil: "networkidle0" });
  assert.match(await p.evaluate(() => document.body.innerText), /Nothing here yet/);
  await owner.close();
  await wait(100);
  step("only the owner's key opens the feedback list");

  const icon = await fetch(`${URL_}/app-icon/512`);
  assert.equal(icon.headers.get("content-type"), "image/png");
  const manifest = await (await fetch(`${URL_}/manifest.webmanifest`)).json();
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512"));
  step("Android can install it: the manifest has large icons");
  return [a];
}
