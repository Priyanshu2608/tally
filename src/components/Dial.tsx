"use client";

import { useEffect, useId, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { dailySpend, inr, showDate, stripScale } from "@/lib/calc";
import { engrave, swell } from "@/lib/notes";
import { haptic } from "@/lib/haptics";
import type { Tx } from "@/lib/types";
import { Rolling } from "./Rolling";

const C = 180;
const INNER = 108;
const BASE = 22;
const AMP = 40;
const LINES = 19;
const SAMPLES = 248;
const spot = (turn: number, r: number) => {
  const a = turn * Math.PI * 2 - Math.PI / 2;
  return { x: +(C + r * Math.cos(a)).toFixed(1), y: +(C + r * Math.sin(a)).toFixed(1) };
};

/** The month as a banknote engraving: day 1 at the top, running clockwise, swelling outwards where more was spent. */
export function Dial({ txs, now, selected, onSelect }: { txs: Tx[]; now: string; selected: string | null; onSelect: (d: string | null) => void }) {
  const uid = useId();
  const lines = useRef<SVGGElement>(null);
  const shown = useRef<number[]>(Array(SAMPLES).fill(0));
  const start = useRef<{ day: string; was: string | null; moved: boolean } | null>(null);
  const month = now.slice(0, 7);
  const last = Number(now.slice(8));
  const days = useMemo(() => dailySpend(txs, month), [txs, month]);
  const id = (n: number) => `${month}-${String(n).padStart(2, "0")}`;

  // The engraving grows into its new shape whenever the numbers change.
  useEffect(() => {
    const target = swell(days, stripScale(days), SAMPLES);
    const from = shown.current;
    const paths = [...lines.current!.children] as SVGPathElement[];
    const draw = (field: number[]) => {
      shown.current = field;
      paths.forEach((p, k) => p.setAttribute("d", engrave(field, k / (LINES - 1), INNER, BASE, AMP, C)));
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return draw(target);
    let frame = 0;
    const begin = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - begin) / 900));
      const ease = p === 1 ? 1 : 1 - Math.exp(-6 * p) * Math.cos(5 * p);
      draw(target.map((v, i) => from[i] + (v - from[i]) * ease));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [days]);

  const at = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const turn = (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) / (Math.PI * 2) + 1.25) % 1;
    const n = Math.floor(turn * days.length) + 1;
    // Past today, snap to whichever end of the recorded days is nearer.
    return id(n <= last ? n : n - last < days.length - n + 1 ? last : 1);
  };
  const key = (e: KeyboardEvent) => {
    const at = selected ? Number(selected.slice(8)) : last + 1;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") onSelect(id(Math.max(1, at - 1)));
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") onSelect(id(Math.min(last, at + 1)));
    else if (e.key === "Escape") onSelect(null);
    else return;
    e.preventDefault();
  };

  const n = selected ? Number(selected.slice(8)) : last;
  const turn = (n - 0.5) / days.length;
  const edge = spot(last / days.length, 179);
  const pie = `M${C} ${C}V1A179 179 0 ${last / days.length > 0.5 ? 1 : 0} 1 ${edge.x} ${edge.y}Z`;
  // At rest the handle sits just off today's edge; while turning it rides the end of the hand.
  const edgeNow = INNER + BASE + AMP * swell(days, stripScale(days), days.length * 2)[n * 2 - 1] + 11;
  const [a, b, knob] = [spot(turn, 104), spot(turn, 170), spot(turn, selected ? 173 : Math.min(173, edgeNow))];
  const amount = Math.round((selected ? days[n - 1] : days.reduce((x, y) => x + y, 0)) / 100) * 100;
  const text = inr(amount);

  return (
    <div className={`dial${selected ? " picking" : ""}`}>
      <svg viewBox="0 0 360 360" aria-hidden="true">
        <defs>
          <g id={`${uid}g`} ref={lines}>{Array.from({ length: LINES }, (_, k) => <path key={k} />)}</g>
          <clipPath id={`${uid}c`}>{last === days.length ? <circle cx={C} cy={C} r="179" /> : <path d={pie} />}</clipPath>
        </defs>
        <use href={`#${uid}g`} className="rest" />
        <use href={`#${uid}g`} className="done" clipPath={`url(#${uid}c)`} />
        <line className="hand" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        <circle className="knob" cx={knob.x} cy={knob.y} r="6" />
      </svg>
      {/* An HTML element, because browsers ignore touch-action on shapes inside an SVG and would scroll instead. */}
      <div
        className="touch"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const day = at(e);
          start.current = { day, was: selected, moved: false };
          if (day !== selected) haptic();
          onSelect(day);
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          const day = at(e);
          if (day !== start.current.day) start.current.moved = true;
          if (day === selected) return;
          // A tick for every day passed, like turning a picker wheel.
          haptic();
          onSelect(day);
        }}
        onPointerUp={() => {
          const s = start.current;
          start.current = null;
          if (s && !s.moved && s.was === s.day) onSelect(null);
        }}
        onPointerCancel={() => { start.current = null; }}
      />
      <div
        className="dial-centre" role="slider" tabIndex={0} aria-label="Spending by day" aria-valuemin={1} aria-valuemax={last} aria-valuenow={n}
        aria-valuetext={`${showDate(id(n), { day: "numeric", month: "long" })}, ${inr(days[n - 1])} spent`}
        onKeyDown={key} onClick={() => onSelect(null)}
      >
        <small>{selected ? showDate(selected, { weekday: "long" }) : "Spent"}</small>
        <p style={{ fontSize: text.length < 8 ? 42 : text.length < 10 ? 34 : 27 }}><Rolling text={text} /></p>
        <small>{selected ? showDate(selected, { day: "numeric", month: "long" }) : `${inr(Math.round(days[last - 1] / 100) * 100)} today`}</small>
      </div>
    </div>
  );
}
