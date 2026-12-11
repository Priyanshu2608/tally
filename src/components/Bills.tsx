"use client";

import { Check } from "@phosphor-icons/react";
import { monthly, whenDue, type Due, type Found } from "@/lib/bills";
import { inr, showDate } from "@/lib/calc";
import { CategoryIcon } from "./icons";

const EACH = { week: "every week", month: "every month", quarter: "every 3 months", year: "every year" };
const on = (d: string) => showDate(d, { day: "numeric", month: "short" });

export function DueRow({ due, onOpen, onPaid }: { due: Due; onOpen: () => void; onPaid: () => void }) {
  return (
    <li className="due">
      <button className="row" onClick={onOpen}>
        <span className="disc"><CategoryIcon name={due.bill.category} kind="spent" size={20} /></span>
        <span className="entry"><b>{due.bill.name}</b><small className={due.days < 0 ? "late" : undefined}>{whenDue(due.days, on(due.date))}</small></span>
        <span className="sum">{inr(due.amount)}{due.was !== null && <small>was {inr(due.was)}</small>}</span>
      </button>
      {due.days <= 7 && <button className="tick-off" aria-label={`Mark ${due.bill.name} as paid`} onClick={onPaid}><Check size={20} weight="bold" aria-hidden /></button>}
    </li>
  );
}

/** The Bills tab: what is overdue, due this week and later, and repeating payments Tally noticed. */
export function BillsBody({ dues, found, now, toCome, onAdd, onFound, onNo, onOpen, onPaid }: {
  dues: Due[]; found: Found[]; now: string; toCome: number; onAdd: () => void; onFound: (f: Found) => void; onNo: (f: Found) => void; onOpen: (d: Due) => void; onPaid: (d: Due) => void;
}) {
  const total = dues.reduce((s, d) => s + monthly(d.amount, d.bill.every), 0);
  const late = dues.filter((d) => d.days < 0);
  const week = dues.filter((d) => d.days >= 0 && d.days <= 7);
  const later = dues.filter((d) => d.days > 7);
  const group = (title: string, list: Due[]) => list.length > 0 && (
    <>
      <div className="month-head"><h2>{title}</h2><span>{inr(list.reduce((s, d) => s + d.amount, 0))}</span></div>
      <ul className="group">{list.map((d) => <DueRow key={d.bill.id} due={d} onOpen={() => onOpen(d)} onPaid={() => onPaid(d)} />)}</ul>
    </>
  );
  return (
    <>
      {dues.length > 0 && (
        <>
          <p className="figure-label">Still to pay in {showDate(now, { month: "long" })}</p>
          <p className="figure">{inr(Math.round(toCome / 100) * 100)}</p>
          <dl className="group sums">
            <div><dt>Bills</dt><dd>{dues.length}</dd></div>
            <div><dt>About every month</dt><dd>{inr(Math.round(total / 100) * 100)}</dd></div>
          </dl>
          <p className="form-hint">You’ll get a reminder three days before each bill is due, and again the day before, if notifications are on.</p>
        </>
      )}
      {group("Overdue", late)}
      {group("Due in the next 7 days", week)}
      {group("Later", later)}
      {found.length > 0 && (
        <>
          <h2 className="group-title">Found in your spending</h2>
          {found.map((f) => (
            <article key={f.key} className="pair found">
              <p><b>{f.name}</b><span>{inr(f.amount)}</span></p>
              <small>Paid {f.times} times, {EACH[f.every]}. Last on {on(f.due)}.</small>
              <div><button onClick={() => onNo(f)}>Not a bill</button><button className="yes" onClick={() => onFound(f)}>Add bill</button></div>
            </article>
          ))}
        </>
      )}
      {!dues.length && !found.length && (
        <div className="empty">
          <h2>No bills yet</h2>
          <p>Add rent, recharges, EMIs and subscriptions. Tally reminds you three days before each one, and finds repeating payments once you have two months or more of spending.</p>
          <button className="primary" onClick={onAdd}>Add a bill</button>
        </div>
      )}
    </>
  );
}
