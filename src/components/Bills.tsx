"use client";

import { Check, Plus } from "@phosphor-icons/react";
import { monthly, whenDue, type Due, type Found } from "@/lib/bills";
import { inr, showDate } from "@/lib/calc";
import { CategoryIcon } from "./icons";
import { Push } from "./Push";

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

export function BillsPage({ dues, found, still, onAdd, onFound, onNo, onOpen, onPaid, onBack }: {
  dues: Due[]; found: Found[]; still: boolean; onAdd: () => void; onFound: (f: Found) => void; onNo: (f: Found) => void; onOpen: (d: Due) => void; onPaid: (d: Due) => void; onBack: () => void;
}) {
  const total = dues.reduce((s, d) => s + monthly(d.amount, d.bill.every), 0);
  return (
    <Push title="Bills" onBack={onBack} still={still} side={<button className="round" aria-label="Add bill" onClick={onAdd}><Plus size={20} weight="bold" /></button>}>
      {dues.length > 0 && <><p className="figure-label">About every month</p><p className="figure">{inr(Math.round(total / 100) * 100)}</p></>}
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
      {dues.length > 0 && <><h2 className="group-title">Coming up</h2><ul className="group">{dues.map((d) => <DueRow key={d.bill.id} due={d} onOpen={() => onOpen(d)} onPaid={() => onPaid(d)} />)}</ul></>}
      {!dues.length && !found.length && (
        <div className="empty">
          <h2>No bills yet</h2>
          <p>Add rent, recharges and subscriptions. Tally also finds repeating payments once you have two months or more of spending.</p>
          <button className="primary" onClick={onAdd}>Add a bill</button>
        </div>
      )}
    </Push>
  );
}
