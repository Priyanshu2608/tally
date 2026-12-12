"use client";

import { ArrowsLeftRight, Bell, CaretDown, CaretRight, ChartBar, ChatCircleText, FilePdf, Notebook, Plus, Receipt, SunHorizon, Wallet, WarningCircle, X } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type UIEvent } from "react";
import { findBills, nextDue, occurrence, shortfalls, stillToCome, whenDue, type Due } from "@/lib/bills";
import { markQuiet, notABill, orderCategories, refreshMoney, removeAccount, removeBill, removeCategory, removeTx, saveAccount, saveBill, saveBudget, saveCategory, saveTx } from "@/lib/actions";
import { isOutdated, newId } from "@/lib/browser";
import { accountRisk, balances, budgetStatus, byCategory, daysIn, findTransfers, fixedNames, inr, monthOf, newestFirst, shiftMonth, showDate, streak, today, totals, usuals, type Usual } from "@/lib/calc";
import { haptic } from "@/lib/haptics";
import { pushSupport } from "@/lib/push-client";
import { monthTint } from "@/lib/notes";
import type { Money } from "@/lib/db";
import { OTHER, type Account, type Bill, type Category, type Result, type Tx } from "@/lib/types";
import { Dial } from "./Dial";
import { AccountForm, BudgetForm, TxForm } from "./Forms";
import { BillForm } from "./BillForm";
import { BillsBody, DueRow } from "./Bills";
import { PaceChart, PatternList, WeekdayChart } from "./InsightsExtra";
import { pace, patterns, weekdaySpend } from "@/lib/patterns";
import { PaidSheet } from "./PaidSheet";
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
import { Glance } from "./Glance";
import { TodayCard } from "./TodayCard";
import { Avatar } from "./Avatar";
import { BirthdayCard } from "./BirthdayCard";
import { firstName, greeting, type Profile, type Role } from "@/lib/profile";
import { LedgerDays, TxList } from "./TxList";
import { useStayOpen } from "./useStayOpen";
import { Tick } from "./Tick";
import { mountTick } from "@/lib/haptics";

