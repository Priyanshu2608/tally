"use client";

import { Leaf } from "@phosphor-icons/react";
import { useState, type PointerEvent } from "react";
import { byCategory, daysIn, inr, monthOf, quietDays, runningSpend, shiftMonth, showDate } from "@/lib/calc";
import type { Tx } from "@/lib/types";
import { CategoryIcon } from "./icons";

const whole = (p: number) => inr(Math.round(p / 100) * 100);

/** Home's summary: this month against last month, where most of it went, and the days nothing was spent. */
export function Glance({ txs, now, fixed, onCategory, onLedger }: { txs: Tx[]; now: string; fixed: string[]; onCategory: (c: string) => void; onLedger: () => void }) {
  const month = monthOf(now);
  const today = Number(now.slice(8));
  // Rent would win every month, so the everyday categories compete without it.
  const most = byCategory(txs, month).find((r) => r.now > 0 && !fixed.includes(r.category));
  const { quiet, of } = quietDays(txs, now);
  return (
    <section className="glance">
      <Race txs={txs} month={month} today={today} />
      <div className="tiles">
        {most ? (
          <button className="tile" onClick={() => onCategory(most.category)}>
            <span className="disc"><CategoryIcon name={most.category} kind="spent" size={20} /></span>
            <small>Most went on</small><b>{most.category}</b><span>{whole(most.now)}</span>
          </button>
        ) : <div className="tile"><small>Most went on</small><b>Nothing yet</b></div>}
        <button className="tile calm-tile" onClick={onLedger}>
          <span className="disc"><Leaf size={20} weight="fill" aria-hidden /></span>
          <small>No-spend days</small><b>{quiet}</b><span>of {of} so far</span>
        </button>
      </div>
    </section>
  );
}

/** Two running totals. Touch it to compare any day. */
function Race({ txs, month, today }: { txs: Tx[]; month: string; today: number }) {
  const [day, setDay] = useState<number | null>(null);
  const prev = shiftMonth(month, -1);
  const before = runningSpend(txs, prev);
  const mine = runningSpend(txs, month, today);
  const total = before[before.length - 1];
  if (!total) return null;

  const span = Math.max(daysIn(month), daysIn(prev));
  const top = Math.max(total, mine[mine.length - 1]) * 1.06;
  const x = (d: number) => +(((d - 1) / (span - 1)) * 340).toFixed(1);
  const y = (v: number) => +(118 - (v / top) * 108).toFixed(1);
  const line = (list: number[]) => list.map((v, i) => `${i ? "L" : "M"}${x(i + 1)} ${y(v)}`).join("");
  const at = Math.min(day ?? today, today);
  const now = mine[at - 1];
  const then = before[Math.min(at, before.length) - 1];
  const gap = now - then;
  const [a, b] = [showDate(month, { month: "long" }), showDate(prev, { month: "long" })];
  const pick = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setDay(Math.max(1, Math.min(today, Math.round(((e.clientX - r.left) / r.width) * (span - 1)) + 1)));
  };
  return (
    <div className="race">
      <p>{gap === 0 ? <><b>Level</b> with {b}</> : <><b>{whole(Math.abs(gap))} {gap < 0 ? "less" : "more"}</b> than {b}</>} by day {at}</p>
      <div className="race-plot" role="img" aria-label={`By day ${at}: ${whole(now)} in ${a}, ${whole(then)} in ${b}`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => day !== null && pick(e)} onPointerUp={() => setDay(null)} onPointerCancel={() => setDay(null)}>
        <svg viewBox="0 0 340 120" preserveAspectRatio="none" aria-hidden="true">
          <path className="race-then" d={line(before)} />
          <path className="race-fill" d={`${line(mine)}L${x(mine.length)} 118L0 118Z`} />
          <path className="race-now" d={line(mine)} />
        </svg>
        <i className="race-dot then" style={{ left: `${(x(at) / 340) * 100}%`, top: `${(y(then) / 120) * 100}%` }} />
        <i className="race-dot" style={{ left: `${(x(at) / 340) * 100}%`, top: `${(y(now) / 120) * 100}%` }} />
      </div>
      <div className="race-key"><span><i />{a} {whole(now)}</span><span className="then"><i />{b} {whole(then)}</span></div>
    </div>
  );
}
