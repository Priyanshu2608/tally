import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { sealer } from "../src/lib/seal.ts";

process.env.TALLY_SECRET = "unit-test-secret-unit-test-secret-0000";
const { openAccount, openBill, openBudget, openText, openTx, sealLegacy } = await import("../src/lib/vault.ts");

test("sealed values open only with the same key and on the same row", () => {
  const box = sealer("a".repeat(40));
  const a = box.seal("transactions:1", { amount: 24000, note: "Chai" });
  const b = box.seal("transactions:1", { amount: 24000, note: "Chai" });
  assert.notEqual(a, b, "the same value never looks the same twice");
  assert.doesNotMatch(a, /Chai|24000/);
  assert.deepEqual(box.open("transactions:1", a), { amount: 24000, note: "Chai" });
  assert.throws(() => box.open("transactions:2", a), "a value copied to another row fails");
  assert.throws(() => sealer("b".repeat(40)).open("transactions:1", a), "another key fails");
  const bent = a.slice(0, -6) + (a.at(-6) === "A" ? "B" : "A") + a.slice(-5);
  assert.throws(() => box.open("transactions:1", bent), "a changed value fails");
});

test("rows saved before encryption are converted once, and read the same afterwards", async () => {
  const db = await PGlite.create();
  await db.exec(`
    create table users (id uuid primary key, budget bigint, budget_sealed text);
    create table accounts (id uuid primary key, name text, last4 text, opening bigint, min_balance bigint, sealed text);
    create table transactions (id uuid primary key, amount bigint, note text, sealed text);
    create table bills (id uuid primary key, name text, amount bigint, match text, sealed text);
    create table categories (id uuid primary key, budget bigint, sealed text);
    create table feedback (id uuid primary key, message text, sealed text);
    create table statement_lines (account_id uuid, key text, primary key (account_id, key));
    insert into users values ('00000000-0000-4000-8000-000000000001', 2500000, null);
    insert into accounts values ('00000000-0000-4000-8000-000000000002', 'HDFC Salary', '4021', 1840000, 500000, null);
    insert into transactions values ('00000000-0000-4000-8000-000000000003', 24050, 'Chai Point', null), ('00000000-0000-4000-8000-000000000004', 100, null, null);
    insert into bills values ('00000000-0000-4000-8000-000000000005', 'Netflix', 64900, 'netflix', null);
    insert into categories values ('00000000-0000-4000-8000-000000000006', 600000, null), ('00000000-0000-4000-8000-000000000007', null, null);
    insert into feedback values ('00000000-0000-4000-8000-000000000008', 'The dial jumped', null);
    insert into statement_lines values ('00000000-0000-4000-8000-000000000002', '2026-12-01|-24050|1815950');
  `);
  const query = ((sql: string, params?: unknown[]) => db.query(sql, params)) as never;
  assert.ok((await sealLegacy(query)) >= 8);

  const plain = await db.query<{ n: number }>(`select
    (select count(*) from accounts where name is not null or opening is not null or last4 is not null or min_balance is not null) +
    (select count(*) from transactions where amount is not null or note is not null) +
    (select count(*) from bills where name is not null or amount is not null or match is not null) +
    (select count(*) from categories where budget is not null) +
    (select count(*) from users where budget is not null) +
    (select count(*) from feedback where message is not null) +
    (select count(*) from statement_lines where key like '%|%') as n`);
  assert.equal(Number(plain.rows[0].n), 0, "no plain money data is left");

  const one = async (sql: string) => (await db.query<Record<string, string> & { id: string }>(sql)).rows[0];
  assert.deepEqual(openAccount(await one(`select * from accounts`)), { name: "HDFC Salary", last4: "4021", opening: 1840000, min: 500000 });
  assert.deepEqual(openTx(await one(`select * from transactions where id = '00000000-0000-4000-8000-000000000003'`)), { amount: 24050, note: "Chai Point" });
  assert.deepEqual(openBill(await one(`select * from bills`)), { name: "Netflix", amount: 64900, match: "netflix" });
  const c = await one(`select * from categories where id = '00000000-0000-4000-8000-000000000006'`);
  assert.equal(openBudget("categories", c.id, c.sealed, c.budget), 600000);
  const u = await one(`select * from users`);
  assert.equal(openBudget("users", u.id, u.budget_sealed, u.budget), 2500000);
  const f = await one(`select * from feedback`);
  assert.equal(openText("feedback", f.id, f.sealed, f.message), "The dial jumped");
  assert.equal((await one(`select * from statement_lines`)).key.length, 64);

  assert.equal(await sealLegacy(query), 0, "running again changes nothing");
  await db.close();
});