const TABS = [
  { id: "today", label: "Today", Icon: SunHorizon },
  { id: "ledger", label: "Ledger", Icon: Notebook },
  { id: "bills", label: "Bills", Icon: Receipt },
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
  | { kind: "bill"; bill: Bill; isNew: boolean }
  | { kind: "paid"; due: Due }
  | { kind: "edit-category"; category: Category | null; side: Category["kind"] }
  | { kind: "statement"; into?: string }
  | { kind: "category"; category: string; month: string }
  | null;
type Toast = { id: number; text: string; undo?: () => void; label?: string } | null;
const OFFLINE: Extract<Result, { ok: false }> = { ok: false, error: "Couldn't save. Check your connection and try again." };

function Screen({ title, side, active, dir = 0, bar, kicker, sub, children }: { title: ReactNode; side?: ReactNode; active: boolean; dir?: number; bar?: string; kicker?: ReactNode; sub?: ReactNode; children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  const onScroll = (e: UIEvent<HTMLElement>) => setScrolled(e.currentTarget.scrollTop > 44);
  return (
    <main className={`screen${dir > 0 ? " from-right" : dir < 0 ? " from-left" : ""}`} hidden={!active} onScroll={onScroll}>
      <div className={`navbar${scrolled ? " on" : ""}`} aria-hidden="true">{bar ?? title}</div>
      <header className="large">{kicker ? <div className="titles"><p className="kicker">{kicker}</p><h1>{title}</h1></div> : <h1>{title}</h1>}<div className="side">{side}</div></header>
      {sub}
      {children}
    </main>
  );
}

export function App(props: { name: string; lockAfter: number; accounts: Account[]; txs: Tx[]; budget: number | null; categories: Category[]; dismissed: string[]; bills: Bill[]; notBills: string[]; quiet: string[]; avatar: string | null; role: Role | null; birthday: string | null; startDate: string; opening: string | null }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>({ name: props.name, avatar: props.avatar, role: props.role, birthday: props.birthday });
  const { name } = profile;
  const [lockAfter, setLockAfter] = useState(props.lockAfter);
  const [settings, setSettings] = useState<false | "root" | "categories" | "notifications" | "feedback">(false);
  const [categories, setCategories] = useState(props.categories);
  const [dismissed, setDismissed] = useState(props.dismissed);
  const [bills, setBills] = useState(props.bills);
  const [notBills, setNotBills] = useState(props.notBills);
  const [quiet, setQuiet] = useState(props.quiet);
  const [accounts, setAccounts] = useState(props.accounts);
  const [txs, setTxs] = useState(props.txs);
  const [budget, setBudget] = useState(props.budget);
  const [now, setNow] = useState(props.startDate);
  const [tab, setTab] = useState<Tab>(props.opening === "bills" ? "bills" : "today");
  const [dir, setDir] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const hour = useIndiaHour();
  const [open, setOpen] = useState<Open>(props.accounts.length && props.opening === "add" ? { kind: "add" } : props.opening === "statement" ? { kind: "statement" } : null);
  const [saving, setSaving] = useState<Saving | null>(null);
  const afterSave = useRef<() => void>(undefined);
  const [toast, setToast] = useState<Toast>(null);
  const toastId = useRef(0);

  const pending = useRef(0);
  const behind = useRef(false);
  function take(m: Money) {
    // This answer may have been written before something still being saved, so it is checked again afterwards.
    if (pending.current) behind.current = true;
    setAccounts(m.accounts);
    setTxs(m.txs);
    setBudget(m.budget);
    setCategories(m.categories);
    setDismissed(m.dismissed);
    setBills(m.bills);
    setNotBills(m.notBills);
    setQuiet(m.quiet);
  }
  // Coming back to the app: move to the right day, and pick up changes made on another device.
  const covered = useStayOpen(lockAfter, async () => {
    setNow(today());
    const r = pending.current ? null : await refreshMoney().catch(() => null);
    if (!r?.ok || pending.current) return;
    take(r);
  });
  /** Every save goes through here, so a locked session shows the lock screen instead of an error. */
  async function send<T extends object>(work: () => Promise<Result<T>>): Promise<Result<T>> {
    pending.current++;
    let outdated = false;
    const r = await work().catch((e) => {
      outdated = isOutdated(e);
      return { ok: false, error: outdated ? "Tally has been updated. Reload to carry on." : OFFLINE.error } as Result<T>;
    });
    pending.current--;
    // Said a moment later, so it replaces the caller's own message and keeps its button.
    if (outdated) setTimeout(() => setToast({ id: ++toastId.current, text: "Tally has been updated. Reload to carry on.", undo: () => location.reload(), label: "Reload" }));
    if (!pending.current && behind.current) {
      behind.current = false;
      void refreshMoney().then((m) => { if (m.ok) take(m); }).catch(() => null);
    }
    if (!r.ok && r.locked) router.refresh();
    return r;
  }

  useEffect(mountTick, []);

  // The address has done its job. Left in place, it would reopen the same screen after every unlock.
  useEffect(() => { if (location.search) history.replaceState(null, "", "/"); }, []);

  // A notification tapped while the app is already open.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const go = (e: MessageEvent) => {
      const to = (e.data as { open?: string } | null)?.open;
      if (!to) return;
      setSettings(false);
      setTab(to === "bills" ? "bills" : "today");
      setOpen(to === "add" ? { kind: "add" } : to === "statement" ? { kind: "statement" } : null);
    };
    navigator.serviceWorker.addEventListener("message", go);
    return () => navigator.serviceWorker.removeEventListener("message", go);
  }, []);

  const say = useCallback((text: string, undo?: () => void) => setToast({ id: ++toastId.current, text, undo }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 6000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const fixed = useMemo(() => fixedNames(categories), [categories]);
  const pairs = useMemo(() => findTransfers(txs, dismissed), [txs, dismissed]);
  const dues = useMemo(() => bills.map((b) => nextDue(b, txs, now)).sort((a, b) => a.date.localeCompare(b.date)), [bills, txs, now]);
  const found = useMemo(() => findBills(txs, bills, notBills, now), [txs, bills, notBills, now]);
  const toCome = useMemo(() => stillToCome(dues, now), [dues, now]);
  const sorted = useMemo(() => [...txs].sort(newestFirst), [txs]);
  const balance = useMemo(() => balances(accounts, txs), [accounts, txs]);
  const close = useCallback(() => setOpen(null), []);
  const run = useMemo(() => streak(txs, quiet, now), [txs, quiet, now]);
  const usual = useMemo(() => usuals(txs, now, fixed), [txs, now, fixed]);
  const quietToday = quiet.includes(now);
  const go = (to: Tab) => {
    if (to === tab) return;
    haptic();
    setDir(TABS.findIndex((t) => t.id === to) > TABS.findIndex((t) => t.id === tab) ? 1 : -1);
    setTab(to);
  };
  async function putQuiet(on: boolean) {
    const day = now;
    haptic(on);
    setQuiet((all) => (on ? [...all.filter((d) => d !== day), day] : all.filter((d) => d !== day)));
    const r = await send(() => markQuiet(day, on));
    if (!r.ok) {
      setQuiet((all) => (on ? all.filter((d) => d !== day) : [...all, day]));
      say(r.error);
    }
  }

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
    // The first tally of the day extends the streak, which is worth saying out loud.
    const after = run.today ? null : run.days + 1;
    const extra = after === null ? undefined : !txs.length ? "Your first tally" : after > 1 ? `${after} days in a row` : undefined;
    const show = { amount: e.amount, line: `${e.category}, ${accounts.find((a) => a.id === e.accountId)?.name}`, extra, x: from.x - app.left, y: from.y - app.top };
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
    haptic(true);
    afterSave.current = () => say(breach ?? `${inr(e.amount)} ${e.kind === "spent" ? "spent on" : "received as"} ${e.category}`, () => void dropTx(tx, "Tally removed"));
    setSaving({ ...show, state: "saved" });
  }
  const again = (u: Usual, from: { x: number; y: number }) => {
    haptic();
    void quickSave({ id: newId(), kind: "spent", amount: u.amount, accountId: u.accountId, category: u.category, date: now, note: u.note }, from);
  };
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
  async function dropAccount(a: Account): Promise<Result> {
    const r = await send(() => removeAccount(a.id));
    if (r.ok) {
      take(r.money);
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
  const putBill = putCategory;
  const newBill = (p: Partial<Bill> = {}): Bill => ({ id: newId(), name: "", amount: 0, every: "month", due: now, category: categories.find((c) => c.name === "Bills" && c.kind === "spent")?.name ?? OTHER, accountId: null, match: null, settled: null, settledOn: null, ...p });
  const repeat = (t: Tx) => setOpen({ kind: "bill", isNew: true, bill: newBill({ name: t.note ?? t.category ?? "", amount: t.amount, due: occurrence(t.date, "month", 1), category: t.category ?? OTHER, accountId: t.accountId, match: t.note?.toLowerCase() ?? null }) });
  function payBill(d: Due, p: { amount: number; accountId: string; date: string }) {
    const tx: Tx = { id: newId(), kind: "spent", toAccountId: null, category: d.bill.category, note: d.bill.name, createdAt: new Date().toISOString(), ...p };
    const tick = async (b: Bill) => {
      const r = await send(() => saveBill(b));
      if (r.ok) take(r.money);
    };
    close();
    void putTx(tx, `${d.bill.name} paid`, () => { void dropTx(tx, "Payment removed"); void tick(d.bill); })
      // Only once the payment is stored. A late one can sit nearer the following date, so the date being ticked off is recorded too.
      .then((ok) => { if (ok) void tick({ ...d.bill, settled: d.date, settledOn: now }); });
  }

  async function putBudget(value: number | null) {
    const r = await send(() => saveBudget(value));
    if (!r.ok) return say(r.error);
    setBudget(value);
    close();
  }

  const deleteTx = (t: Tx) => void dropTx(t, `${inr(t.amount)} tally deleted`, () => void putTx(t, "Tally restored"));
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
  const me = <button className="avatar" aria-label="Settings" onClick={() => setSettings("root")}><Avatar avatar={profile.avatar} name={name} size={40} /><Tick /></button>;
  const list = { accounts, now, onOpen: openTx, onDelete: deleteTx };

  return (
    <CategoriesContext value={categories}>
    <div className={`app${open ? " behind" : ""}`} style={monthTint(now)}>
      <div className="stage" data-tab={tab} inert={open !== null || settings !== false}>
        <Screen dir={dir} title={showDate(now, { month: "long" })} kicker={<Greeting name={name} hour={hour} />} side={me} active={tab === "today"}>
          {welcome || <Today day={<><BirthdayCard birthday={profile.birthday} now={now} name={name} /><TodayCard txs={sorted} now={now} hour={hour} streak={run} quiet={quietToday} usuals={usual} onAdd={() => setOpen({ kind: "add" })} onQuiet={(on) => void putQuiet(on)} onUsual={again} onDay={(d) => { haptic(); setPicked(d); }} /></>} picked={picked} setPicked={setPicked} onCategory={(category) => setOpen({ kind: "category", category, month: monthOf(now) })} onNotify={() => setSettings("notifications")} dues={dues} found={found.length} toCome={toCome} onBills={() => go("bills")} onDue={(d) => setOpen({ kind: "bill", bill: d.bill, isNew: false })} onPaid={(due) => setOpen({ kind: "paid", due })} fixed={fixed} transfers={pairs.length} onTransfers={() => setOpen({ kind: "transfers" })} onInsights={() => go("insights")} balance={balance} onAccount={(id) => setOpen({ kind: "card", id })} txs={sorted} budget={budget} list={list} onBudget={() => setOpen({ kind: "budget" })} onAll={() => go("ledger")} />}
        </Screen>
        <Screen dir={dir} title="Ledger" side={me} active={tab === "ledger"}>
          {welcome || <Ledger txs={sorted} list={list} />}
        </Screen>
        <Screen dir={dir} title="Bills" active={tab === "bills"} side={<>{!welcome && <button className="round" aria-label="Add bill" onClick={() => setOpen({ kind: "bill", bill: newBill(), isNew: true })}><Plus size={20} weight="bold" /></button>}{me}</>}>
          {welcome || <BillsBody dues={dues} found={found} now={now} toCome={toCome}
            onAdd={() => setOpen({ kind: "bill", bill: newBill(), isNew: true })}
            onFound={(f) => setOpen({ kind: "bill", isNew: true, bill: newBill({ name: f.name, amount: f.amount, every: f.every, due: occurrence(f.due, f.every, 1), category: f.category, accountId: f.accountId, match: f.match }) })}
            onNo={async (f) => { const r = await send(() => notABill(f.key)); if (r.ok) take(r.money); else say(r.error); }}
            onOpen={(d) => setOpen({ kind: "bill", bill: d.bill, isNew: false })} onPaid={(due) => setOpen({ kind: "paid", due })} />}
        </Screen>
        <Screen dir={dir} title="Insights" side={me} active={tab === "insights"}>
          {welcome || <Insights onFeedback={() => setSettings("feedback")} onEdit={() => setSettings("categories")} txs={sorted} now={now} fixed={fixed} onCategory={(category, month) => setOpen({ kind: "category", category, month })} />}
        </Screen>
        <Screen dir={dir} title="Accounts" active={tab === "accounts"} side={<>{accounts.length > 0 && <button className="round" aria-label="Add account" onClick={() => setOpen({ kind: "account", account: null })}><Plus size={20} weight="bold" /></button>}{me}</>}>
          {welcome}
          <Accounts accounts={accounts} balance={balance} onCard={(id) => setOpen({ kind: "card", id })} onTransfer={newTransfer} onStatement={() => setOpen({ kind: "statement" })} />
        </Screen>

        <nav className="dock" aria-label="Main">
          <TabBar tab={tab} onGo={go} />
          <button className={`add${accounts.length && !run.today && !quietToday ? " calling" : ""}`} aria-label="New tally" onClick={() => setOpen(accounts.length ? { kind: "add" } : { kind: "account", account: null })}><Plus size={27} weight="bold" aria-hidden /><Tick /></button>
        </nav>
      </div>

      {settings && (
        <Settings bills={bills.length} onBills={() => { setSettings(false); go("bills"); }} start={settings === "root" ? null : settings} onCategory={(category, side) => setOpen({ kind: "edit-category", category, side })} onOrder={putOrder} profile={profile} lockAfter={lockAfter} accounts={accounts} txs={txs} balance={balance} budget={budget} now={now} covered={open !== null}
          onProfile={setProfile} onLockAfter={setLockAfter} onAccount={(account) => setOpen({ kind: "account", account })} onBudget={() => setOpen({ kind: "budget" })} onStatement={() => setOpen({ kind: "statement" })} say={say} onClose={() => setSettings(false)} />
      )}
      {open?.kind === "bill" && <BillForm key={open.bill.id} bill={open.bill} isNew={open.isNew} accounts={accounts} onClose={close} onSave={(b) => putBill(() => saveBill(b))} onDelete={(b) => putBill(() => removeBill(b.id))} />}
      {open?.kind === "paid" && <PaidSheet due={open.due} accounts={accounts} fallback={lastUsed} now={now} onClose={close} onPaid={(p) => payBill(open.due, p)} onSkip={() => void putBill(() => saveBill({ ...open.due.bill, settled: open.due.date, settledOn: now }))} />}
      {open?.kind === "add" && <QuickAdd accounts={accounts} balance={balance} now={now} lastAccountId={lastUsed} onSave={quickSave} onTransfer={newTransfer} onClose={close} />}
      {open?.kind === "tx" && (
        <TxForm key={open.tx.id} onRepeat={open.tx.kind === "spent" ? repeat : undefined} tx={open.tx} isNew={open.isNew} accounts={accounts} onClose={close}
          onSave={(t) => { close(); void putTx(t, open.isNew ? "Transfer saved" : "Tally updated"); }}
          onDelete={(t) => { close(); deleteTx(t); }} />
      )}
      {open?.kind === "account" && <AccountForm account={open.account} used={txs.filter((t) => t.accountId === open.account?.id || t.toAccountId === open.account?.id).length} fresh={!txs.some((t) => t.accountId === open.account?.id || t.toAccountId === open.account?.id)} onSave={putAccount} onDelete={dropAccount} onClose={close} />}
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
          {!openedTxs.length && <p className="quiet">Nothing in this account yet.</p>}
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
            {toast.undo && <button onClick={() => { const u = toast.undo!; setToast(null); u(); }}>{toast.label ?? "Undo"}</button>}
          </div>
        )}
      </div>
    </div>
    </CategoriesContext>
  );
}

