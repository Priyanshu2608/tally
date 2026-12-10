"use client";

import { useRef, useState } from "react";
import { toPaise } from "@/lib/calc";
import { OTHER, type Account, type Bill, type Every, type Result } from "@/lib/types";
import { useCategories } from "./icons";
import { Sheet } from "./Sheet";

export const EVERY: { value: Every; label: string }[] = [{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "quarter", label: "Quarter" }, { value: "year", label: "Year" }];

export function BillForm({ bill, isNew, accounts, onSave, onDelete, onClose }: { bill: Bill; isNew: boolean; accounts: Account[]; onSave: (b: Bill) => Promise<Result>; onDelete: (b: Bill) => Promise<Result>; onClose: () => void }) {
  const categories = useCategories().filter((c) => c.kind === "spent");
  const [name, setName] = useState(bill.name);
  const [amount, setAmount] = useState(bill.amount ? String(bill.amount / 100) : "");
  const [every, setEvery] = useState(bill.every);
  const [due, setDue] = useState(bill.due);
  const [category, setCategory] = useState(categories.some((c) => c.name === bill.category) ? bill.category : OTHER);
  const [accountId, setAccountId] = useState(bill.accountId ?? "");
  const [error, setError] = useState("");
  const busy = useRef(false);

  const submit = async (work: () => Promise<Result>) => {
    if (busy.current) return;
    busy.current = true;
    setError("");
    const r = await work();
    busy.current = false;
    if (!r.ok) setError(r.error);
  };
  const save = () => {
    const paise = toPaise(amount);
    if (!name.trim()) return setError("Give the bill a name.");
    if (!paise) return setError("Enter the amount, such as 649.");
    if (!due) return setError("Choose a date it’s due.");
    // A bill typed in by hand is recognised on statements by its name.
    const match = isNew && !bill.match && bill.name !== name ? name.trim().toLowerCase() : bill.match;
    void submit(() => onSave({ ...bill, name: name.trim(), amount: paise, every, due, category, accountId: accountId || null, match, ...(due === bill.due && every === bill.every ? {} : { settled: null, settledOn: null }) }));
  };

  return (
    <Sheet title={isNew ? "New bill" : "Edit bill"} onClose={onClose} action={<button className="text-button strong" onClick={save}>Save</button>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="segment" role="group" aria-label="Repeats every">{EVERY.map((x) => <button type="button" key={x.value} aria-pressed={every === x.value} onClick={() => setEvery(x.value)}>{x.label}</button>)}</div>
        <div className="fields">
          <label><span>Name</span><input maxLength={60} placeholder="Such as Netflix" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label><span>Amount</span><input inputMode="decimal" placeholder="₹0" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label><span>{isNew ? "Due on" : "Counted from"}</span><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <label><span>Category</span><select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c.id}>{c.name}</option>)}</select></label>
          <label><span>Paid from</span><select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Any account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        </div>
        <p className="form-hint">Tally ticks it off when it sees a payment with this name, from a statement or added by you. It never pays anything itself.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!isNew && <button type="button" className="danger" onClick={() => submit(() => onDelete(bill))}>Delete bill</button>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
