import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPasscode, hashPasscode, newRecoveryCode, readRecoveryCode, weakPasscode } from "../src/lib/codes.ts";

test("recovery codes survive being typed back by hand", () => {
  const code = newRecoveryCode();
  assert.match(code, /^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);
  assert.equal(readRecoveryCode(` ${code.toLowerCase().replaceAll("-", " ")} `), code.replaceAll("-", ""));
  assert.equal(readRecoveryCode("OOOO-IIII-LLLL-2222-3333"), "00001111111122223333");
  for (const bad of ["", "1234", "UUUU-UUUU-UUUU-UUUU-UUUU", `${code}A`]) assert.equal(readRecoveryCode(bad), null);
});

test("passcodes need the server secret as well as the database", async () => {
  const { salt, hash } = await hashPasscode("secret-a", "258036");
  assert.equal(await checkPasscode("secret-a", "258036", salt, hash), true);
  assert.equal(await checkPasscode("secret-a", "258037", salt, hash), false);
  assert.equal(await checkPasscode("secret-b", "258036", salt, hash), false);
});

test("obvious passcodes are refused, ordinary ones are not", () => {
  for (const p of ["000000", "123456", "654321", "456789", "890123", "121212", "123123", "112233"]) assert.equal(weakPasscode(p), true, p);
  for (const p of ["258036", "194726", "907351"]) assert.equal(weakPasscode(p), false, p);
});
