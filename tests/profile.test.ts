import assert from "node:assert/strict";
import { test } from "node:test";
import { TONES, birthdayIn, birthdayNote, birthdayNotices, greeting, initials, randomAvatar, readAvatar } from "../src/lib/profile.ts";

test("counts the days to the next birthday, across the new year and on leap days", () => {
  assert.equal(birthdayIn("2004-12-17", "2026-12-10"), 7);
  assert.equal(birthdayIn("2004-12-10", "2026-12-10"), 0);
  assert.equal(birthdayIn("2004-01-02", "2026-12-31"), 2);
  assert.equal(birthdayIn("2004-02-29", "2027-02-27"), 1);
});

test("reminds a week before, the day before and on the day, once per birthday", () => {
  assert.deepEqual(birthdayNotices("2004-12-17", "2026-12-10", "Asha").map((n) => n.key), ["birthday:2026-12-17:7"]);
  assert.deepEqual(birthdayNotices("2004-12-17", "2026-12-16", "Asha").map((n) => n.key), ["birthday:2026-12-17:1"]);
  assert.match(birthdayNotices("2004-12-17", "2026-12-17", "Asha Rao")[0].text, /Happy birthday, Asha\./);
  assert.equal(birthdayNotices("2004-12-17", "2026-12-12", "Asha").length, 0);
  assert.equal(birthdayNotices(null, "2026-12-12", "Asha").length, 0);
  assert.equal(birthdayNote("2004-12-30", "2026-12-10", "Asha"), null);
  assert.equal(birthdayNote("2004-12-17", "2026-12-10", "Asha")?.title, "Your birthday is in 7 days");
});

test("avatars are initials on a colour, read safely, and a new colour always differs", () => {
  assert.equal(readAvatar(null).colour, TONES[0].colour);
  assert.equal(readAvatar("garbage").colour, TONES[0].colour);
  assert.equal(readAvatar("12.3").colour, TONES[3].colour);
  for (let i = 0; i < 200; i++) assert.notEqual(readAvatar(randomAvatar("0.2")).c, 2);
  assert.equal(initials("asha"), "A");
  assert.equal(initials("  Asha  Rani Rao "), "AR");
  assert.equal(initials(""), "");
});

test("greets by the time of day", () => {
  assert.equal(greeting(6), "Good morning");
  assert.equal(greeting(13), "Good afternoon");
  assert.equal(greeting(20), "Good evening");
  assert.equal(greeting(23), "Good evening");
  assert.equal(greeting(2), "Hello");
});
