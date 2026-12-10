"use client";

import { ArrowsLeftRight, CaretRight, ChartBar, FilePdf, Notebook, Plus, SunHorizon, Wallet, WarningCircle } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type UIEvent } from "react";
import { orderCategories, refreshMoney, removeAccount, removeCategory, removeTx, saveAccount, saveBudget, saveCategory, saveTx } from "@/lib/actions";
import { newId } from "@/lib/browser";
import { accountRisk, balances, budgetStatus, byCategory, findTransfers, fixedNames, inr, monthOf, newestFirst, shiftMonth, showDate, today, totals } from "@/lib/calc";
import { monthTint } from "@/lib/notes";
import type { Money } from "@/lib/db";
import type { Account, Category, Result, Tx } from "@/lib/types";
import { Dial } from "./Dial";
import { AccountForm, BudgetForm, TxForm } from "./Forms";
import { CategoryForm } from "./CategoryForm";
import { CategoriesContext, CategoryIcon, useCategories } from "./icons";
import { NoteCard } from "./NoteCard";
import { QuickAdd, type QuickEntry } from "./QuickAdd";
import { Rolling } from "./Rolling";
import { Saved, type Saving } from "./Saved";
import { Sheet } from "./Sheet";
import { Settings } from "./Settings";
import { StatementSheet } from "./StatementSheet";
import { TransfersSheet } from "./TransfersSheet";
import { TxList } from "./TxList";
import { useStayOpen } from "./useStayOpen";

const TABS = [
  { id: "today", label: "Today", Icon: SunHorizon },
  { id: "ledger", label: "Ledger", Icon: Notebook },
  { id: "insights", label: "Insights", Icon: ChartBar },
  { id: "accounts", label: "Accounts", Icon: Wallet },
] as const;
type Tab = (typeof TABS)[number]["id"];
type Open =
  | { kind: "add" }
  | { kind: "tx"; tx: Tx; isNew: boolean }
  | { kind: "account"; account: Account | null }
  | { kind: "card"; id: string }
  | { kind: "budget" }
  | { kind: "transfers" }
  | { kind: "edit-category"; category: Category | null; side: Category["kind"] }
  | { kind: "statement"; into?: string }
  | { kind: "category"; category: string; month: string }
  | null;
type Toast = { id: number; text: string; undo?: () => void } | null;
const OFFLINE: Extract<Result, { ok: false }> = { ok: false, error: "Couldn't save. Check your connection and try again." };

