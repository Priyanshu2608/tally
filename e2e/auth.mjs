import assert from "node:assert/strict";
import { person, URL_, wait } from "./lib.mjs";

const code = (u) => u.p.$$eval(".recovery span", (s) => s.map((x) => x.textContent).join("-"));

export default async function auth({ app, browser, step }) {
  const a = await person(browser, { now: app.now, face: true });
  // A first visit in Safari, with its bars taking up part of the screen.
  const guest = await person(browser, { now: app.now, height: 660 });
  await guest.p.goto(URL_, { waitUntil: "networkidle0" });
  await guest.has("Use Tally full screen");
  await wait(1200);
  const covered = await guest.p.$$eval(".step-end button", (all) => all.filter((x) => { const r = x.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== x; }).map((x) => x.innerText));
  assert.deepEqual(covered, []);
  await guest.ctx.close();
  step("nothing covers the buttons on a first visit");

  await a.p.goto(URL_, { waitUntil: "networkidle0" });
  await a.tap("Get started");
  await a.tap("Continue");
  await a.has("Enter your name");
  await a.p.type(".big-input", "Asha");
  await a.has("Hi, Asha!");
  const face = () => a.p.$eval(".face-button .face", (e) => e.textContent + e.style.background);
  const before = await face();
  await a.tap("Pick another avatar", 300);
  assert.notEqual(await face(), before, "shuffling gives a different avatar");
  await a.tap("Continue");
  await a.has("Nice to meet you, Asha");
  await a.tap("Student", 200);
  await a.setValue(await a.p.$('input[aria-label="Birthday"]'), "2004-12-17");
  await a.has("We’ll remind you a week before");
  const chosen = await face();
  await a.tap("Continue");
  await a.pin("123456");
  await a.has("too easy to guess");
  await a.pin("258036");
  await a.pin("111111");
  await a.has("didn’t match");
  await a.pin("258036");
  await a.pin("258036");
  await a.tap("Turn on Face ID", 1200);
  await a.has("Save your recovery code");
  const first = await code(a);
  await a.tap("I’ve saved it");
  await a.account("HDFC", 25000);
  await a.reload();
  await a.has("Anything else?");
  await a.account("Cash box", 1200);
  await a.finish(20000);
  await a.has("₹20,000 left");
  await a.add(240, "Food");
  await a.has("₹19,760 left");
  await a.has("Hi, Asha");
  await a.has("Your birthday is in 7 days");
  assert.equal(await a.p.$eval(".side .face", (e) => e.textContent + e.style.background), chosen, "the avatar picked in setup is the one shown");
  const saved = (await app.db.query(`select role, to_char(birthday, 'YYYY-MM-DD') as birthday from users where name = 'Asha'`)).rows[0];
  assert.deepEqual(saved, { role: "student", birthday: "2004-12-17" });
  step("onboarding, including picking up after a reload");

  await a.c.send("WebAuthn.setUserVerified", { authenticatorId: a.auth, isUserVerified: false });
  await a.c.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: a.auth, enabled: false });
  await a.tap("Settings");
  await a.tap("Lock now", 1200);
  await a.has("Hello, Asha");
  assert.ok(!(await a.p.content()).includes("19,760"), "money reached the lock screen");
  await a.pin("999990");
  await a.has("Wrong passcode");
  await a.pin("258036");
  await a.has("₹19,760 left");
  await a.c.send("WebAuthn.setUserVerified", { authenticatorId: a.auth, isUserVerified: true });
  await a.c.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: a.auth, enabled: true });
  await a.tap("Settings");
  await a.tap("Lock now", 2500);
  await a.has("₹19,760 left");
  step("lock, passcode and Face ID");

  await a.tap("Settings");
  await a.tap("Security", 1000);
  await a.has("This device");
  await a.tap("Change passcode");
  await a.pin("258036");
  await a.pin("907351");
  await a.pin("907351");
  await a.has("Passcode changed");
  await a.tap("Get a new recovery code");
  await a.pin("907351");
  await wait(600);
  const second = await code(a);
  assert.notEqual(second, first);
  await a.tap("Back");
  await a.tap("Back");
  await a.tap("Back");
  step("changing the passcode and recovery code");

  // Ben rewrites his own requests to reach Asha's data.
  const b = await person(browser, { now: app.now });
  const codeB = await b.signUp("Ben", "907351");
  await b.account("SBI", 500);
  await b.finish();
  await b.has("December");
  const ids = async (u) => {
    const t = (await u.p.evaluate(async () => (await fetch("/")).text())).replace(/\\"/g, '"');
    return { account: /"accounts":\[\{"id":"([0-9a-f-]{36})/.exec(t)[1], tx: /"txs":\[\{"id":"([0-9a-f-]{36})/.exec(t)?.[1] };
  };
  const A = await ids(a);
  assert.ok(A.tx && !(await ids(b)).tx);
  let swap = null;
  await b.p.setRequestInterception(true);
  b.p.on("request", (r) => {
    const d = r.postData();
    if (!swap || r.method() !== "POST" || !d?.includes('"kind"')) return r.continue();
    const body = JSON.parse(d);
    Object.assign(body[0], swap);
    r.continue({ postData: JSON.stringify(body) });
  });
  for (swap of [{ accountId: A.account }, { id: A.tx }]) {
    await b.add(777, "Food", { settle: 1300 });
    assert.ok(await b.p.$(".sheet"), "a forged entry was accepted");
    await b.tap("Close");
  }
  swap = null;
  await a.reload();
  await a.has("₹19,760 left");
  assert.ok(!(await a.text()).includes("777"));
  step("one person cannot use or change another's data");

  await b.tap("Settings");
  await b.tap("Lock now", 1200);
  for (const g of ["100001", "100002", "100003", "100004", "100005", "100006"]) await b.pin(g);
  await b.has("Get started");
  await b.tap("I already have a profile");
  await b.tap("Use recovery code");
  await b.p.type(".big-input", "AAAA-BBBB-CCCC-DDDD-EEEE");
  await b.tap("Continue");
  await b.has("No profile matches");
  await b.p.$eval(".big-input", (e) => e.select());
  await b.p.type(".big-input", codeB.toLowerCase().replaceAll("-", " "));
  await b.tap("Continue");
  await b.pin("194726");
  await b.pin("194726");
  await b.has("Save your recovery code");
  assert.notEqual(await code(b), codeB);
  await b.tap("I’ve saved it", 1200);
  await b.has("December");
  step("six wrong tries sign out, and the recovery code gets back in");

  await b.p.evaluate(() => {
    const see = (v) => {
      Object.defineProperty(document, "visibilityState", { value: v, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    see("hidden");
    window.__skip = 61_000;
    setTimeout(() => see("visible"), 100);
  });
  await b.has("Hello, Ben");
  step("locks after time away");

  await a.tap("Settings");
  await a.tap("Sign out");
  await a.tap("Sign out", 1200);
  await a.tap("I already have a profile");
  await a.tap("Use Face ID", 1800);
  await a.has("₹19,760 left");
  await a.tap("Settings");
  await a.tap("Delete profile");
  await a.tap("Delete everything");
  await a.pin("907351");
  await a.has("Get started");
  for (const t of ["transactions", "accounts", "categories", "passkeys"]) assert.equal((await app.db.query(`select count(*)::int n from ${t} x join users u on u.id = x.user_id where u.name = 'Asha'`)).rows[0].n, 0);
  step("Face ID on a signed-out device, and deleting everything");
  return [a, b];
}
