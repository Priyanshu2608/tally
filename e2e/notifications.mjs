import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import https from "node:https";
import path from "node:path";
import ece from "http_ece";
import { OUT, person, URL_, wait } from "./lib.mjs";

export default async function notifications({ app, browser, step }) {
  // A stand-in for Apple's push service that checks the signature and opens the message as a phone would.
  const [key, cert] = [path.join(OUT, "key.pem"), path.join(OUT, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=web.push.apple.com"], { stdio: "ignore" });
  const phone = createECDH("prime256v1");
  phone.generateKeys();
  const secret = randomBytes(16);
  const got = [];
  let status = 201;
  const apple = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (q, r) => {
    const body = [];
    q.on("data", (d) => body.push(d));
    q.on("end", () => {
      const [, token, pub] = /vapid t=([^,]+),\s*k=(.+)/.exec(q.headers.authorization);
      const [h, b, s] = token.split(".");
      const raw = Buffer.from(pub, "base64url");
      const k = createPublicKey({ key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") }, format: "jwk" });
      assert.ok(verify("sha256", Buffer.from(`${h}.${b}`), { key: k, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")));
      got.push(JSON.parse(ece.decrypt(Buffer.concat(body), { version: "aes128gcm", privateKey: phone, authSecret: secret.toString("base64url") })));
      r.writeHead(status).end();
    });
  });
  await new Promise((r) => apple.listen(5655, r));
  const run = async (slot, hoursAgo = 0) => {
    const at = new Date(Date.parse(app.now) - hoursAgo * 3600e3).toISOString();
    await fetch(`${URL_}/api/${slot}`, { method: "POST", headers: { "ce-specversion": "1.0", "ce-type": "com.vercel.schedule.v1beta", "ce-source": "test", "ce-id": "x", "ce-vssscheduledat": at, "ce-vssscheduleid": "s", "ce-vssschedulename": slot, "ce-vssnamespace": "default", "ce-vssschedulesource": "static", "ce-vssexpression": "x" } });
    await wait(500);
  };

  const a = await person(browser, {
    now: app.now,
    before: (p) =>
      p.evaluateOnNewDocument((keys) => {
        let permission = "default";
        let sub = null;
        Object.defineProperty(Notification, "permission", { get: () => permission, configurable: true });
        Notification.requestPermission = async () => (permission = "granted");
        PushManager.prototype.getSubscription = async () => sub;
        PushManager.prototype.subscribe = async () => (sub = { unsubscribe: async () => !(sub = null), toJSON: () => ({ endpoint: "https://web.push.apple.com/test", expirationTime: null, keys }) });
      }, { p256dh: phone.getPublicKey("base64url"), auth: secret.toString("base64url") }),
  });
  const { p, tap, has, field } = a;
  const flip = async (label) => {
    await p.evaluate((l) => [...document.querySelectorAll(".switch")].find((x) => x.innerText.startsWith(l)).querySelector("input").click(), label);
    await wait(1500);
  };
  await a.signUp();
  await a.account("HDFC", 10000);
  await a.finish();
  await tap("Get a heads-up");
  await flip("Notify me");
  await tap("Send a test", 1500);
  assert.equal(got.pop().body, "Notifications are working.");
  step("a test arrives, signed and encrypted");

  await run("morning");
  assert.equal(got.length, 0);
  await run("evening");
  await run("evening");
  assert.equal(got.length, 1);
  step("quiet mornings stay quiet, and the evening nudge comes once");

  await tap("Back");
  await tap("Bills");
  await tap("Add bill");
  await field("Name", "Rent");
  await field("Amount", "12000");
  await field("Due on", "2026-12-11");
  await field("Paid from", "HDFC");
  await tap("Save", 1000);
  await run("morning", 4);
  assert.equal(got.length, 1);
  status = 500;
  await run("morning");
  status = 201;
  await run("morning");
  await run("morning");
  assert.equal(got.length, 3);
  assert.equal(got[2].body, "Rent is due tomorrow.\nHDFC may not cover Rent this week.");
  step("late runs are ignored, failed ones retried, and amounts stay hidden");

  await p.goto(`${URL_}/?open=add`, { waitUntil: "networkidle0" });
  await has("New entry");
  await a.reload();
  assert.equal(await p.$(".sheet"), null);
  await tap("Settings");
  await tap("Sign out");
  await tap("Sign out", 1500);
  await run("morning");
  await run("evening");
  assert.equal(got.length, 3);
  step("opens the right screen once, and signing out stops notifications");
  apple.close();
  return [a];
}