function Screen({ title, side, active, children }: { title: string; side?: ReactNode; active: boolean; children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  const onScroll = (e: UIEvent<HTMLElement>) => setScrolled(e.currentTarget.scrollTop > 44);
  return (
    <main className="screen" hidden={!active} onScroll={onScroll}>
      <div className={`navbar${scrolled ? " on" : ""}`} aria-hidden="true">{title}</div>
      <header className="large"><h1>{title}</h1><div className="side">{side}</div></header>
      {children}
    </main>
  );
}

export function App(props: { name: string; lockAfter: number; accounts: Account[]; txs: Tx[]; budget: number | null; categories: Category[]; dismissed: string[]; startDate: string; openAdd: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(props.name);
  const [lockAfter, setLockAfter] = useState(props.lockAfter);
  const [settings, setSettings] = useState<false | "root" | "categories">(false);
  const [categories, setCategories] = useState(props.categories);
  const [dismissed, setDismissed] = useState(props.dismissed);
  const [accounts, setAccounts] = useState(props.accounts);
  const [txs, setTxs] = useState(props.txs);
  const [budget, setBudget] = useState(props.budget);
  const [now, setNow] = useState(props.startDate);
  const [tab, setTab] = useState<Tab>("today");
  const [open, setOpen] = useState<Open>(props.openAdd && props.accounts.length ? { kind: "add" } : null);
  const [saving, setSaving] = useState<Saving | null>(null);
  const afterSave = useRef<() => void>(undefined);
  const [toast, setToast] = useState<Toast>(null);
  const toastId = useRef(0);

  function take(m: Money) {
    setAccounts(m.accounts);
    setTxs(m.txs);
    setBudget(m.budget);
    setCategories(m.categories);
    setDismissed(m.dismissed);
  }
  // Coming back to the app: move to the right day, and pick up changes made on another device.
  const pending = useRef(0);
  const covered = useStayOpen(lockAfter, async () => {
    setNow(today());
    const r = pending.current ? null : await refreshMoney().catch(() => null);
    if (!r?.ok || pending.current) return;
    take(r);
  });
  /** Every save goes through here, so a locked session shows the lock screen instead of an error. */
  async function send<T extends object>(work: () => Promise<Result<T>>): Promise<Result<T>> {
    pending.current++;
    const r = await work().catch(() => OFFLINE as Result<T>);
    pending.current--;
    if (!r.ok && r.locked) router.refresh();
    return r;
  }

  const say = useCallback((text: string, undo?: () => void) => setToast({ id: ++toastId.current, text, undo }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 6000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const fixed = useMemo(() => fixedNames(categories), [categories]);
  const pairs = useMemo(() => findTransfers(txs, dismissed), [txs, dismissed]);
  const sorted = useMemo(() => [...txs].sort(newestFirst), [txs]);
  const balance = useMemo(() => balances(accounts, txs), [accounts, txs]);
  const close = useCallback(() => setOpen(null), []);

  // Every change shows at once and is put back if the server refuses it.
  async function putTx(tx: Tx, message: string | null, undo?: () => void) {
    const before = txs.find((t) => t.id === tx.id);
    setTxs((all) => [...all.filter((t) => t.id !== tx.id), tx]);
    if (message) say(message, undo);
    const r = await send(() => saveTx(tx));
    if (!r.ok) {
      setTxs((all) => [...all.filter((t) => t.id !== tx.id), ...(before ? [before] : [])]);
      say(r.error);
    }
    return r.ok;
  }
  async function dropTx(tx: Tx, message: string, undo?: () => void) {
    setTxs((all) => all.filter((t) => t.id !== tx.id));
    say(message, undo);
    const r = await send(() => removeTx(tx.id));
    if (!r.ok) {
      setTxs((all) => [...all.filter((t) => t.id !== tx.id), tx]);
      say(r.error);
    }
  }
  async function quickSave(e: QuickEntry, from: { x: number; y: number }) {
    if (saving) return;
    const tx: Tx = { ...e, toAccountId: null, createdAt: new Date().toISOString() };
    const app = document.querySelector(".app")!.getBoundingClientRect();
    const show = { amount: e.amount, line: `${e.category}, ${accounts.find((a) => a.id === e.accountId)?.name}`, x: from.x - app.left, y: from.y - app.top };
    const paid = accounts.find((a) => a.id === e.accountId);
    const left = (balance.get(e.accountId) ?? 0) - e.amount;
    const over = budget !== null && monthOf(e.date) === monthOf(now) && e.kind === "spent" ? budgetStatus([...txs, tx], budget, now, fixed) : null;
    const limited = categories.find((c) => c.kind === "spent" && c.name === e.category && c.budget !== null);
    const inCategory = limited && e.kind === "spent" && monthOf(e.date) === monthOf(now) ? budgetStatus([...txs, tx].filter((t) => t.category === e.category), limited.budget!, now, []) : null;
    const breach = e.kind !== "spent" ? null
      : paid && paid.min !== null && left < paid.min ? `${paid.name} is now ${inr(paid.min - left)} under your limit`
      : over && over.left < 0 ? `You’re now ${inr(-over.left)} over this month’s budget`
      : inCategory && inCategory.left < 0 ? `${e.category} is now ${inr(-inCategory.left)} over its budget` : null;
    setToast(null);
    setSaving({ ...show, state: "saving" });
    // The sheet stays underneath, so nothing typed is lost if saving fails.
    const [ok] = await Promise.all([putTx(tx, null), new Promise((r) => setTimeout(r, 380))]);
    if (!ok) return setSaving(null);
    close();
    afterSave.current = () => say(breach ?? `${inr(e.amount)} ${e.kind === "spent" ? "spent on" : "received as"} ${e.category}`, () => void dropTx(tx, "Entry removed"));
    setSaving({ ...show, state: "saved" });
  }
  const finishSave = () => {
    setSaving(null);
    afterSave.current?.();
    afterSave.current = undefined;
  };
  async function putAccount(a: Account) {
    const r = await send(() => saveAccount(a));
    if (r.ok) {
      setAccounts((all) => (all.some((x) => x.id === a.id) ? all.map((x) => (x.id === a.id ? a : x)) : [...all, a]));
      close();
    }
    return r;
  }
  async function dropAccount(a: Account) {
    const r = await send(() => removeAccount(a.id));
    if (r.ok) {
      setAccounts((all) => all.filter((x) => x.id !== a.id));
      close();
    }
    return r;
  }
  async function putCategory(work: () => Promise<Result<{ money: Money }>>): Promise<Result> {
    const r = await send(work);
    if (r.ok) {
      take(r.money);
      close();
    }
    return r;
  }
  async function putOrder(list: Category[]) {
    const before = categories;
    setCategories([...list, ...categories.filter((c) => c.kind !== list[0].kind)]);
    const r = await send(() => orderCategories(list.map((c) => c.id)));
    if (r.ok) return;
    setCategories(before);
    say(r.error);
  }
  async function putBudget(value: number | null) {
    const r = await send(() => saveBudget(value));
    if (!r.ok) return say(r.error);
    setBudget(value);
    close();
  }

  const deleteTx = (t: Tx) => void dropTx(t, `${inr(t.amount)} entry deleted`, () => void putTx(t, "Entry restored"));
  const lastUsed = [...txs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find((t) => t.kind !== "transfer")?.accountId ?? accounts[0]?.id;
  const openTx = (tx: Tx) => setOpen({ kind: "tx", tx, isNew: false });
  const newTransfer = () =>
    setOpen({ kind: "tx", isNew: true, tx: { id: newId(), kind: "transfer", amount: 0, accountId: lastUsed, toAccountId: null, category: null, note: null, date: today(), createdAt: new Date().toISOString() } });

  const welcome = !accounts.length && (
    <div className="empty">
      <h2>Start with an account</h2>
      <p>Add a bank, card, wallet or cash. You only need its name and current balance.</p>
      <button className="primary" onClick={() => setOpen({ kind: "account", account: null })}>Add account</button>
    </div>
  );

  const opened = open?.kind === "card" ? accounts.find((a) => a.id === open.id) : undefined;
  const openedTxs = opened ? sorted.filter((t) => t.accountId === opened.id || t.toAccountId === opened.id) : [];
  const me = <button className="avatar" aria-label="Settings" onClick={() => setSettings("root")}>{[...name][0]?.toUpperCase()}</button>;
  const list = { accounts, now, onOpen: openTx, onDelete: deleteTx };
  const tabIndex = TABS.findIndex((t) => t.id === tab);

  return (
    <CategoriesContext value={categories}>
    <div className={`app${open ? " behind" : ""}`} style={monthTint(now)}>
      <div className="stage" inert={open !== null || settings !== false}>
        <Screen title={showDate(now, { month: "long" })} side={<><p>{showDate(now, { weekday: "short", day: "numeric", month: "short" })}</p>{me}</>} active={tab === "today"}>
          {welcome || <Today fixed={fixed} transfers={pairs.length} onTransfers={() => setOpen({ kind: "transfers" })} onInsights={() => setTab("insights")} balance={balance} onAccount={(id) => setOpen({ kind: "card", id })} txs={sorted} budget={budget} list={list} onBudget={() => setOpen({ kind: "budget" })} onAll={() => setTab("ledger")} />}
        </Screen>
        <Screen title="Ledger" side={me} active={tab === "ledger"}>
          {welcome || <Ledger txs={sorted} list={list} />}
        </Screen>
        <Screen title="Insights" side={me} active={tab === "insights"}>
          {welcome || <Insights onEdit={() => setSettings("categories")} txs={sorted} now={now} onCategory={(category, month) => setOpen({ kind: "category", category, month })} />}
        </Screen>
        <Screen title="Accounts" active={tab === "accounts"} side={<>{accounts.length > 0 && <button className="round" aria-label="Add account" onClick={() => setOpen({ kind: "account", account: null })}><Plus size={20} weight="bold" /></button>}{me}</>}>
          {welcome}
          <Accounts accounts={accounts} balance={balance} onCard={(id) => setOpen({ kind: "card", id })} onTransfer={newTransfer} onStatement={() => setOpen({ kind: "statement" })} />
        </Screen>

        <nav className="dock" aria-label="Main">
          <div className="tabs">
            <span className="tab-pill" style={{ transform: `translateX(${tabIndex * 100}%)` }} />
            {TABS.map(({ id, label, Icon }) => (
              <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
                <Icon size={25} weight={tab === id ? "fill" : "regular"} aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <button className="add" aria-label="New entry" onClick={() => setOpen(accounts.length ? { kind: "add" } : { kind: "account", account: null })}><Plus size={27} weight="bold" aria-hidden /></button>
        </nav>
      </div>

      {settings && (
        <Settings start={settings === "categories" ? "categories" : null} onCategory={(category, side) => setOpen({ kind: "edit-category", category, side })} onOrder={putOrder} name={name} lockAfter={lockAfter} accounts={accounts} txs={txs} balance={balance} budget={budget} now={now} covered={open !== null}
          onName={setName} onLockAfter={setLockAfter} onAccount={(account) => setOpen({ kind: "account", account })} onBudget={() => setOpen({ kind: "budget" })} onStatement={() => setOpen({ kind: "statement" })} say={say} onClose={() => setSettings(false)} />
      )}
      {open?.kind === "add" && <QuickAdd accounts={accounts} balance={balance} now={now} lastAccountId={lastUsed} onSave={quickSave} onTransfer={newTransfer} onClose={close} />}
      {open?.kind === "tx" && (
        <TxForm key={open.tx.id} tx={open.tx} isNew={open.isNew} accounts={accounts} onClose={close}
          onSave={(t) => { close(); void putTx(t, open.isNew ? "Transfer saved" : "Entry updated"); }}
          onDelete={(t) => { close(); deleteTx(t); }} />
      )}
      {open?.kind === "account" && <AccountForm account={open.account} fresh={!txs.some((t) => t.accountId === open.account?.id || t.toAccountId === open.account?.id)} onSave={putAccount} onDelete={dropAccount} onClose={close} />}
      {open?.kind === "statement" && (
        <StatementSheet accounts={accounts} txs={txs} into={open.into} onClose={close} onLocked={() => router.refresh()} onMoney={take} onTransfers={{ count: pairs.length, open: () => setOpen({ kind: "transfers" }) }} />
      )}
      {open?.kind === "transfers" && <TransfersSheet pairs={pairs} accounts={accounts} send={send} onMoney={take} onClose={close} />}
      {open?.kind === "edit-category" && (
        <CategoryForm category={open.category} kind={open.side} used={txs.filter((t) => t.kind === open.side && t.category === open.category?.name).length} onClose={close}
          onSave={(c) => putCategory(() => saveCategory(c))} onDelete={(c) => putCategory(() => removeCategory(c.id))} />
      )}
      {open?.kind === "budget" && <BudgetForm budget={budget} onSave={putBudget} onClose={close} />}
      {open?.kind === "card" && opened && (
        <Sheet key={opened.id} title={opened.name} onClose={close} action={<button className="text-button" onClick={() => setOpen({ kind: "account", account: opened })}>Edit</button>}>
          <NoteCard account={opened} index={accounts.indexOf(opened)} balance={balance.get(opened.id) ?? 0} />
          {opened.type === "bank" && <button className="wide spaced" onClick={() => setOpen({ kind: "statement", into: opened.id })}><FilePdf size={20} weight="fill" aria-hidden />Upload statement</button>}
          <TxList {...list} txs={openedTxs.slice(0, 60)} />
          {!openedTxs.length && <p className="quiet">No entries in this account yet.</p>}
        </Sheet>
      )}
      {open?.kind === "category" && (
        <Sheet title={open.category} onClose={close}>
          <p className="sheet-note">{showDate(open.month, { month: "long", year: "numeric" })}</p>
          <TxList {...list} txs={sorted.filter((t) => t.kind === "spent" && (t.category ?? "Other") === open.category && monthOf(t.date) === open.month)} />
        </Sheet>
      )}

      {saving && <Saved saving={saving} onDone={finishSave} />}
      {covered && <div className="curtain"><button className="link" onClick={() => location.reload()}>Open Tally</button></div>}
      <div className="toast-area" role="status">
        {toast && (
          <div className="toast" key={toast.id}>
            <span>{toast.text}</span>
            {toast.undo && <button onClick={() => { const u = toast.undo!; setToast(null); u(); }}>Undo</button>}
          </div>
        )}
      </div>
    </div>
    </CategoriesContext>
  );
}

type ListProps = { accounts: Account[]; now: string; onOpen: (t: Tx) => void; onDelete: (t: Tx) => void };

function Today({ txs, balance, budget, list, fixed, transfers, onTransfers, onInsights, onAccount, onBudget, onAll }: { fixed: string[]; transfers: number; onTransfers: () => void; onInsights: () => void; balance: Map<string, number>; onAccount: (id: string) => void; txs: Tx[]; budget: number | null; list: ListProps; onBudget: () => void; onAll: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { now } = list;
  const day = picked && monthOf(picked) === monthOf(now) && picked <= now ? picked : null;
  const shown = day ? txs.filter((t) => t.date === day) : txs.slice(0, 8);
  return (
    <>
      <Dial txs={txs} now={now} selected={day} onSelect={setPicked} />
      {!day && <Risks txs={txs} list={list} fixed={fixed} balance={balance} onAccount={onAccount} onInsights={onInsights} />}
      {!day && transfers > 0 && <button className="risk calm" onClick={onTransfers}><ArrowsLeftRight size={24} weight="bold" aria-hidden /><span><b>{transfers === 1 ? "Is this a transfer?" : `Are these ${transfers} transfers?`}</b>Money you move between your own accounts isn’t spending.</span></button>}
      {!day && <Budget fixed={fixed} txs={txs} budget={budget} now={now} onOpen={onBudget} />}
      {shown.length > 0 && <TxList {...list} txs={shown} />}
      {!shown.length && <p className="quiet centre">{day ? "Nothing recorded this day." : "Tap + to add your first entry."}</p>}
      {day ? <button className="link" onClick={() => setPicked(null)}>Back to the whole month</button> : txs.length > 8 && <button className="link" onClick={onAll}>See all entries</button>}
    </>
  );
}

function Risks({ txs, list, fixed, balance, onAccount, onInsights }: { fixed: string[]; onInsights: () => void; txs: Tx[]; list: ListProps; balance: Map<string, number>; onAccount: (id: string) => void }) {
  const categories = useCategories();
  const tight = categories.flatMap((c) => {
    if (c.budget === null || c.kind !== "spent") return [];
    const s = budgetStatus(txs.filter((t) => t.category === c.name), c.budget, list.now, c.fixed ? [c.name] : []);
    return s.left < 0 || s.runsOut ? [{ c, s }] : [];
  }).sort((a, b) => a.s.left - b.s.left);
  const low = list.accounts.map((a) => {
    const r = accountRisk(a, balance.get(a.id) ?? 0, txs, list.now, fixed);
    return r && (
      <button key={a.id} className="risk" onClick={() => onAccount(a.id)}>
        <WarningCircle size={26} weight="fill" aria-hidden />
        <span>{"below" in r ? <><b>{a.name} is {inr(r.below)} under your limit</b>You wanted to keep at least {inr(a.min!)} in it.</> : <><b>{a.name} may go under {inr(a.min!)}</b>At this pace, around {showDate(r.on, { day: "numeric", month: "long" })}.</>}</span>
      </button>
    );
  });
  return (
    <>
      {low}
      {tight.length > 0 && (
        <button className="risk" onClick={onInsights}>
          <WarningCircle size={26} weight="fill" aria-hidden />
          <span>
            <b>{tight[0].s.left < 0 ? `${tight[0].c.name} is ${inr(-tight[0].s.left)} over its budget` : `${tight[0].c.name} may run out on ${showDate(tight[0].s.runsOut!, { day: "numeric", month: "long" })}`}</b>
            {tight.length > 1 ? `Also close: ${tight.slice(1, 4).map((t) => t.c.name).join(", ")}.` : `Its budget is ${inr(tight[0].c.budget!)} a month.`}
          </span>
        </button>
      )}
    </>
  );
}

function Budget({ fixed, txs, budget, now, onOpen }: { fixed: string[]; txs: Tx[]; budget: number | null; now: string; onOpen: () => void }) {
  if (budget === null) return <button className="budget bare" onClick={onOpen}><b>Set a monthly budget</b><CaretRight size={16} weight="bold" aria-hidden /></button>;
  const s = budgetStatus(txs, budget, now, fixed);
  const warn = s.left <= 0 || s.runsOut !== null;
  const line = s.left < 0 ? `You’ve passed your ${inr(budget)} budget.`
    : s.left === 0 ? `You’ve used all of your ${inr(budget)} budget.`
    : s.runsOut ? `At this pace it runs out on ${showDate(s.runsOut, { day: "numeric", month: "long" })}.`
    : `${s.daysLeft === 1 ? "Last day of the month" : `About ${inr(s.perDay)} a day for ${s.daysLeft} days`}.`;
  return (
    <button className={`budget${warn ? " warn" : ""}`} onClick={onOpen}>
      <span className="budget-top"><b>{s.left < 0 ? `${inr(-s.left)} over` : `${inr(s.left)} left`}</b><span>of {inr(budget)}</span></span>
      <span className="meter"><i style={{ width: `${Math.min(100, (s.spent / budget) * 100)}%` }} /></span>
      <span className="budget-line">{line}</span>
    </button>
  );
}

function Ledger({ txs, list }: { txs: Tx[]; list: ListProps }) {
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState<string | null>(null);
  const [shown, setShown] = useState(2);
  const { accounts } = list;
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  const q = query.trim().toLowerCase();
  const digits = q.replace(/[₹,\s]/g, "");
  const found = txs.filter((t) => {
    if (account && t.accountId !== account && t.toAccountId !== account) return false;
    if (!q) return true;
    const words = [t.note, t.category, t.kind, name.get(t.accountId), name.get(t.toAccountId ?? "")].join(" ").toLowerCase();
    return words.includes(q) || (/^[\d.]+$/.test(digits) && String(t.amount / 100).startsWith(digits));
  });
  const months = [...new Set(found.map((t) => monthOf(t.date)))];
  return (
    <>
      <input className="search" type="search" placeholder="Search" aria-label="Search by name, category or amount" value={query} onChange={(e) => setQuery(e.target.value)} />
      {accounts.length > 1 && (
        <div className="pills filter" role="group" aria-label="Filter by account">
          <button aria-pressed={!account} onClick={() => setAccount(null)}>All</button>
          {accounts.map((a) => <button key={a.id} aria-pressed={account === a.id} onClick={() => setAccount(a.id)}>{a.name}</button>)}
        </div>
      )}
      {months.slice(0, shown).map((m) => {
        const items = found.filter((t) => monthOf(t.date) === m);
        return (
          <section key={m} style={monthTint(m)}>
            <div className="month-head"><h2>{showDate(m, { month: "long", year: m.slice(0, 4) === list.now.slice(0, 4) ? undefined : "numeric" })}</h2><span>{inr(totals(items).spent)}</span></div>
            <TxList {...list} txs={items} />
          </section>
        );
      })}
      {months.length > shown && <button className="link" onClick={() => setShown(shown + 2)}>Show earlier months</button>}
      {!found.length && <p className="quiet centre">{txs.length ? "No entries match." : "Entries you add will appear here."}</p>}
    </>
  );
}

function Insights({ txs, now, onCategory, onEdit }: { onEdit: () => void; txs: Tx[]; now: string; onCategory: (c: string, month: string) => void }) {
  const current = monthOf(now);
  const [picked, setPicked] = useState(current);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(current, i - 5));
  const month = months.includes(picked) ? picked : current;
  const spent = months.map((m) => totals(txs.filter((t) => monthOf(t.date) === m)).spent);
  const tallest = Math.max(1, ...spent);
  const t = totals(txs.filter((x) => monthOf(x.date) === month));
  const day = Number(now.slice(8));
  const rows = byCategory(txs, month, month === current ? day : 31);
  const top = Math.max(1, ...rows.flatMap((r) => [r.now, r.before]));
  const limits = new Map(useCategories().flatMap((c) => (c.kind === "spent" && c.budget !== null ? [[c.name, c.budget] as const] : [])));
  const prev = shiftMonth(month, -1);
  const before = month === current ? `${day > 1 ? "1–" : ""}${day} ${showDate(prev, { month: "short" })}` : showDate(prev, { month: "long" });
  return (
    <div style={monthTint(month)} className="tinted">
      <p className="figure-label">Spent in {showDate(month, { month: "long" })}</p>
      <p className="figure"><Rolling text={inr(Math.round(t.spent / 100) * 100)} /></p>
      <div className="months" role="group" aria-label="Month">
        {months.map((m, i) => (
          <button key={m} style={monthTint(m)} aria-pressed={m === month} aria-label={`${showDate(m, { month: "long" })}, ${inr(spent[i])} spent`} onClick={() => setPicked(m)}>
            <span><i style={{ height: spent[i] ? `${Math.max(3, (spent[i] / tallest) * 100)}%` : 2 }} /></span>
            {showDate(m, { month: "short" })}
          </button>
        ))}
      </div>
      <dl className="group sums">
        <div><dt>Received</dt><dd>{inr(t.received)}</dd></div>
        <div><dt>{t.received >= t.spent ? "Kept" : "Short by"}</dt><dd>{inr(Math.abs(t.received - t.spent))}</dd></div>
      </dl>
      <div className="month-head"><h2>Where it went</h2><span className="key"><i />{before}</span></div>
      {rows.length ? (
        <ul className="group bars">
          {rows.map((r) => (
            <li key={r.category}>
              <button className="row" disabled={!r.now} onClick={() => onCategory(r.category, month)} aria-label={`${r.category}, ${inr(r.now)}. ${before}: ${inr(r.before)}`}>
                <span className="disc"><CategoryIcon name={r.category} kind="spent" size={20} /></span>
                <span className="bar-body">
                  <span className="bar-text"><b>{r.category}</b><span>{inr(r.now)}</span></span>
                  <span className="bar"><i style={{ width: `${(r.now / top) * 100}%` }} />{r.before > 0 && <em style={{ left: `${(r.before / top) * 100}%` }} />}</span>
                  {limits.has(r.category) && <small className={r.now > limits.get(r.category)! ? "over" : undefined}>{r.now > limits.get(r.category)! ? `${inr(r.now - limits.get(r.category)!)} over` : `${inr(limits.get(r.category)! - r.now)} left`} of {inr(limits.get(r.category)!)}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="quiet">No spending this month.</p>}
      <button className="link" onClick={onEdit}>Edit categories and budgets</button>
    </div>
  );
}

function Accounts({ accounts, balance, onCard, onTransfer, onStatement }: { onStatement: () => void; accounts: Account[]; balance: Map<string, number>; onCard: (id: string) => void; onTransfer: () => void }) {
  if (!accounts.length) return null;
  const total = [...balance.values()].reduce((a, b) => a + b, 0);
  return (
    <>
      <p className="figure-label">In total</p>
      <p className="figure"><Rolling text={inr(Math.round(total / 100) * 100)} /></p>
      <ul className="stack">
        {accounts.map((a, i) => <li key={a.id}><button onClick={() => onCard(a.id)}><NoteCard account={a} index={i} balance={balance.get(a.id) ?? 0} /></button></li>)}
      </ul>
      <button className="wide spaced" onClick={onStatement}><FilePdf size={20} weight="fill" aria-hidden />Upload statement</button>
      {accounts.length > 1 && <button className="wide" onClick={onTransfer}><ArrowsLeftRight size={20} weight="bold" aria-hidden />Transfer between accounts</button>}
    </>
  );
}
