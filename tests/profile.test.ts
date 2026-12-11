import assert from "node:assert/strict";
import { test } from "node:test";
import { ANIMALS, birthdayIn, birthdayNote, birthdayNotices, nudge, randomAvatar, readAvatar } from "../src/lib/profile.ts";

test("counts the days to the next birthday, across the new year and on leap days", () => {
  assert.equal(birthdayIn("2004-12-17", "2026-12-10"), 7);
  assert.equal(birthdayIn("2004-12-10", "2026-12-10"), 0);
  assert.equal(birthdayIn("2004-01-02", "2026-12-31"), 2);
  assert.equal(birthdayIn("2004-02-29", "2027-02-27"), 1);
});

test("reminds a week before, the day before and on the day, once per birthday", () => {
  assert.deepEqual(birthdayNotices("2004-12-17", "2026-12-10", "Asha").map((n) => n.key), ["birthday:2026-12-17:7"]);
  assert.deepEqual(birthdayNotices("2004-12-17", "2026-12-16", "Asha").map((n) => n.key), ["birthday:2026-12-17:1"]);
  assert.match(birthdayNotices("2004-12-17", "2026-12-17", "Asha Rao")[0].text, /Happy birthday, Asha!/);
  assert.equal(birthdayNotices("2004-12-17", "2026-12-12", "Asha").length, 0);
  assert.equal(birthdayNotices(null, "2026-12-12", "Asha").length, 0);
  assert.equal(birthdayNote("2004-12-30", "2026-12-10", "Asha"), null);
  assert.equal(birthdayNote("2004-12-17", "2026-12-10", "Asha")?.title, "Your birthday is in 7 days");
});

test("avatars read safely and a shuffle always changes both animal and colour", () => {
  assert.equal(readAvatar(null).animal, ANIMALS[0]);
  assert.equal(readAvatar("garbage").animal, ANIMALS[0]);
  for (let i = 0; i < 200; i++) {
    const a = randomAvatar("3.2");
    assert.notEqual(readAvatar(a).a, 3);
    assert.notEqual(readAvatar(a).c, 2);
  }
});

test("the line under the greeting fits the moment", () => {
  assert.match(nudge({ hour: 9, logged: false, streak: 0, role: null, birthday: null }, 0), /./);
  assert.equal(nudge({ hour: 9, logged: false, streak: 0, role: null, birthday: 5 }, 0), "Birthday in 5 days. The party’s on you, so save a little.");
  assert.equal(nudge({ hour: 22, logged: true, streak: 4, role: null, birthday: null }, 0), "Nicely kept today. Anything else to add?");
  assert.match(nudge({ hour: 13, logged: false, streak: 0, role: "student", birthday: null }, 0.999), /pocket money/i);
});
