"use client";

import { CheckCircle, FilePdf, LockKey, SealCheck } from "@phosphor-icons/react";
import { useRef, useState, type FormEvent } from "react";
import { importStatement } from "@/lib/actions";
import { copyText, newId } from "@/lib/browser";
import { balances, inr, shiftDay, showDate, toPaise, today } from "@/lib/calc";
import type { Money } from "@/lib/db";
import { PasswordNeeded, readPdf } from "@/lib/pdf";
import { parseStatement, StatementError, SUPPORTED, type Statement } from "@/lib/statement";
import type { Account, Tx } from "@/lib/types";
import { Sheet } from "./Sheet";

const day = (d: string) => showDate(d, { day: "numeric", month: "short", year: "numeric" });
const plain = (p: number) => `${p < 0 ? "-" : ""}${Math.abs(p) % 100 ? (Math.abs(p) / 100).toFixed(2) : Math.abs(p) / 100}`;
const signed = (t: string) => { const n = toPaise(t.replace(/^\s*[-−]/, "")); return n === null ? null : /^\s*[-−]/.test(t) ? -n : n; };
const entries = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;
type Done = { added: number; matched: number; repeated: number; extra: number };

/** Choose a PDF, unlock it if needed, check the totals, add everything. `into` skips guessing the account. */
export function StatementSheet({ accounts, txs, into, onMoney, onLocked, onTransfers, onClose }: { onTransfers?: { count: number; open: () => void }; accounts: Account[]; txs: Tx[]; into?: string; onMoney: (m: Money) => void; onLocked: () => void; onClose: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [locked, setLocked] = useState(false);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [target, setTarget] = useState("new");
  const [name, setName] = useState("");
  const [now, setNow] = useState("");
  const [freshId] = useState(newId);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState("");
  const [copied, setCopied] = useState(false);
  const banks = accounts.filter((a) => a.type === "bank");

  /** If the statement is up to date, its closing balance is the balance now; otherwise trust what the account already says. */
  const suggest = (s: Statement, id: string) => {
    const a = accounts.find((x) => x.id === id);
    if (!a) return s.closing;
    const later = balances([{ ...a, opening: s.closing }], txs.filter((t) => t.date > s.to)).get(id)!;
    return s.to >= shiftDay(today(), -1) ? later : balances([a], txs).get(id)!;
  };
  const choose = (s: Statement, id: string) => { setTarget(id); setNow(plain(suggest(s, id))); setError(""); };

  async function open(f: File, pass?: string) {
    setBusy(true);
    setError("");
    setReport("");
    setCopied(false);
    try {
      const s = parseStatement(await readPdf(f, pass));
      const match = accounts.find((a) => a.id === into) ?? (s.last4 ? banks.find((a) => a.last4 === s.last4) : undefined) ?? banks.find((a) => !a.last4 && a.name.toLowerCase().includes(s.bank.toLowerCase()));
      setStatement(s);
      setName(s.bank);
      setPassword("");
      choose(s, match?.id ?? "new");
    } catch (e) {
      if (e instanceof PasswordNeeded) {
        setLocked(true);
        if (e.wrong) setError("That password didn’t work. Banks usually explain it in the email the statement came with.");
      } else {
        if (!(e instanceof StatementError)) console.error(e);
        setFile(null);
        setLocked(false);
        setReport((e instanceof StatementError && e.report) || "");
        setError(e instanceof StatementError ? e.message : "This PDF couldn’t be read. Nothing was imported.");
      }
    }
    setBusy(false);
  }

  async function add() {
    if (!statement || busy) return;
    const balanceNow = signed(now);
    if (balanceNow === null) return setError("Enter the balance as a number, such as 12500.");
    if (target === "new" && !name.trim()) return setError("Give the account a name.");
    setBusy(true);
    setError("");
    const old = accounts.find((a) => a.id === target);
    const account = old ?? { id: freshId, name: name.trim(), type: "bank" as const, last4: statement.last4, opening: 0, min: null };
    const r = await importStatement({ account, isNew: !old, lines: statement.lines, balanceNow }).catch(() => ({ ok: false as const, locked: false, error: "Couldn’t connect. It’s safe to try again: nothing is added twice." }));
    setBusy(false);
    if (!r.ok) return r.locked ? onLocked() : setError(r.error);
    onMoney(r.money);
    setDone(r);
  }

  if (done) {
    return (
      <Sheet title="Statement added" onClose={onClose}>
        <div className="import-done">
          <CheckCircle size={84} weight="fill" aria-hidden />
          <h3>{done.added ? `${entries(done.added)} added` : "Nothing new to add"}</h3>
          {done.matched > 0 && <p>{entries(done.matched)} you’d already added {done.matched === 1 ? "was" : "were"} matched, not repeated.</p>}
          {done.repeated > 0 && <p>{entries(done.repeated)} {done.repeated === 1 ? "was" : "were"} already here from an earlier upload.</p>}
          {done.extra > 0 && <p className="check">{entries(done.extra)} of yours from those dates {done.extra === 1 ? "isn’t" : "aren’t"} on the statement. Check {done.extra === 1 ? "it" : "them"} in the Ledger.</p>}
          {onTransfers && onTransfers.count > 0 && <button className="wide" onClick={onTransfers.open}>Check {onTransfers.count} possible {onTransfers.count === 1 ? "transfer" : "transfers"}</button>}
          <p>Categories are a best guess. Change one, and Tally uses your choice for that name in later uploads.</p>
        </div>
      </Sheet>
    );
  }

  if (statement) {
    const out = -statement.lines.reduce((s, l) => s + Math.min(0, l.amount), 0);
    const into_ = statement.lines.reduce((s, l) => s + Math.max(0, l.amount), 0);
    const typed = signed(now);
    const old = accounts.find((a) => a.id === target);
    const expected = old ? balances([{ ...old, opening: statement.closing }], txs.filter((t) => t.date > statement.to)).get(old.id)! : statement.closing;
    const gap = typed === null ? 0 : typed - expected;
    return (
      <Sheet title={`${statement.bank}${statement.last4 ? ` •• ${statement.last4}` : ""}`} onClose={onClose}>
        <p className="sheet-note">{day(statement.from)} to {day(statement.to)}</p>
        <div className="group import-sum">
          <p><span>Balance at start</span><b>{inr(statement.opening)}</b></p>
          <p><span>Received</span><b>+{inr(into_)}</b></p>
          <p><span>Spent</span><b>−{inr(out)}</b></p>
          <p className="total"><span>Balance at end</span><b>{inr(statement.closing)}</b></p>
        </div>
        <p className="proof"><SealCheck size={20} weight="fill" aria-hidden />All {statement.lines.length} lines add up to the bank’s own balance.</p>
        {statement.dropped > 0 && <p className="form-hint">The very first line was left out, because the statement doesn’t show which way it went. Balances are still right.</p>}
        <div className="fields">
          {!into && banks.length > 0 && <label><span>Add to</span><select value={target} onChange={(e) => choose(statement, e.target.value)}><option value="new">A new account</option>{banks.map((a) => <option key={a.id} value={a.id}>{a.name}{a.last4 ? ` •• ${a.last4}` : ""}</option>)}</select></label>}
          {target === "new" && <label><span>Account name</span><input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>}
          <label><span>Balance now</span><input inputMode="decimal" value={now} onChange={(e) => setNow(e.target.value)} /></label>
        </div>
        <p className="form-hint">{gap ? `The ${inr(Math.abs(gap))} difference since ${day(statement.to)} will be one ${gap < 0 ? "spent" : "received"} entry called “Not on statement”. Your next statement replaces it with the real ones.` : `If your balance has changed since ${day(statement.to)}, enter today’s.`}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary block" disabled={busy} onClick={add}>{busy ? "Adding" : `Add ${entries(statement.lines.length)}`}</button>
      </Sheet>
    );
  }

  if (file && locked) {
    return (
      <Sheet title="Statement password" onClose={onClose}>
        <form className="import-start" onSubmit={(e: FormEvent) => { e.preventDefault(); if (password && !busy) void open(file, password); }}>
          <LockKey size={64} weight="light" aria-hidden />
          <p>This is the PDF’s own password, not your net banking one. It stays on this phone and isn’t saved.</p>
          <input className="big-input" type="password" aria-label="PDF password" placeholder="PDF password" autoComplete="off" autoFocus value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary block" disabled={busy || !password}>{busy ? "Reading" : "Open statement"}</button>
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet title="Upload statement" onClose={onClose}>
      <div className="import-start">
        <FilePdf size={72} weight="light" aria-hidden />
        <h3>Bring in your past entries</h3>
        <p>Choose a bank statement PDF, with or without a password. Your phone reads it, so the file itself is never uploaded.</p>
        <p className="supported">Supported for now: <b>{SUPPORTED}</b> savings and current accounts. Credit cards and other banks aren’t yet.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {report && (
          <details className="report">
            <summary>Help fix this</summary>
            <p>This report shows where things sit on the page. Names, numbers and amounts are hidden.</p>
            <pre>{report}</pre>
            <button type="button" className="link" onClick={async () => { await copyText(report); setCopied(true); }}>{copied ? "Copied" : "Copy layout report"}</button>
          </details>
        )}
        <input ref={picker} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setFile(f); void open(f); } }} />
        <button className="primary block" disabled={busy} onClick={() => picker.current!.click()}>{busy ? "Reading" : "Choose PDF"}</button>
      </div>
    </Sheet>
  );
}
