// Writes made-up statements in the general layouts of the three banks. No real person, account or payment appears in them.
import { chrome, OUT } from "./lib.mjs";
import { PDFDocument } from "@cantoo/pdf-lib";
import { readFileSync, writeFileSync } from "node:fs";
export async function makeStatements() {
  const out = OUT;
  const f = (p) => {
    const [a, b] = (p / 100).toFixed(2).split(".");
    return Number(a).toLocaleString("en-IN") + "." + b;
  };
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const T = [
    // date, paise, hdfc, icici, sbi
    [
      "2026-11-01",
      4600000,
      "NEFT CR-CITI0000002-ACME SOFTWARE PVT LTD-SALARY NOV-CITIN26111234567",
      "NEFT-CITIN26111234567-ACME SOFTWARE PVT LTD-SALARY NOV",
      "BY TRANSFER-NEFT*CITI0000002*CITIN26111*ACME SOFTWARE SALARY--",
    ],
    [
      "2026-11-02",
      -1200000,
      "IMPS-630612345678-SURESH KUMAR-SBIN-XXXXXXX1234-RENT NOV",
      "MMT/IMPS/630612345678/RENT NOV/SURESH KUMAR/SBIN0001234",
      "TO TRANSFER-INB IMPS/P2A/630612345678/SURESH KUMAR/RENT--",
    ],
    [
      "2026-11-02",
      -24000,
      "UPI-ZOMATO LTD-ZOMATO@HDFCBANK-HDFC0000001-630698765432-PAYMENT FOR ORDER",
      "UPI/ZOMATO LTD/zomato@hdfcbank/Payment for/HDFC BANK/630698765432",
      "TO TRANSFER-UPI/DR/630698765432/ZOMATO LTD/HDFC/zomato@hdf/Payment--",
    ],
    [
      "2026-11-02",
      -24000,
      "UPI-ZOMATO LTD-ZOMATO@HDFCBANK-HDFC0000001-630698765499-PAYMENT FOR ORDER",
      "UPI/ZOMATO LTD/zomato@hdfcbank/Payment for/HDFC BANK/630698765499",
      "TO TRANSFER-UPI/DR/630698765499/ZOMATO LTD/HDFC/zomato@hdf/Payment--",
    ],
    ["2026-11-09", -200000, "ATW-416021XXXXXX1234-S1ANMU12-MUMBAI", "ATM/CASH WDL/09-11-26/S1ANMU12", "ATM WDL-ATM CASH 1234 SP MUMBAI--"],
    [
      "2026-11-15",
      -8950,
      "UPI-UBER INDIA-UBER@AXISBANK-UTIB0000001-631912345678-RIDE",
      "UPI/UBER INDIA/uber@axisbank/Ride/AXIS BANK/631912345678",
      "TO TRANSFER-UPI/DR/631912345678/UBER INDIA/UTIB/uber@axis/Ride--",
    ],
    ["2026-11-30", 11300, "INTEREST PAID TILL 30-NOV-2026", "Int.Pd:01-11-2026 to 30-11-2026 INTEREST CREDIT", "CREDIT INTEREST--"],
  ];
  for (let i = 1; i < 60; i++) {
    const n = 632000000000 + i * 7919;
    T.push([
      `2026-12-0${1 + Math.floor(i / 8)}`,
      -(1500 + i * 337),
      `UPI-BLINKIT-BLINKIT@YBL-YESB0000001-${n}-GROCERIES ORDER`,
      `UPI/BLINKIT/blinkit@ybl/Groceries/YES BANK/${n}`,
      `TO TRANSFER-UPI/DR/${n}/BLINKIT/YESB/blinkit@yb/Groc--`,
    ]);
  }
  const open = 1234567;
  let b = open;
  const R = T.map((t) => ({ d: t[0], a: t[1], n: t.slice(2), b: (b += t[1]) }));
  const css = `<style>@page{size:A4;margin:24px 20px 40px}body{font:8px Arial}table{width:100%;border-collapse:collapse}td,th{padding:3px 4px;text-align:left;vertical-align:top}.r{text-align:right}td.n{word-break:break-all}tr{break-inside:avoid}</style>`;
  const [dmy, dMy] = [
    (d, s, short) => {
      const [y, m, q] = d.split("-");
      return [q, m, short ? y.slice(2) : y].join(s);
    },
    (d) => {
      const [y, m, q] = d.split("-");
      return `${+q} ${M[m - 1]} ${y}`;
    },
  ];
  const dr = R.filter((r) => r.a < 0),
    cr = R.filter((r) => r.a > 0),
    sum = (l) => l.reduce((s, r) => s + Math.abs(r.a), 0);
  const html = {
    hdfc: `<p>HDFC BANK LIMITED</p><p>MR ASHA RAO</p><p>Account No : 50100123456789 &nbsp; RTGS/NEFT IFSC : HDFC0001234</p><p>From : 01/11/2026 To : 08/12/2026</p><table><thead><tr><th width=45>Date<th width=190>Narration<th width=85>Chq./Ref.No.<th width=45>Value Dt<th class=r>Withdrawal Amt.<th class=r>Deposit Amt.<th class=r>Closing Balance</tr></thead>${R.map((r, i) => `<tr><td>${dmy(r.d, "/", 1)}<td class=n>${r.n[0]}<td>0000${630000000000 + i}<td>${dmy(r.d, "/", 1)}<td class=r>${r.a < 0 ? f(-r.a) : ""}<td class=r>${r.a > 0 ? f(r.a) : ""}<td class=r>${f(r.b)}</tr>`).join("")}</table><p>STATEMENT SUMMARY :-</p><table><tr><td>Opening Balance<td>Dr Count<td>Cr Count<td>Debits<td>Credits<td>Closing Bal</tr><tr><td>${f(open)}<td>${dr.length}<td>${cr.length}<td>${f(sum(dr))}<td>${f(sum(cr))}<td>${f(b)}</tr></table><p>HDFC BANK LIMITED *Closing balance includes funds earmarked for hold</p>`,
    icici: `<p>ICICI Bank</p><p>Statement of transactions in Savings Account Number 000401567890 (INR) - ASHA RAO for the period November 01, 2026 - December 08, 2026</p><table><thead><tr><th width=22>S No.<th width=50>Value Date<th width=50>Transaction Date<th width=50>Cheque Number<th width=170>Transaction Remarks<th class=r>Withdrawal Amount (INR )<th class=r>Deposit Amount (INR )<th class=r>Balance (INR )</tr></thead>${R.map((r, i) => `<tr style="vertical-align:middle"><td style="vertical-align:middle">${i + 1}<td style="vertical-align:middle">${dmy(r.d, "/")}<td style="vertical-align:middle">${dmy(r.d, "/")}<td style="vertical-align:middle">-<td class=n>${r.n[1]}<td class=r style="vertical-align:middle">${r.a < 0 ? f(-r.a) : "0.00"}<td class=r style="vertical-align:middle">${r.a > 0 ? f(r.a) : "0.00"}<td class=r style="vertical-align:middle">${f(r.b)}</tr>`).join("")}</table><p>Legends: UPI - Unified Payments Interface</p>`,
    sbi: `<p>Account Name : Ms. ASHA RAO</p><p>Account Number : 00000031234564321</p><p>Branch : MUMBAI &nbsp; IFS Code : SBIN0001234</p><p>Balance as on 1 Nov 2026 : ${f(open)}</p><p>Account Statement from 1 Nov 2026 to 8 Dec 2026</p><table><thead><tr><th width=32>Txn Date<th width=32>Value Date<th width=170>Description<th width=100>Ref No./Cheque No.<th class=r>Debit<th class=r>Credit<th class=r>Balance</tr></thead>${R.map((r) => `<tr><td>${dMy(r.d)}<td>${dMy(r.d)}<td class=n>${r.n[2]}<td class=n>TRANSFER TO 4897690162092<td class=r>${r.a < 0 ? f(-r.a) : ""}<td class=r>${r.a > 0 ? f(r.a) : ""}<td class=r>${f(r.b)}</tr>`).join("")}</table><p>Please do not share your ATM, Debit/Credit card number, PIN</p>`,
  };
  html.newest = html.hdfc.replace(
    /(<\/thead>)([\s\S]*?)(<\/table><p>STATEMENT)/,
    (_, a, m, c) =>
      a +
      m
        .split(/(?=<tr>)/)
        .reverse()
        .join("") +
      c,
  );
  html.broken = html.hdfc.replace(/<tr><td>15\/11\/26[\s\S]*?<\/tr>/, "");
  html.other = html.hdfc.replaceAll("HDFC BANK LIMITED", "AXIS BANK").replace("HDFC0001234", "UTIB0001234");
  html.card = `<p>HDFC BANK Credit Card Statement</p><p>Payment Due Date 20/12/2026 Total Amount Due 4,500.00 Minimum Amount Due 225.00</p><table>${R.slice(0, 20)
    .map((r) => `<tr><td>${dmy(r.d, "/")}<td>${r.n[0]}<td>${f(Math.abs(r.a))}</tr>`)
    .join("")}</table>`;
  const br = await chrome();
  const p = await br.newPage();
  for (const [k, h] of Object.entries(html)) {
    await p.setContent(css + h);
    writeFileSync(`${out}/${k}.pdf`, await p.pdf({ preferCSSPageSize: true }));
  }
  await br.close();
  const doc = await PDFDocument.load(readFileSync(`${out}/hdfc.pdf`));
  doc.encrypt({ userPassword: "ASHA0101", ownerPassword: "owner" });
  writeFileSync(`${out}/locked.pdf`, await doc.save({ useObjectStreams: false }));
  return { open, close: b, count: R.length };
}
