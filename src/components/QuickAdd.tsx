"use client";

import { Backspace, CalendarBlank } from "@phosphor-icons/react";
import { useEffect, useState, type MouseEvent } from "react";
import { newId } from "@/lib/browser";
import { haptic } from "@/lib/haptics";
import { dayName, inr, pressKey, toPaise } from "@/lib/calc";
import type { Account } from "@/lib/types";
import { AccountPicker } from "./AccountPicker";
import { Glyph, useCategories } from "./icons";
import { Sheet } from "./Sheet";
import { Tick } from "./Tick";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];

export type QuickEntry = { id: string; kind: "spent" | "received"; amount: number; accountId: string; category: string; date: string; note: string | null };

function grouped(value: string) {
  const [r, p] = (value || "0").split(".");
  return Number(r).toLocaleString("en-IN") + (p === undefined ? "" : `.${p}`);
}

export function QuickAdd({ accounts, balance, now, lastAccountId, onSave, onTransfer, onClose }: {
  accounts: Account[];
  balance: Map<string, number>;
  now: string;
  lastAccountId: string;
  onSave: (entry: QuickEntry, from: { x: number; y: number }) => void;
  onTransfer: () => void;
  onClose: () => void;
}) {
  // Kept for the life of the sheet, so retrying after a lost connection can never save twice.
  const [id] = useState(newId);
  const [kind, setKind] = useState<"spent" | "received">("spent");
  const [value, setValue] = useState("");
  const [accountId, setAccountId] = useState(lastAccountId);
  const [date, setDate] = useState(now);
  const [note, setNote] = useState("");
  const [nudge, setNudge] = useState(0);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (/^[0-9.]$/.test(e.key)) setValue((v) => pressKey(v, e.key));
      else if (e.key === "Backspace") setValue((v) => pressKey(v, "del"));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  // Ten fit at once; any more are a swipe away.
  const mine = useCategories().filter((c) => c.kind === kind);
  const pages = Array.from({ length: Math.ceil(mine.length / 10) }, (_, i) => mine.slice(i * 10, i * 10 + 10));
  const chosen = accounts.find((a) => a.id === accountId);
  const left = (balance.get(accountId) ?? 0) - (toPaise(value) ?? 0);
  const warning = kind === "spent" && chosen && chosen.min !== null && toPaise(value) && left < chosen.min ? `Takes ${chosen.name} ${inr(chosen.min - left)} under your ${inr(chosen.min)} limit` : "";

  const choose = (category: string, e: MouseEvent<HTMLElement>) => {
    const amount = toPaise(value);
    if (!amount) {
      haptic(true);
      return setNudge((n) => n + 1);
    }
    const box = e.currentTarget.getBoundingClientRect();
    onSave({ id, kind, amount, accountId, category, date: date && date <= now ? date : now, note: note.trim() || null }, { x: box.left + box.width / 2, y: box.top + 27 });
  };

  return (
    <Sheet className={`q-${kind}`} title="New tally" onClose={onClose} action={accounts.length > 1 && <button className="text-button" onClick={onTransfer}>Transfer</button>}>
      <div className="quick">
        <div className="segment" role="group" aria-label="Spent or received">
          {(["spent", "received"] as const).map((k) => (
            <button key={k} aria-pressed={kind === k} onClick={() => { if (k !== kind) haptic(); setKind(k); }}>{k === "spent" ? "Spent" : "Received"}<Tick /></button>
          ))}
        </div>

        <div className="quick-amount" aria-live="polite">
          <p key={nudge} style={{ fontSize: value.length > 7 ? 44 : undefined }} className={`${value ? "" : "blank"}${nudge ? " nudge" : ""}`}>
            <span className="cur">{kind === "received" ? "+₹" : "₹"}</span>
            {/* Keyed by position, so only the digit just typed springs in. */}
            {[...grouped(value)].map((c, i) => <span key={i} className="ch">{c}</span>)}
          </p>
          {nudge > 0 && !toPaise(value) && <span className="sr">Type an amount first</span>}
        </div>

        <p className="limit" role="status">{warning}</p>
        <div className="extras">
          <label className="chip"><CalendarBlank size={17} weight="fill" aria-hidden /><span>{dayName(date || now, now)}</span><input type="date" aria-label="Date" max={now} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <input className="chip" aria-label="Note" placeholder="Add a note" maxLength={140} enterKeyHint="done" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </div>

        <div className="cat-pages" role="group" aria-label="Category, saves the tally">
          {pages.map((page, i) => (
            <div className="cats" key={i}>
              {page.map((c) => <button key={c.id} aria-label={c.name} onClick={(e) => choose(c.name, e)}><span className="disc"><Glyph icon={c.icon} size={25} /></span><span>{c.name === "From someone" ? "Someone" : c.name}</span><Tick /></button>)}
            </div>
          ))}
        </div>
        {pages.length > 1 && <div className="page-dots" aria-hidden="true">{pages.map((_, i) => <i key={i} />)}</div>}

        <div className="keypad">
          {KEYS.map((k) => (
            <button key={k} aria-label={k === "del" ? "Delete digit" : k === "." ? "Decimal point" : k} onClick={() => { haptic(); setValue((v) => pressKey(v, k)); }}>
              {k === "del" ? (
                <Backspace size={28} aria-hidden />
              ) : k}
              <Tick />
            </button>
          ))}
        </div>

        <AccountPicker accounts={accounts} balance={balance} label={kind === "spent" ? "Pay from" : "Receive in"} value={accountId} onChange={setAccountId} />
      </div>
    </Sheet>
  );
}
