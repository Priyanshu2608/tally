"use client";

import { useState } from "react";
import type { Due } from "@/lib/bills";
import { inr, showDate, toPaise } from "@/lib/calc";
import type { Account } from "@/lib/types";
import { Sheet } from "./Sheet";

/** Ticking off a bill adds the payment, or skips the date if there is nothing to record. */
export function PaidSheet({ due, accounts, fallback, now, onPaid, onSkip, onClose }: { due: Due; accounts: Account[]; fallback: string; now: string; onPaid: (p: { amount: number; accountId: string; date: string }) => void; onSkip: () => void; onClose: () => void }) {
  const [amount, setAmount] = useState(String(due.amount / 100));
  const [accountId, setAccountId] = useState(due.bill.accountId ?? fallback);
  const [date, setDate] = useState(now);
  const [error, setError] = useState("");
  const save = () => {
    const paise = toPaise(amount);
    if (!paise) return setError("Enter the amount you paid.");
    onPaid({ amount: paise, accountId, date: date && date <= now ? date : now });
  };
  return (
    <Sheet title={due.bill.name} onClose={onClose}>
      <p className="sheet-note">Due {showDate(due.date, { weekday: "long", day: "numeric", month: "long" })}</p>
      <div className="fields">
        <label><span>Paid</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label><span>From</span><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label><span>On</span><input type="date" max={now} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary block" onClick={save}>Add {toPaise(amount) ? inr(toPaise(amount)!) : ""} payment</button>
      <button className="link" onClick={onSkip}>Skip this one</button>
    </Sheet>
  );
}
