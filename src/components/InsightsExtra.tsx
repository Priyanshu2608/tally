"use client";

import { CalendarBlank, ChartPieSlice, Coins, Gauge, Leaf, PiggyBank, Receipt, Storefront, TrendDown, TrendUp, type Icon } from "@phosphor-icons/react";
import { useState, type PointerEvent } from "react";
import { inr, showDate } from "@/lib/calc";
import { WEEKDAYS, type Pattern, type pace } from "@/lib/patterns";

const rupees = (p: number) => inr(Math.round(p / 100) * 100);
const ICONS: Record<Pattern["icon"], Icon> = { up: TrendUp, down: TrendDown, pace: Gauge, calendar: CalendarBlank, coins: Coins, place: Storefront, receipt: Receipt, kept: PiggyBank, leaf: Leaf, pie: ChartPieSlice };

/** Plain observations about the month, each with an icon and a sentence. */
export function PatternList({ items }: { items: Pattern[] }) {
  if (!items.length) return <p className="quiet">Patterns appear here after a week or two of tallies.</p>;
  return (
    <ul className="group patterns">
      {items.map((p) => {
        const I = ICONS[p.icon];
        return (
          <li key={p.id} className={p.tone}>
            <span className="disc"><I size={19} weight="regular" aria-hidden /></span>
            <span><b>{p.title}</b><small>{p.text}</small></span>
          </li>
        );
      })}
    </ul>
  );
}

const W = 320;
const H = 132;
const PAD = { t: 10, r: 8, b: 20, l: 8 };

/** Spending added up through the month, against the month before. Drag across it to read any day. */
export function PaceChart({ data }: { data: ReturnType<typeof pace> }) {
  const [at, setAt] = useState<number | null>(null);
  const span = Math.max(data.days, data.before.length);
  const top = Math.max(1, ...data.current, ...data.before) * 1.08;
  const x = (i: number) => PAD.l + (i / Math.max(1, span - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = data.current.length ? `${line(data.current)}L${x(data.current.length - 1).toFixed(1)},${y(0)}L${x(0)},${y(0)}Z` : "";
  const i = at ?? data.current.length - 1;
  const read = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = ((e.clientX - r.left) / r.width) * W;
    setAt(Math.max(0, Math.min(span - 1, Math.round(((f - PAD.l) / (W - PAD.l - PAD.r)) * (span - 1)))));
  };
  const day = (month: string, n: number) => showDate(`${month}-${String(n + 1).padStart(2, "0")}`, { day: "numeric", month: "short" });
  const now = data.current[Math.min(i, data.current.length - 1)];
  const then = data.before[Math.min(i, data.before.length - 1)];
  return (
    <figure className="chart">
      <figcaption className="chart-read" aria-live="polite">
        <span><i className="key-now" />{i < data.current.length ? `${day(data.month, i)}: ${rupees(now ?? 0)}` : `${day(data.month, i)}: not yet`}</span>
        <span><i className="key-before" />{i < data.before.length ? `${day(data.prev, i)}: ${rupees(then ?? 0)}` : "—"}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Spending through ${showDate(data.month, { month: "long" })}: ${rupees(data.current.at(-1) ?? 0)} by day ${data.current.length}, against ${rupees(data.before[Math.min(data.current.length, data.before.length) - 1] ?? 0)} by the same day of ${showDate(data.prev, { month: "long" })}.`}
        onPointerDown={read} onPointerMove={(e) => (e.buttons || e.pointerType === "mouse") && read(e)} onPointerLeave={() => setAt(null)} onPointerUp={() => setAt(null)}>
        {[0.5, 1].map((f) => <line key={f} className="grid" x1={PAD.l} x2={W - PAD.r} y1={y((top / 1.08) * f)} y2={y((top / 1.08) * f)} />)}
        <line className="axis" x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} />
        {data.before.length > 0 && <path className="before" d={line(data.before)} />}
        {area && <path className="now-area" d={area} />}
        {data.current.length > 0 && <path className="now" d={line(data.current)} />}
        <line className="cursor" x1={x(i)} x2={x(i)} y1={PAD.t} y2={y(0)} />
        {i < data.before.length && <circle className="dot-before" cx={x(i)} cy={y(then)} r={4} />}
        {i < data.current.length && <circle className="dot-now" cx={x(i)} cy={y(now)} r={4.5} />}
        {[0, 9, 19, span - 1].map((d) => <text key={d} x={x(d)} y={H - 5} textAnchor={d === 0 ? "start" : d === span - 1 ? "end" : "middle"}>{d + 1}</text>)}
      </svg>
    </figure>
  );
}

/** Average spending on each weekday, with the costliest one picked out. Tap a bar to read it. */
export function WeekdayChart({ avg }: { avg: number[] }) {
  const peak = avg.indexOf(Math.max(...avg));
  const [at, setAt] = useState<number | null>(null);
  const i = at ?? peak;
  const top = Math.max(1, ...avg);
  return (
    <figure className="chart">
      <figcaption className="chart-read" aria-live="polite"><span>{WEEKDAYS[i]}: about {rupees(avg[i])} on average</span></figcaption>
      <div className="week-bars" role="group" aria-label="Average spending by weekday">
        {avg.map((v, d) => (
          <button key={d} type="button" aria-pressed={d === i} aria-label={`${WEEKDAYS[d]}, about ${rupees(v)}`} className={d === peak ? "peak" : undefined} onClick={() => setAt(d)}>
            <span><i style={{ height: `${v ? Math.max(4, (v / top) * 100) : 2}%` }} /></span>
            {WEEKDAYS[d].slice(0, 3)}
          </button>
        ))}
      </div>
    </figure>
  );
}
