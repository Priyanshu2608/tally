"use client";

import { useRef, useState, type PointerEvent } from "react";
import { dayName, inr, totals } from "@/lib/calc";
import type { Account, Tx } from "@/lib/types";
import { TxIcon } from "./icons";

const OPEN = 84;

/** Swipe left to reveal Delete, or keep going to delete at once. */
function Row({ tx, detail, onOpen, onDelete }: { tx: Tx; detail: string; onOpen: () => void; onDelete: () => void }) {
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
    setX(Math.min(0, d.from + dx));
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
      {x < 0 && <button className="swipe-delete" style={{ width: Math.max(OPEN, -x) }} onClick={onDelete}>Delete</button>}
      <button
        className="row" style={{ transform: x ? `translateX(${x}px)` : undefined, transition: dragging ? "none" : undefined }}
        onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button === 0) drag.current = { x: e.clientX, from: x, moved: false }; }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onClick={() => { if (skipClick.current) return; if (x) setX(0); else onOpen(); }}
      >
        <span className="disc"><TxIcon tx={tx} /></span>
        <span className="entry"><b>{tx.note ?? (tx.kind === "transfer" ? "Transfer" : tx.category)}</b><small>{detail}</small></span>
        <span className={`sum ${tx.kind}`}>{tx.kind === "received" ? "+" : ""}{inr(tx.amount)}</span>
      </button>
    </li>
  );
}

/** Expects newest-first entries. */
export function TxList({ txs, accounts, now, onOpen, onDelete }: { txs: Tx[]; accounts: Account[]; now: string; onOpen: (t: Tx) => void; onDelete: (t: Tx) => void }) {
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  const days: { date: string; items: Tx[] }[] = [];
  for (const t of txs) {
    const last = days[days.length - 1];
    if (last?.date === t.date) last.items.push(t);
    else days.push({ date: t.date, items: [t] });
  }
  return days.map((d) => {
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