/** Tap a tab, or slide along the bar: the pill follows the finger and the tab under it opens on release. */
function TabBar({ tab, onGo }: { tab: Tab; onGo: (t: Tab) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const [slide, setSlide] = useState<{ x: number; over: number } | null>(null);
  const at = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    const w = (r.width - 8) / TABS.length;
    const x = clientX - r.left - 4;
    return { x: Math.max(0, Math.min(r.width - 8 - w, x - w / 2)), over: Math.max(0, Math.min(TABS.length - 1, Math.floor(x / w))) };
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    skipClick.current = true;
    setTimeout(() => (skipClick.current = false), 60);
    if (e.type === "pointerup") onGo(TABS[at(e.clientX).over].id);
    setSlide(null);
  };
  const current = TABS.findIndex((t) => t.id === tab);
  return (
    <div
      className={`tabs${slide ? " sliding" : ""}`} ref={bar}
      onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button === 0) drag.current = { x: e.clientX, moved: false }; }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (!d.moved && Math.abs(e.clientX - d.x) < 8) return;
        if (!d.moved) {
          d.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        setSlide(at(e.clientX));
      }}
      onPointerUp={end} onPointerCancel={end}
      onClickCapture={(e) => { if (skipClick.current) { e.preventDefault(); e.stopPropagation(); } }}
    >
      <span className="tab-pill" style={{ transform: slide ? `translateX(${slide.x}px) scale(1.08)` : `translateX(${current * 100}%)` }} />
      {TABS.map(({ id, label, Icon }, i) => (
        <button key={id} className={slide?.over === i ? "over" : undefined} aria-current={tab === id ? "page" : undefined} onClick={() => onGo(id)}>
          <Icon size={25} weight={tab === id || slide?.over === i ? "fill" : "regular"} aria-hidden />
          {label}
          <Tick />
        </button>
      ))}
    </div>
  );
}

