"use client";

import { useRef, useState } from "react";
import { newId } from "@/lib/browser";
import { toPaise, today } from "@/lib/calc";
import { ACCOUNT_TYPES, OTHER, type Account, type AccountType, type Kind, type Result, type Tx } from "@/lib/types";
import { AccountIcon, useCategories } from "./icons";
import { Sheet } from "./Sheet";

const plain = (paise: number) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));

export function TxForm({ tx, isNew, accounts, onSave, onDelete, onRepeat, onClose }: {
  onRepeat?: (t: Tx) => void;
  tx: Tx; isNew: boolean; accounts: Account[]; onSave: (t: Tx) => void; onDelete: (t: Tx) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(tx.kind);
  const [amount, setAmount] = useState(tx.amount ? plain(tx.amount) : "");
  const [accountId, setAccountId] = useState(tx.accountId);
  const [toId, setToId] = useState(tx.toAccountId ?? accounts.find((a) => a.id !== tx.accountId)?.id ?? "");
  const [category, setCategory] = useState(tx.category ?? "Other");
  const [note, setNote] = useState(tx.note ?? "");
  const [date, setDate] = useState(tx.date);
  const [error, setError] = useState("");

  const all = useCategories();
  const named = (k: Kind) => all.filter((c) => c.kind === k).map((c) => c.name);
  const options = named(kind);
  const pickKind = (k: Kind) => {
    setKind(k);
    if (k !== "transfer" && !named(k).includes(category)) setCategory(OTHER);
  };
  const save = () => {
    const paise = toPaise(amount);
    if (!paise) return setError("Enter an amount, such as 240 or 240.50.");
    if (!date) return setError("Choose a date.");
    if (date > today()) return setError("That date hasn’t happened yet. For something coming up, add a bill.");
    if (kind === "transfer" && (!toId || toId === accountId)) return setError("Choose two different accounts.");
    onSave({ ...tx, kind, amount: paise, accountId, date, note: note.trim() || null, toAccountId: kind === "transfer" ? toId : null, category: kind === "transfer" ? null : category });
  };

  return (
    <Sheet title={isNew ? "Transfer" : "Entry"} onClose={onClose} action={<button className="text-button strong" onClick={save}>Save</button>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="segment" role="group" aria-label="Type">
          {(["spent", "received", ...(accounts.length > 1 ? ["transfer"] : [])] as Kind[]).map((k) => (
            <button type="button" key={k} aria-pressed={kind === k} onClick={() => pickKind(k)}>{k[0].toUpperCase() + k.slice(1)}</button>
          ))}
        </div>
        <div className="fields">
          <label><span>Amount</span><input inputMode="decimal" placeholder="₹0" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label><span>{kind === "transfer" ? "From" : "Account"}</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
          {kind === "transfer" ? (
            <label><span>To</span>
              <select value={toId} onChange={(e) => setToId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </label>
          ) : (
            <label><span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>{options.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
          )}
          <label><span>Date</span><input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label><span>Note</span><input placeholder="Optional" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!isNew && onRepeat && <button type="button" className="wide gap-top" onClick={() => onRepeat(tx)}>Make this a repeating bill</button>}
        {!isNew && <button type="button" className="danger" onClick={() => onDelete(tx)}>Delete entry</button>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

const COMMON: Partial<Record<AccountType, string[]>> = {
  bank: ["HDFC", "SBI", "ICICI", "Axis", "Kotak", "PNB", "Bank of Baroda", "Canara", "Union", "IDFC First"],
  card: ["HDFC card", "SBI card", "ICICI card", "Axis card"],
  wallet: ["Paytm", "PhonePe", "Amazon Pay"],
  cash: ["Cash"],
};

/** `fresh` means the account has no entries yet, so its starting balance is simply the balance now. */
export function AccountForm({ account, used, fresh, onSave, onDelete, onClose }: {
  account: Account | null; used: number; fresh: boolean; onSave: (a: Account) => Promise<Result>; onDelete: (a: Account) => Promise<Result>; onClose: () => void;
}) {
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<AccountType>(account?.type ?? "bank");
  const [last4, setLast4] = useState(account?.last4 ?? "");
  const [opening, setOpening] = useState(account ? plain(Math.abs(account.opening)) : "");
  const [min, setMin] = useState(account?.min ? plain(account.min) : "");
  const [negative, setNegative] = useState(account ? account.type !== "card" && account.opening < 0 : false);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  const numbered = type === "bank" || type === "card";

  const [id] = useState(() => account?.id ?? newId());
  const busy = useRef(false);
  const submit = async (work: Promise<Result>) => {
    busy.current = true;
    const r = await work;
    busy.current = false;
    if (!r.ok) setError(r.error);
  };
  const save = () => {
    if (busy.current) return;
    setError("");
    const paise = opening.trim() ? toPaise(opening) : 0;
    if (!name.trim()) return setError("Give the account a name.");
    if (paise === null) return setError("Enter the balance as a number, such as 12500.");
    if (numbered && last4 && !/^\d{4}$/.test(last4)) return setError("Enter exactly four digits, or leave them blank.");
    const floor = type !== "card" && min.trim() ? toPaise(min) : null;
    if (type !== "card" && min.trim() && floor === null) return setError("Enter the limit as a number, such as 2000.");
    const owed = type === "card" || negative;
    void submit(onSave({ id, name: name.trim(), type, last4: numbered && last4 ? last4 : null, opening: owed && paise ? -paise : paise, min: floor || null }));
  };

  return (
    <Sheet title={account ? "Edit account" : "New account"} onClose={onClose} action={<button className="text-button strong" onClick={save}>Save</button>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="kinds" role="group" aria-label="Type">
          {ACCOUNT_TYPES.map((t) => (
            <button type="button" key={t.value} aria-pressed={type === t.value} onClick={() => { setType(t.value); if (t.value === "cash" && !name) setName("Cash"); else if (type === "cash" && name === "Cash") setName(""); }}>
              <span className="disc"><AccountIcon type={t.value} size={24} /></span>{t.label}
            </button>
          ))}
        </div>
        {!account && !name && <div className="pills">{COMMON[type]!.map((n) => <button type="button" key={n} onClick={() => setName(n)}>{n}</button>)}</div>}
        <div className="fields">
          <label><span>Name</span><input placeholder="Required" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
          {numbered && <label><span>Last 4 digits</span><input inputMode="numeric" placeholder="Optional" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} /></label>}
          <label><span>{type === "card" ? (fresh ? "Owed now" : "Owed at start") : fresh ? "Balance now" : "Starting balance"}</span><input inputMode="decimal" placeholder="₹0" value={opening} onChange={(e) => setOpening(e.target.value)} /></label>
          {type !== "card" && <label><span>Don’t go below</span><input inputMode="decimal" placeholder="No limit" value={min} onChange={(e) => setMin(e.target.value)} /></label>}
          {type !== "card" && type !== "cash" && <label className="check"><span>Overdrawn</span><input type="checkbox" checked={negative} onChange={(e) => setNegative(e.target.checked)} /></label>}
        </div>
        <p className="form-hint">{fresh ? `Enter ${type === "card" ? "what you owe" : "it"} once. Tally updates it as you add entries.` : "The amount before your first entry here. Changing it changes the balance now."}</p>
        {type !== "card" && min.trim() !== "" && <p className="form-hint">Tally warns you before an expense takes this account under the limit.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {account && sure && <p className="form-hint">{used ? `This also deletes its ${used} ${used === 1 ? "entry" : "entries"}. It can’t be undone. Your other accounts keep their balances.` : "It has no entries."}</p>}
        {account && <button type="button" className="danger" onClick={() => { if (!sure) setSure(true); else if (!busy.current) void submit(onDelete(account)); }}>{sure ? `Yes, delete ${account.name}` : "Delete account"}</button>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

export function BudgetForm({ budget, onSave, onClose }: { budget: number | null; onSave: (paise: number | null) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(budget ? plain(budget) : "");
  const [error, setError] = useState("");
  const save = () => {
    const paise = toPaise(amount);
    if (!paise) return setError("Enter an amount, such as 25000.");
    onSave(paise);
  };
  return (
    <Sheet title="Monthly budget" onClose={onClose} action={<button className="text-button strong" onClick={save}>Save</button>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="fields"><label><span>Spend up to</span><input inputMode="decimal" placeholder="₹0" value={amount} onChange={(e) => setAmount(e.target.value)} /></label></div>
        <p className="form-hint">Covers everything you spend in a month, including rent and bills. Transfers don’t count.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {budget !== null && <button type="button" className="danger" onClick={() => onSave(null)}>Remove budget</button>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
