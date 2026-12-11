import assert from "node:assert/strict";
import { person, wait } from "./lib.mjs";
import { opened } from "./lib.mjs";

export default async function stability({ app, browser, step }) {
  const a = await person(browser, { now: app.now });
  const { p, tap, has, field, add } = a;
  await a.signUp();
  await a.account("HDFC", 10000);
  await a.finish();

  // A slow answer to an earlier change must not hide a newer entry.
  let hold = null;
  await p.setRequestInterception(true);
  const slow = async (r) => {
    if (hold && r.method() === "POST" && r.postData()?.includes('"icon"')) await wait(hold);
    r.continue().catch(() => {});
  };
  p.on("request", slow);
  await tap("Settings");
  await tap("Categories");
  await tap("Health");
  await field("Name", "Doctor");
  hold = 1500;
  await tap("Save", 100);
  await p.evaluate(() => [...document.querySelectorAll(".sheet-head button")].find((b) => b.innerText === "Close").click());
  await wait(400);
  await tap("Back", 350);
  await tap("Back", 350);
  await add(111, "Food", { settle: 4500 });
  hold = null;
  assert.equal(await a.spent(), "₹111");
  await a.reload();
  assert.equal(await a.spent(), "₹111");
  p.off("request", slow);
  await p.setRequestInterception(false);
  step("a slow reply doesn't hide a newer entry");

  await p.setOfflineMode(true);
  await add(222, "Food", { settle: 1200 });
  assert.match(await p.$eval(".quick-amount", (e) => e.innerText), /222/);
  await p.setOfflineMode(false);
  await tap("Food", 2700);
  assert.equal((await opened(app.db, "transactions")).filter((t) => t.amount === 22200).length, 1);
  step("a failed save keeps what was typed, and retrying saves it once");

  await tap("Ledger");
  await tap("Food", 600);
  await field("Date", "2027-03-01");
  await tap("Save", 600);
  await has("hasn’t happened yet");
  await tap("Close");
  step("future dates are refused");

  // After an update the server no longer knows the old screen's requests.
  await p.setRequestInterception(true);
  const old = (r) => {
    const h = r.headers();
    r.continue(h["next-action"] ? { headers: { ...h, "next-action": "00".repeat(21) } } : {}).catch(() => {});
  };
  p.on("request", old);
  await tap("Today");
  await add(333, "Food", { settle: 1500 });
  assert.match(await a.toast(), /Tally has been updated.*Reload/);
  p.off("request", old);
  await p.setRequestInterception(false);
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), tap("Reload", 0)]);
  await has("December");
  step("an app left open during an update says so and recovers");

  // Years of entries.
  await app.db.query(`insert into transactions (id, user_id, kind, amount, account_id, category, note, date, created_at)
    select gen_random_uuid(), user_id, 'spent', 100 + n, id, 'Food', 'Shop ' || (n % 400), date '2026-12-09' - (n / 8), now() from accounts, generate_series(1, 8000) n where name = 'HDFC'`);
  const t = Date.now();
  await a.reload();
  const load = Date.now() - t;
  const t2 = Date.now();
  await tap("Ledger", 0);
  await p.waitForFunction(() => document.querySelector(".screen:not([hidden]) .month-head"));
  await p.type(".search", "shop 7");
  const search = Date.now() - t2;
  console.log(`    8,000 entries: loads in ${load} ms, opens and searches in ${search} ms`);
  assert.ok(load < 6000 && search < 4000);
  step("stays quick with about three years of entries");

  for (const [w, h, size] of [[320, 568, 17], [375, 667, 17], [430, 932, 17], [393, 793, 23]]) {
    const s = await person(browser, { now: app.now, width: w, height: h });
    await s.p.evaluateOnNewDocument((px) => document.addEventListener("DOMContentLoaded", () => (document.documentElement.style.fontSize = `${px}px`)), size);
    await s.signUp();
    await s.account("HDFC", 12345678.5);
    await s.finish(20000);
    for (const tab of ["Today", "Ledger", "Insights", "Accounts"]) {
      await s.tap(tab, 400);
      const wide = await s.p.evaluate(() => { const e = document.querySelector(".screen:not([hidden])"); return e.scrollWidth - e.clientWidth; });
      assert.ok(wide <= 0, `${tab} is ${wide}px too wide at ${w}x${h}, text ${size}`);
    }
    await s.tap("New tally");
    const reach = await s.p.evaluate(() => { const b = document.querySelector(".sheet-body"); b.scrollTo(0, 9999); const r = document.querySelector(".payer-panel").getBoundingClientRect(); return r.bottom <= innerHeight + 1 && b.scrollWidth <= b.clientWidth; });
    await s.shot(`quick-${w}x${h}-${size}`);
    assert.ok(reach, `quick add doesn't fit ${w}x${h}, text ${size}`);
    await s.ctx.close();
  }
  step("fits small and large iPhones, and larger text");
  a.errors.splice(0, a.errors.length, ...a.errors.filter((e) => !/DISCONNECTED|404|409|UnrecognizedAction|was not found on the server/.test(e)));
  return [a];
}
