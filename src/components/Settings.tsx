"use client";

import { CaretRight, Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { changePasscode, checkNewPasscode, deleteProfile, loadSecurity, lockNow, provePasscodeNow, removePasskey, rename, replaceRecovery, setLockAfter, signOut, signOutOthers, type Security } from "@/lib/auth-actions";
import { applyTheme } from "@/lib/browser";
import { inr, showDate, toCsv } from "@/lib/calc";
import { accountTint } from "@/lib/notes";
import { addPasskey, canUsePasskey, faceName } from "@/lib/passkey";
import { ACCOUNT_TYPES, type Account, type Category, type Result, type Tx } from "@/lib/types";
import { CategoryList } from "./CategoryList";
import { AccountIcon, useCategories } from "./icons";
import { NotificationsPage } from "./Notifications";
import { NewPasscode, Passcode } from "./Passcode";
import { Push } from "./Push";
import { RecoveryCode } from "./RecoveryCode";

const LOCKS = [[0, "Straight away"], [60, "After 1 minute"], [300, "After 5 minutes"], [900, "After 15 minutes"]] as const;
const OFFLINE: Result = { ok: false, error: "Couldn't connect. Check your internet and try again." };
type Ask = { title: string; hint: string; run: (passcode: string) => Promise<Result> };
type Page = "name" | "accounts" | "categories" | "notifications" | "security" | "passcode" | "recovery" | "leave" | "delete" | "ask";

function Line({ label, value, onClick, danger }: { label: string; value?: ReactNode; onClick: () => void; danger?: boolean }) {
  return <li><button className={`row${danger ? " risky" : ""}`} onClick={onClick}>{label}<span className="row-end">{value}{!danger && <CaretRight size={15} weight="bold" aria-hidden />}</span></button></li>;
}

export function Settings({ name, lockAfter, accounts, txs, balance, budget, now, covered, onName, onLockAfter, onAccount, onBudget, onStatement, onBills, bills, onCategory, onOrder, start, say, onClose }: {
  name: string; lockAfter: number; accounts: Account[]; txs: Tx[]; balance: Map<string, number>; budget: number | null; now: string; covered: boolean;
  onName: (n: string) => void; onLockAfter: (s: number) => void; onAccount: (a: Account | null) => void; onBudget: () => void; onStatement: () => void; onBills: () => void; bills: number; onCategory: (c: Category | null, kind: Category["kind"]) => void; onOrder: (list: Category[]) => void; start: "categories" | "notifications" | null; say: (t: string) => void; onClose: () => void;
}) {
  const router = useRouter();
  const [pages, setPages] = useState<Page[]>(start ? [start] : []);
  const categories = useCategories();
  const [side, setSide] = useState<Category["kind"]>("spent");
  const [typed, setTyped] = useState(name);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? "auto");
  const [security, setSecurity] = useState<Security | null>(null);
  const [face, setFace] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState("");
  const push = (p: Page) => setPages((all) => [...all, p]);
  const pop = () => setPages((all) => all.slice(0, -1));

  /** Runs a server step; a locked session goes to the lock screen, other problems are shown. */
  const act = useCallback(async <T extends object>(work: () => Promise<Result<T>>) => {
    const r = await work().catch(() => OFFLINE as Result<T>);
    if (!r.ok && r.locked) router.refresh();
    else if (!r.ok && r.error) say(r.error);
    return r;
  }, [router, say]);
  const refresh = useCallback(async () => {
    const r = await act(loadSecurity);
    if (r.ok) setSecurity(r);
  }, [act]);
  useEffect(() => { void canUsePasskey().then((yes) => yes && setFace(faceName())); }, []);

  const askThen = (a: Ask) => { setAsk(a); push("ask"); };
  const exportCsv = async () => {
    const file = new File(["﻿" + toCsv(accounts, txs)], `tally-${now}.csv`, { type: "text/csv" });
    try {
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement("a"), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if ((e as Error).name !== "AbortError") say("Couldn't export. Please try again.");
    }
  };
  const saveName = async () => {
    const clean = typed.trim();
    if (!clean) return say("Enter a name.");
    if ((await act(() => rename(clean))).ok) { onName(clean); pop(); }
  };
  const others = security?.sessions.filter((s) => !s.here) ?? [];
  const when = (d: string) => (d === now ? "today" : showDate(d, { day: "numeric", month: "short", year: "numeric" }));

  const show: Record<Page, () => ReactNode> = {
    name: () => (
      <Push key="name" title="Your name" onBack={pop} side={<button className="text-button strong" onClick={saveName}>Save</button>}>
        <form onSubmit={(e) => { e.preventDefault(); void saveName(); }}><div className="fields"><label><span>Name</span><input autoComplete="given-name" maxLength={40} value={typed} onChange={(e) => setTyped(e.target.value)} /></label></div></form>
      </Push>
    ),
    accounts: () => (
      <Push key="accounts" title="Accounts and cards" onBack={pop} still={covered} side={<button className="round" aria-label="Add account" onClick={() => onAccount(null)}><Plus size={20} weight="bold" /></button>}>
        <ul className="group">
          {accounts.map((a, i) => {
            const b = balance.get(a.id) ?? 0;
            return (
              <li key={a.id} style={accountTint(i)}><button className="row" onClick={() => onAccount(a)}>
                <span className="mini"><AccountIcon type={a.type} size={18} /></span>
                <span className="entry"><b>{a.name}</b><small>{ACCOUNT_TYPES.find((t) => t.value === a.type)!.label}{a.last4 && `, ending ${a.last4}`}</small></span>
                <span className="sum">{a.type === "card" && b < 0 ? `${inr(-b)} owed` : inr(b)}</span>
              </button></li>
            );
          })}
        </ul>
        {!accounts.length && <p className="form-hint">No accounts yet. Tap + to add one.</p>}
      </Push>
    ),
    categories: () => (
      <Push key="categories" title="Categories" onBack={pop} still={covered} side={<button className="round" aria-label="Add category" onClick={() => onCategory(null, side)}><Plus size={20} weight="bold" /></button>}>
        <div className="segment" role="group" aria-label="Type">{(["spent", "received"] as const).map((k) => <button key={k} aria-pressed={side === k} onClick={() => setSide(k)}>{k === "spent" ? "Spending" : "Income"}</button>)}</div>
        <p className="form-hint">Drag to choose the order in quick add. Tap one to rename it{side === "spent" ? ", change its icon or set a budget" : " or change its icon"}.</p>
        <CategoryList key={side} categories={categories.filter((c) => c.kind === side)} onOpen={(c) => onCategory(c, side)} onOrder={onOrder} />
      </Push>
    ),
    notifications: () => <NotificationsPage key="notifications" act={act} say={say} onBack={pop} />,
    security: () => (
      <Push key="security" title="Security" onBack={pop} covered={pages.at(-1) !== "security"}>
        <ul className="group settings">
          <li><label className="row">Lock Tally<select value={lockAfter} onChange={async (e) => { const s = Number(e.target.value); if ((await act(() => setLockAfter(s))).ok) onLockAfter(s); }}>{LOCKS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select></label></li>
          <Line label="Change passcode" onClick={() => { setCurrent(""); push("passcode"); }} />
          <Line label="Get a new recovery code" onClick={() => askThen({ title: "Enter your passcode", hint: "Your old recovery code will stop working", run: async (p) => { const r = await replaceRecovery(p); if (r.ok) { setCode(r.recovery); setPages((all) => [...all.slice(0, -1), "recovery"]); } return r; } })} />
        </ul>
        <h2 className="group-title">Face ID and fingerprint</h2>
        <ul className="group settings">
          {security?.passkeys.map((p) => <Line key={p.id} label={`${p.device}, added ${when(p.added)}`} value="Remove" onClick={() => askThen({ title: "Enter your passcode", hint: `To remove sign-in from this ${p.device}`, run: async (c) => { const r = await removePasskey(p.id, c); if (r.ok) { pop(); void refresh(); } return r; } })} />)}
          {face ? <Line label={`Set up ${face}`} onClick={() => askThen({ title: "Enter your passcode", hint: `Then use ${face}`, run: async (c) => { const r = await addPasskey(c); if (r.ok) { pop(); say(`${face} is on`); void refresh(); } return r; } })} /> : <li className="row muted">Not available on this device or connection</li>}
        </ul>
        <h2 className="group-title">Signed-in devices</h2>
        <ul className="group settings">
          {security?.sessions.map((s) => <li key={s.id} className="row">{s.device}<span className="row-end">{s.here ? "This device" : `Used ${when(s.seen)}`}</span></li>)}
          {others.length > 0 && <Line danger label="Sign out other devices" onClick={async () => { if ((await act(signOutOthers)).ok) { say("Other devices signed out"); void refresh(); } }} />}
        </ul>
      </Push>
    ),
    passcode: () => (
      <Push key="passcode" title="Change passcode" onBack={pop}>
        {current ? (
          <NewPasscode title="New passcode" check={async (c) => (c === current ? { ok: false, error: "That’s your current passcode." } : checkNewPasscode(c))} onDone={async (c) => { const r = await changePasscode(current, c); if (r.ok) { pop(); say("Passcode changed"); } return r; }} />
        ) : (
          <Passcode title="Current passcode" onEnter={async (c) => { const r = await provePasscodeNow(c); if (r.ok) setCurrent(c); else if (r.locked) router.refresh(); return r; }} />
        )}
      </Push>
    ),
    recovery: () => (
      <Push key="recovery" title="Recovery code" onBack={() => { setCode(""); pop(); }}>
        <p className="form-hint">Keep this somewhere safe. It gets you back in if you lose your phone or forget your passcode, and it’s only shown once.</p>
        {code && <RecoveryCode code={code} />}
      </Push>
    ),
    ask: () => ask && (
      <Push key="ask" title="" onBack={pop}><Passcode title={ask.title} hint={ask.hint} onEnter={async (c) => { const r = await ask.run(c); if (!r.ok && r.locked) router.refresh(); return r; }} /></Push>
    ),
    leave: () => (
      <Push key="leave" title="Sign out" onBack={pop}>
        <p className="form-hint">Your data stays safe. To come back on this device you’ll need Face ID, if you turned it on, or your recovery code. Your passcode alone won’t be enough.</p>
        <button className="danger" onClick={async () => { if ((await act(signOut)).ok) router.refresh(); }}>Sign out</button>
      </Push>
    ),
    delete: () => (
      <Push key="delete" title="Delete profile" onBack={pop} covered={pages.at(-1) !== "delete"}>
        <p className="form-hint">This permanently deletes your profile, {accounts.length} {accounts.length === 1 ? "account" : "accounts"} and {txs.length} {txs.length === 1 ? "entry" : "entries"}. It can’t be undone. Export your entries first if you want a copy.</p>
        <button className="danger" onClick={() => askThen({ title: "Enter your passcode", hint: "To delete everything", run: async (c) => { const r = await deleteProfile(c); if (r.ok) router.refresh(); return r; } })}>Delete everything</button>
      </Push>
    ),
  };

  return (
    <>
      <Push title="Settings" onBack={onClose} covered={pages.length > 0} still={covered}>
        <button className="profile" onClick={() => { setTyped(name); push("name"); }}><span className="avatar">{[...name][0]?.toUpperCase()}</span><b>{name}</b><span className="row-end">Edit<CaretRight size={15} weight="bold" aria-hidden /></span></button>
        <ul className="group settings">
          <Line label="Accounts and cards" value={accounts.length} onClick={() => push("accounts")} />
          <Line label="Categories" value={categories.length} onClick={() => push("categories")} />
          <Line label="Bills" value={bills} onClick={onBills} />
          <Line label="Upload a statement" onClick={onStatement} />
          <Line label="Monthly budget" value={budget === null ? "Not set" : inr(budget)} onClick={onBudget} />
        </ul>
        <ul className="group settings">
          <Line label="Notifications" onClick={() => push("notifications")} />
          <Line label="Security" onClick={() => { void refresh(); push("security"); }} />
          <li><button className="row" onClick={async () => { if ((await act(lockNow)).ok) router.refresh(); }}>Lock now</button></li>
        </ul>
        <ul className="group settings">
          <li className="row">Theme<div className="segment" role="group" aria-label="Theme">{["auto", "light", "dark"].map((t) => <button key={t} aria-pressed={theme === t} onClick={() => { setTheme(t); applyTheme(t); }}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div></li>
          {txs.length > 0 && <Line label="Export all entries" onClick={exportCsv} />}
        </ul>
        <ul className="group settings">
          <Line label="Sign out" danger onClick={() => push("leave")} />
          <Line label="Delete profile" danger onClick={() => push("delete")} />
        </ul>
        <p className="version">Tally {process.env.NEXT_PUBLIC_VERSION}</p>
      </Push>
      {pages.map((p) => show[p]())}
    </>
  );
}
