// Drives the built app in Chrome against a real Postgres connection, at iPhone 15 size.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
export const OUT = path.join(here, "out");
mkdirSync(OUT, { recursive: true });
export const URL_ = "http://localhost:3300";
const CHROME = process.env.CHROME ?? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find(existsSync);
/** Reads what the server stored encrypted, with the test secret. */
export const TEST_SECRET = "test-only-secret-test-only-secret-00";
export async function opened(db, table, where = "true") {
  const { sealer } = await import("../src/lib/seal.ts");
  const box = sealer(TEST_SECRET);
  const { rows } = await db.query(`select * from ${table} where ${where}`);
  return rows.map((r) => {
    const v = r.sealed ? box.open(`${table}:${r.id}`, r.sealed) : {};
    return { ...r, ...(typeof v === "object" && v !== null ? v : { value: v }) };
  });
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const chrome = () => puppeteer.launch({ executablePath: CHROME, headless: true });

/** A fresh, empty app. `now` is the moment it believes it is. */
export async function startApp(now = "2026-12-10T12:00:00Z") {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, port: 5544, host: "127.0.0.1", maxConnections: 20 });
  await socket.start();
  const server = spawn("npx", ["next", "start", "-H", "localhost", "-p", "3300"], {
    cwd: path.join(here, ".."),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, TEST_NOW: now, NODE_OPTIONS: `--require ${path.join(here, "clock.cjs")}`, DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:5544/postgres", APP_URL: URL_, TALLY_SECRET: TEST_SECRET, INVITE_CODE: "", FEEDBACK_KEY: "test-feedback-key-0123456789" },
  });
  const log = [];
  for (const s of [server.stdout, server.stderr]) s.on("data", (d) => log.push(String(d)));
  for (let i = 0; ; i++) {
    if (await fetch(URL_).then((r) => r.ok, () => false)) break;
    if (i > 60) throw new Error(`The app didn't start:\n${log.join("")}`);
    await wait(500);
  }
  return { db, log, now, stop: async () => { process.kill(-server.pid); await socket.stop().catch(() => {}); await db.close().catch(() => {}); await wait(300); } };
}