const indiaHour = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date()));

/** The hour in India, kept current while the app stays open. */
function useIndiaHour() {
  const [hour, setHour] = useState(indiaHour);
  useEffect(() => {
    const tick = () => setHour(indiaHour());
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  return hour;
}

/** "Good evening, Asha". The hour is India's, read when the page renders. */
function Greeting({ name, hour }: { name: string; hour: number }) {
  return <span suppressHydrationWarning>{greeting(hour)}, {firstName(name)}</span>;
}

type ListProps = { accounts: Account[]; now: string; onOpen: (t: Tx) => void; onDelete: (t: Tx) => void };

function Today({ day: card, picked, setPicked, onCategory, onNotify, dues, found, toCome, onBills, onDue, onPaid, txs, balance, budget, list, fixed, transfers, onTransfers, onInsights, onAccount, onBudget, onAll }: { onCategory: (c: string) => void; onNotify: () => void; dues: Due[]; found: number; toCome: number; onBills: () => void; onDue: (d: Due) => void; onPaid: (d: Due) => void; fixed: string[]; transfers: number; onTransfers: () => void; onInsights: () => void; balance: Map<string, number>; onAccount: (id: string) => void; txs: Tx[]; budget: number | null; list: ListProps; onBudget: () => void; onAll: () => void; day: ReactNode; picked: string | null; setPicked: (d: string | null) => void }) {
  const { now } = list;
  const day = picked && monthOf(picked) === monthOf(now) && picked <= now ? picked : null;
  const soon = dues.filter((d) => d.days <= 7);
  const shown = day ? txs.filter((t) => t.date === day) : [];
  return (
    <>
      <Dial txs={txs} now={now} selected={day} onSelect={setPicked} />
      {!day && <Risks dues={dues} txs={txs} list={list} fixed={fixed} balance={balance} onAccount={onAccount} onInsights={onInsights} />}
      {!day && transfers > 0 && <button className="risk calm" onClick={onTransfers}><ArrowsLeftRight size={24} weight="bold" aria-hidden /><span><b>{transfers === 1 ? "Is this a transfer?" : `Are these ${transfers} transfers?`}</b>Money you move between your own accounts isn’t spending.</span></button>}
      {!day && card}
      {!day && <Budget toCome={toCome} fixed={fixed} txs={txs} budget={budget} now={now} onOpen={onBudget} />}
      {!day && <NotifyOffer onOpen={onNotify} />}
      {!day && soon.length > 0 && (
        <section className="day">
          <h3><span>Bills</span><button className="text-button" onClick={onBills}>See all</button></h3>
          <ul className="group">{soon.slice(0, 3).map((d) => <DueRow key={d.bill.id} due={d} onOpen={() => onDue(d)} onPaid={() => onPaid(d)} />)}</ul>
        </section>
      )}
      {day ? (
        <>
          {shown.length ? <TxList {...list} txs={shown} /> : <p className="quiet centre">Nothing spent or received this day.</p>}
          <button className="link" onClick={() => setPicked(null)}>Back to the whole month</button>
        </>
      ) : txs.length > 0 && <Glance txs={txs} now={now} fixed={fixed} onCategory={onCategory} onLedger={onAll} />}
      {!day && found > 0 && <button className="wide gap-top" onClick={onBills}>{found === 1 ? "1 repeating payment found" : `${found} repeating payments found`}<CaretRight size={16} weight="bold" aria-hidden /></button>}
    </>
  );
}

/** Offered once, and only where notifications can actually work. */
function NotifyOffer({ onOpen }: { onOpen: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = true;
    try { seen = localStorage.getItem("tally-notify") === "seen"; } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows what it supports
    if (!seen && pushSupport() === "yes" && Notification.permission === "default") setShow(true);
  }, []);
  const done = () => { setShow(false); try { localStorage.setItem("tally-notify", "seen"); } catch {} };
  return show && (
    <div className="risk calm offer">
      <button onClick={() => { done(); onOpen(); }}><Bell size={24} weight="fill" aria-hidden /><span><b>Get a heads-up</b>Be told when a bill is due or money runs low.</span></button>
      <button aria-label="No thanks" onClick={done}><X size={18} weight="bold" aria-hidden /></button>
    </div>
  );
}

function Risks({ dues, txs, list, fixed, balance, onAccount, onInsights }: { dues: Due[]; fixed: string[]; onInsights: () => void; txs: Tx[]; list: ListProps; balance: Map<string, number>; onAccount: (id: string) => void }) {
  const categories = useCategories();
  const short = shortfalls(dues, balance, new Map(list.accounts.flatMap((a) => (a.min === null ? [] : [[a.id, a.min] as const]))));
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
      {list.accounts.filter((a) => a.type !== "card").map((a) => {
        // Each shortfall includes the bills before it, so the last one is the whole amount missing.
        const mine = short.filter((s) => s.due.bill.accountId === a.id);
        const total = mine.at(-1);
        return total && (
          <button key={a.id} className="risk" onClick={() => onAccount(a.id)}>
            <WarningCircle size={26} weight="fill" aria-hidden />
            <span><b>{a.name} is {inr(total.short)} short for {mine.length > 1 ? `${mine.length} bills` : total.due.bill.name}</b>{mine.length > 1 ? `${mine.map((m) => m.due.bill.name).slice(0, 3).join(", ")}, all due within a week` : `${whenDue(total.due.days, showDate(total.due.date, { day: "numeric", month: "short" }))}, ${inr(total.due.amount)}`}{a.min ? `. This keeps your ${inr(a.min)} limit` : ""}.</span>
          </button>
        );
      })}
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

function Budget({ toCome, fixed, txs, budget, now, onOpen }: { toCome: number; fixed: string[]; txs: Tx[]; budget: number | null; now: string; onOpen: () => void }) {
  if (budget === null) return <button className="budget bare" onClick={onOpen}><b>Set a monthly budget</b><CaretRight size={16} weight="bold" aria-hidden /></button>;
  const s = budgetStatus(txs, budget, now, fixed, toCome);
  const warn = s.left <= 0 || s.free < 0 || s.runsOut !== null;
  const line = s.left < 0 ? `You’ve passed your ${inr(budget)} budget.`
    : s.left === 0 ? `You’ve used all of your ${inr(budget)} budget.`
    : s.free < 0 ? `${inr(toCome)} of bills are still to come, ${inr(-s.free)} more than you have left.`
    : s.runsOut ? `At this pace it runs out on ${showDate(s.runsOut, { day: "numeric", month: "long" })}.`
    : `${s.daysLeft === 1 ? "Last day of the month" : `About ${inr(s.perDay)} a day for ${s.daysLeft} days`}${toCome ? `, after ${inr(toCome)} of bills` : ""}.`;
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
      <div className="finder">
        <input className="search" type="search" placeholder="Search" aria-label="Search by name, category or amount" value={query} onChange={(e) => setQuery(e.target.value)} />
        {accounts.length > 1 && (
          <label className={`scope${account ? " on" : ""}`}>
            <span>{account ? name.get(account) : "All"}</span><CaretDown size={14} weight="bold" aria-hidden />
            <select aria-label="Account" value={account ?? ""} onChange={(e) => setAccount(e.target.value || null)}><option value="">All accounts</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
        )}
      </div>
      {months.slice(0, shown).map((m) => {
        const items = found.filter((t) => monthOf(t.date) === m);
        return (
          <section key={m} style={monthTint(m)}>
            <div className="month-head"><h2>{showDate(m, { month: "long", year: m.slice(0, 4) === list.now.slice(0, 4) ? undefined : "numeric" })}</h2><span>{inr(totals(items).spent)}</span></div>
            <LedgerDays {...list} txs={items} openAll={q !== ""} />
          </section>
        );
      })}
      {months.length > shown && <button className="link" onClick={() => setShown(shown + 2)}>Show earlier months</button>}
      {!found.length && <p className="quiet centre">{txs.length ? "No matches." : "Everything you spend or receive will appear here."}</p>}
    </>
  );
}

function Insights({ txs, now, fixed, onCategory, onEdit, onFeedback }: { onEdit: () => void; onFeedback: () => void; txs: Tx[]; now: string; fixed: string[]; onCategory: (c: string, month: string) => void }) {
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
  const found = useMemo(() => patterns(txs, month, now, fixed), [txs, month, now, fixed]);
  const curve = useMemo(() => pace(txs, month, now), [txs, month, now]);
  const week = useMemo(() => weekdaySpend(txs, month === current ? now : `${month}-${String(daysIn(month)).padStart(2, "0")}`, fixed), [txs, month, current, now, fixed]);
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
        <div><dt>Money in</dt><dd>{inr(t.received)}</dd></div>
        <div><dt>{t.received >= t.spent ? "Left over" : "Spent more than came in"}</dt><dd>{inr(Math.abs(t.received - t.spent))}</dd></div>
      </dl>
      <p className="form-hint">{t.received >= t.spent ? `Money in minus money spent in ${showDate(month, { month: "long" })}.` : `You spent more than came in during ${showDate(month, { month: "long" })}, so the rest came from money you already had.`}</p>
      <div className="month-head"><h2>What stands out</h2></div>
      <PatternList items={found} />
      <aside className="beta-card">
        <span className="disc"><ChatCircleText size={20} aria-hidden /></span>
        <p><b>Tally is in beta</b>Are these insights useful? Tell us what’s unclear, or what you’d like to see.</p>
        <button className="pill-button" onClick={onFeedback}>Send feedback<Tick /></button>
      </aside>
      {(curve.current.some((v) => v > 0) || curve.before.some((v) => v > 0)) && (
        <>
          <div className="month-head"><h2>Through the month</h2><span className="legend"><span><i className="key-now" />{showDate(month, { month: "short" })}</span><span><i className="key-before" />{showDate(prev, { month: "short" })}</span></span></div>
          <PaceChart key={month} data={curve} />
        </>
      )}
      <div className="month-head"><h2>Where it went</h2><span className="key"><i />{month === current ? `Same days in ${showDate(prev, { month: "long" })}` : `All of ${showDate(prev, { month: "long" })}`}</span></div>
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
      {week.weeks >= 2 && week.avg.some((v) => v > 0) && (
        <>
          <div className="month-head"><h2>By day of the week</h2><span>Last {Math.min(12, week.weeks)} weeks</span></div>
          <WeekdayChart avg={week.avg} />
        </>
      )}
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
