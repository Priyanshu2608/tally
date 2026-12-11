"use client";

import { CaretDown } from "@phosphor-icons/react";
import { useRef, useState, type PointerEvent } from "react";
import { dayName, inr, showDate, totals } from "@/lib/calc";
import { haptic } from "@/lib/haptics";
import type { Account, Tx } from "@/lib/types";
import { TxIcon } from "./icons";
import { Tick } from "./Tick";

const OPEN = 84;

/** Swipe left to reveal Delete, or keep going to delete at once. */
function Row({ tx, detail, plain, onOpen, onDelete }: { plain?: boolean; tx: Tx; detail: string; onOpen: () => void; onDelete: () => void }) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);

  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 8) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const next = Math.min(0, d.from + dx);
    // Felt once as the row passes the point where letting go deletes it.
    const edge = e.currentTarget.clientWidth * 0.6;
    if ((-x > edge) !== (-next > edge)) haptic(-next > edge);
    setX(next);
  };
  const end = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    skipClick.current = true;
    setTimeout(() => (skipClick.current = false), 50);
    setDragging(false);
    if (e.type === "pointerup" && -x > e.currentTarget.clientWidth * 0.6) return onDelete();
    setX(e.type === "pointerup" && -x > OPEN / 2 ? -OPEN : 0);
  };

  return (
    <li className={x ? "swiped" : undefined}>
      {/* Exactly as wide as the gap the row leaves, because rows are see-through now. */}
      {x < 0 && <button className="swipe-delete" style={{ width: -x }} onClick={onDelete}>Delete</button>}
      <button
        className="row" style={{ transform: x ? `translateX(${x}px)` : undefined, transition: dragging ? "none" : undefined }}
        onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button === 0) drag.current = { x: e.clientX, from: x, moved: false }; }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onClick={() => { if (skipClick.current) return; if (x) setX(0); else onOpen(); }}
      >
        {!plain && <span className="disc"><TxIcon tx={tx} /></span>}
        <span className="entry"><b>{tx.note ?? (tx.kind === "transfer" ? "Transfer" : tx.category)}</b>{detail && <small>{detail}</small>}</span>
        <span className={`sum ${tx.kind}`}>{tx.kind === "received" ? "+" : ""}{inr(tx.amount)}</span>
      </button>
    </li>
  );
}

type Props = { txs: Tx[]; accounts: Account[]; now: string; onOpen: (t: Tx) => void; onDelete: (t: Tx) => void };

function byDay(txs: Tx[]) {
  const days: { date: string; items: Tx[] }[] = [];
  for (const t of txs) {
    const last = days[days.length - 1];
    if (last?.date === t.date) last.items.push(t);
    else days.push({ date: t.date, items: [t] });
  }
  return days;
}

/** One line a day: what it went on and how much. Tapping a day opens it. */
export function LedgerDays({ txs, accounts, now, openAll, onOpen, onDelete }: Props & { openAll: boolean }) {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  return (
    <ul className="group days">
      {byDay(txs).map((d) => {
        const open = touched[d.date] ?? (openAll || d.date === now);
        const t = totals(d.items);
        const kinds = [...new Map(d.items.map((x) => [x.kind === "transfer" ? "transfer" : `${x.kind}:${x.category}`, x])).values()];
        const label = showDate(d.date, { weekday: "long", day: "numeric", month: "long" });
        return (
          <li key={d.date} className={open ? "open" : undefined}>
            <button className="day-line" aria-expanded={open} aria-label={`${label}, ${t.spent ? `${inr(t.spent)} spent` : "nothing spent"}`} onClick={() => { haptic(); setTouched({ ...touched, [d.date]: !open }); }}>
              <span className="day-date"><b>{Number(d.date.slice(8))}</b><small>{d.date === now ? "Today" : showDate(d.date, { weekday: "short" })}</small></span>
              <span className="day-kinds" aria-hidden="true">{kinds.slice(0, 4).map((x) => <i key={x.id}><TxIcon tx={x} size={15} /></i>)}{kinds.length > 4 && <em>+{kinds.length - 4}</em>}</span>
              <span className="day-sum">{t.received > 0 && <small>+{inr(t.received)}</small>}{t.spent > 0 && <b>{inr(t.spent)}</b>}{!t.spent && !t.received && <small className="moved">Moved</small>}</span>
              <CaretDown className="day-caret" size={14} weight="bold" aria-hidden /><Tick />
            </button>
            {/* Always there, so it can fold open and shut smoothly. Closed, it is out of reach. */}
            <div className="day-fold" inert={!open}>
              <ul className="day-items">
                {d.items.map((x) => <Row key={x.id} tx={x} plain onOpen={() => onOpen(x)} onDelete={() => onDelete(x)} detail={x.kind === "transfer" ? `${name.get(x.accountId)} to ${name.get(x.toAccountId ?? "")}` : [x.note && x.category, accounts.length > 1 && name.get(x.accountId)].filter(Boolean).join(", ")} />)}
              </ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Every item in full, for a single day, account or category. Expects the newest first. */
export function TxList({ txs, accounts, now, onOpen, onDelete }: Props) {
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  return byDay(txs).map((d) => {
    const spent = totals(d.items).spent;
    return (
      <section key={d.date} className="day">
        <h3><span>{dayName(d.date, now)}</span>{spent > 0 && <span>{inr(spent)}</span>}</h3>
        <ul className="group">
          {d.items.map((t) => (
            <Row
              key={t.id} tx={t} onOpen={() => onOpen(t)} onDelete={() => onDelete(t)}
              detail={t.kind === "transfer" ? `${name.get(t.accountId)} to ${name.get(t.toAccountId ?? "")}` : (name.get(t.accountId) ?? "")}
            />
          ))}
        </ul>
      </section>
    );
  });
}