/** One person with their own browser. `face` gives the device a working Face ID. */
export async function person(browser, { now, face = false, width = 393, height = 793, before } = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  const errors = [];
  const sent = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  p.on("request", (r) => r.method() === "POST" && sent.push(r.postData() ?? ""));
  await p.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1");
  await p.evaluateOnNewDocument((fixed) => {
    const Real = Date;
    const start = Real.now();
    window.__skip = 0;
    window.Date = class extends Real {
      constructor(...a) { super(...(a.length ? a : [fixed + Real.now() - start + window.__skip])); }
      static now() { return fixed + Real.now() - start + window.__skip; }
    };
  }, Date.parse(now));
  if (!face) await p.evaluateOnNewDocument(() => { PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false; });
  if (before) await before(p);
  const c = await p.createCDPSession();
  let auth = null;
  if (face) {
    await c.send("WebAuthn.enable");
    auth = (await c.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })).authenticatorId;
  }

  const text = () => p.evaluate(() => [...document.querySelectorAll(".app")].map((x) => x.innerText).join("\n"));
  const shot = (name) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
  const has = async (t, yes = true) => {
    for (let i = 0; i < 40; i++) {
      if ((await text()).includes(t) === yes) return;
      await wait(120);
    }
    await shot("fail");
    assert.fail(`${yes ? "Missing" : "Unexpected"}: "${t}" in:\n${await text()}`);
  };
  /** Taps the topmost reachable button with this label or first line. */
  const tap = async (t, ms = 650) => {
    let h;
    for (let i = 0; i < 25 && !h; i++) {
      h = (await p.evaluateHandle((t) => [...document.querySelectorAll("button")].filter((x) => x.offsetParent && !x.disabled && !x.closest("[inert]") && (x.innerText.trim() === t || x.getAttribute("aria-label") === t || x.innerText.trim().split("\n")[0] === t)).at(-1), t)).asElement();
      if (!h) await wait(120);
    }
    if (!h) {
      await shot("fail");
      assert.fail(`No button "${t}" in:\n${await text()}`);
    }
    await h.evaluate((e) => e.scrollIntoView({ block: "center" }));
    // Things slide, fold and settle into place now, so wait until the button has stopped moving and is what a finger would hit.
    let at = "";
    for (let i = 0; i < 25; i++) {
      const box = JSON.stringify(await h.boundingBox());
      const reachable = await h.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
      if (box === at && reachable) break;
      at = box;
      await wait(70);
    }
    await h.tap();
    await wait(ms);
  };
  const pin = async (digits) => {
    for (const k of digits) {
      await p.keyboard.press(k);
      await wait(25);
    }
    await wait(800);
  };
  const input = async (label) => (await p.evaluateHandle((l) => [...document.querySelectorAll(".fields label")].filter((x) => !x.closest("[inert]") && x.querySelector("span").textContent === l).at(-1)?.querySelector("input,select"), label)).asElement();
  const field = async (label, v) => {
    const h = await input(label);
    assert.ok(h, `No field "${label}"`);
    if (await h.evaluate((n) => n.tagName === "SELECT")) return h.select(await h.evaluate((n, v) => [...n.options].find((o) => o.text === v).value, v));
    if (await h.evaluate((n) => n.type === "date")) return setValue(h, v);
    await h.evaluate((n) => n.select());
    await h.type(v);
  };
  const setValue = (h, v) =>
    h.evaluate((e, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, v);
      e.dispatchEvent(new Event("input", { bubbles: true }));
      e.dispatchEvent(new Event("change", { bubbles: true }));
    }, v);

  const signUp = async (name = "Asha", passcode = "258036") => {
    await p.goto(URL_, { waitUntil: "networkidle0" });
    await tap("Get started");
    await p.type(".big-input", name);
    await tap("Continue");
    await tap("Skip for now");
    await pin(passcode);
    await pin(passcode);
    if (face) await tap("Turn on Face ID", 1200);
    await has("Save your recovery code");
    const code = await p.$$eval(".recovery span", (s) => s.map((x) => x.textContent).join("-"));
    await tap("I’ve saved it");
    return code;
  };
  const account = async (name, balance, more = {}) => {
    await tap("Add by hand");
    await field("Name", name);
    await field("Balance now", String(balance));
    for (const [k, v] of Object.entries(more)) await field(k, v);
    await tap("Save", 900);
  };
  const finish = async (budget) => {
    await tap("Continue");
    if (budget) await p.type(".big-money input", String(budget));
    await tap(budget ? "Finish" : "Skip for now", 1500);
    await has("Add Tally to your Home Screen");
    await tap("Done", 1500);
  };
  /** The whole quick-add flow. */
  const add = async (amount, category, { from, note, date, received, settle = 2500 } = {}) => {
    await tap("New tally");
    if (received) await tap("Received");
    for (const k of String(amount)) await tap(k === "." ? "Decimal point" : k, 40);
    if (from && !(await p.$eval(".payer-row.on", (e) => e.innerText)).startsWith(from)) {
      await p.tap(".payer-row.on");
      await wait(700);
      await tap(from);
      await wait(400);
    }
    if (note) await p.type("input.chip", note);
    if (date) await setValue(await p.$(".chip input"), date);
    await tap(category, settle);
  };
  const upload = async (file) => {
    const [chooser] = await Promise.all([p.waitForFileChooser(), tap("Choose PDF", 0)]);
    await chooser.accept([path.join(OUT, `${file}.pdf`)]);
    await wait(1800);
  };
  const card = async (name) => {
    await tap("Accounts");
    await p.evaluate((n) => [...document.querySelectorAll(".screen:not([hidden]) .stack button")].find((x) => x.innerText.includes(n)).click(), name);
    await wait(700);
  };
  const toast = () => p.$eval(".toast", (e) => e.innerText.replace("\n", " | ")).catch(() => "");
  const spent = () => p.$eval(".dial-centre .sr", (e) => e.textContent);
  const reload = async () => { await p.reload({ waitUntil: "networkidle0" }); await wait(400); };
  return { ctx, p, c, auth, errors, sent, text, shot, has, tap, pin, input, field, setValue, signUp, account, finish, add, upload, card, toast, spent, reload };
}
