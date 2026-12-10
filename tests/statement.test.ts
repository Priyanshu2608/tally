import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanNote, gapDate, guessCategory, hide, lineKey, matchLines, parseStatement, StatementError, toWords } from "../src/lib/statement.ts";

type Cell = [x: number, text: string];
const page = (rows: Cell[][]) => toWords(rows.flatMap((r, i) => r.map(([x, str]) => ({ str, x, width: str.length * 4, y: i * 12 }))));
const HEAD: Cell[][] = [[[20, "HDFC BANK LIMITED"]], [[20, "Account No : 50100123456789"], [200, "IFSC : HDFC0001234"]], [[20, "Date"], [80, "Narration"], [300, "Withdrawal"], [380, "Deposit"], [460, "Closing Balance"]]];
const BODY: Cell[][] = [
  [[20, "01/12/26"], [80, "UPI-ZOMATO-ZOMATO@YBL-PAY"], [300, "240.00"], [460, "9,760.00"]],
  [[20, "02/12/26"], [80, "NEFT CR-ACME LTD-SALARY"], [380, "5,000.00"], [460, "14,760.00"]],
  [[20, "03/12/26"], [80, "POS 416021XXXXXX1234 AMAZON"], [300, "760.00"], [460, "14,000.00"]],
];

test("reads a statement and works out each direction from the balances", () => {
  const s = parseStatement(page([...HEAD, ...BODY]));
  assert.deepEqual([s.bank, s.last4, s.opening, s.closing, s.from, s.to, s.dropped], ["HDFC", "6789", 1_000_000, 1_400_000, "2026-12-01", "2026-12-03", 0]);
  assert.deepEqual(s.lines.map((l) => [l.amount, l.note, l.category]), [[-24_000, "Zomato", "Food"], [500_000, "Acme Ltd", "Salary"], [-76_000, "Amazon", "Shopping"]]);
});

test("newest-first statements give the same result", () => {
  assert.deepEqual(parseStatement(page([...HEAD, ...[...BODY].reverse()])).lines.map((l) => l.amount), [-24_000, 500_000, -76_000]);
});

test("a statement with a missing or altered line is refused", () => {
  assert.throws(() => parseStatement(page([...HEAD, BODY[0], BODY[2]])), /add up/);
  const wrong = structuredClone(BODY);
  wrong[1][2][1] = "5,001.00";
  assert.throws(() => parseStatement(page([...HEAD, ...wrong])), /add up/);
});

test("other banks, cards and scans get a clear reason", () => {
  const other = structuredClone(HEAD);
  other[0][0][1] = "AXIS BANK LIMITED";
  other[1][1][1] = "IFSC : UTIB0001234";
  assert.throws(() => parseStatement(page([...other, ...BODY])), /Only HDFC, ICICI and SBI/);
  assert.throws(() => parseStatement(page([[[20, "HDFC Credit Card Statement Minimum Amount Due"]], ...HEAD, ...BODY])), /Credit card/);
  assert.throws(() => parseStatement([]), /scan or picture/);
});

test("names and categories come out of bank shorthand", () => {
  assert.equal(cleanNote("TO TRANSFER-UPI/DR/630698765432/ZOMATO LTD/HDFC/zomato@hdf/Payment--"), "Zomato Ltd");
  assert.equal(cleanNote("ATW-416021XXXXXX1234-S1ANMU12-MUMBAI"), "ATM withdrawal");
  assert.equal(guessCategory("UPI-BLINKIT-BLINKIT@YBL", false), "Groceries");
  assert.equal(guessCategory("UPI-RAVI KUMAR-RAVI@YBL", true), "From someone");
});

test("entries added by hand pair with the nearest line, one to one", () => {
  const lines = [{ date: "2026-12-01", amount: -240 }, { date: "2026-12-02", amount: -240 }, { date: "2026-12-09", amount: -50 }];
  const mine = [{ id: "a", date: "2026-12-02", amount: -240 }, { id: "b", date: "2026-12-05", amount: -50 }, { id: "c", date: "2026-12-02", amount: 240 }];
  assert.deepEqual([...matchLines(lines, mine)], [[1, "a"]]);
  assert.notEqual(lineKey({ ...lines[0], balance: 1 }), lineKey({ ...lines[0], balance: 2 }));
  assert.equal(gapDate("2026-11-30", "2026-12-10"), "2026-12-01");
  assert.equal(gapDate("2026-12-10", "2026-12-10"), "2026-12-10");
});

const ICICI: Cell[][] = [[[20, "ICICI Bank"]], [[20, "Statement of transactions in Savings Account Number 000401567890"]], [[20, "DATE"], [80, "MODE"], [120, "PARTICULARS"], [300, "DEPOSITS"], [380, "WITHDRAWALS"], [460, "BALANCE"]]];
const amounts = (rows: Cell[][]) => parseStatement(page([...ICICI, ...rows])).lines.map((l) => [l.date.slice(8), l.amount]);

test("ICICI: brought-forward line, dates printed once a day, and a totals row", () => {
  assert.deepEqual(amounts([
    [[20, "01-12-2026"], [120, "B/F"], [460, "1,000.00"]],
    [[20, "02-12-2026"], [120, "UPI/RAVI/ravi@ybl/lunch"], [380, "100.00"], [460, "900.00"]],
    [[120, "UPI/ZOMATO/zomato@ybl/food"], [380, "50.00"], [460, "850.00"]],
    [[120, "NEFT-ACME-SALARY"], [300, "500.00"], [460, "1,350.00"]],
    [[20, "03-12-2026"], [120, "UPI/UBER/uber@axl/ride"], [380, "350.00"], [460, "1,000.00"]],
    [[120, "Total:"], [300, "500.00"], [380, "500.00"], [460, "1,000.00"]],
  ]), [["02", -10_000], ["02", -5_000], ["02", 50_000], ["03", -35_000]]);
});

test("ICICI: amounts with one decimal or none, and an ID before the date", () => {
  assert.deepEqual(amounts([
    [[20, "1"], [30, "S12345678"], [75, "02/12/2026"], [120, "UPI/RAVI/lunch"], [380, "100.00"], [460, "900.00"]],
    [[20, "2"], [30, "S12345679"], [75, "02/12/2026"], [120, "UPI/ZOMATO/food"], [380, "50.5"], [460, "849.5"]],
    [[20, "3"], [30, "S12345680"], [75, "03/12/2026"], [120, "NEFT/ACME/pay"], [300, "500.00"], [460, "1349.50"]],
    [[20, "4"], [30, "S12345681"], [75, "03/12/2026"], [120, "UPI/UBER/ride"], [384, "49.50"], [460, "1300.00"]],
  ]), [["02", -10_000], ["02", -5_050], ["03", 50_000], ["03", -4_950]]);
});

test("entries listed out of order within a day are put back in the bank's order", () => {
  assert.deepEqual(amounts([
    [[20, "01-12-2026"], [120, "UPI/A/one"], [380, "100.00"], [460, "900.00"]],
    [[20, "02-12-2026"], [120, "UPI/C/three"], [380, "30.00"], [460, "850.00"]],
    [[20, "02-12-2026"], [120, "UPI/B/two"], [380, "20.00"], [460, "880.00"]],
    [[20, "03-12-2026"], [120, "NEFT/D/four"], [300, "150.00"], [460, "1,000.00"]],
  ]), [["01", -10_000], ["02", -2_000], ["02", -3_000], ["03", 15_000]]);
});

test("the layout report gives away no names, numbers or amounts", () => {
  assert.deepEqual(["PRIYA", "zomato@ybl", "50100123456789", "1,234.50", "02/12/2026", "Balance", "02-Dec-2026"].map(hide), ["x", "x", "99999999999999", "9,999.99", "99/99/9999", "balance", "99-xxx-9999"]);
  try {
    parseStatement(page([...ICICI, [[20, "01-12-2026"], [120, "UPI/SECRETNAME/x"], [380, "123.45"], [460, "876.55"]], [[20, "02-12-2026"], [120, "OTHERPERSON"], [380, "7.00"], [460, "111.11"]]]));
    assert.fail("should be refused");
  } catch (e) {
    assert.ok(e instanceof StatementError && e.report);
    assert.doesNotMatch(e.report, /SECRET|OTHER|123\.45|876|111|567890|2026/i);
  }
});
