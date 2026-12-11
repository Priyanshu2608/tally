"use client";

import { ArrowCounterClockwise, CaretRight, Flame, Leaf, Plus } from "@phosphor-icons/react";
import type { MouseEvent } from "react";
import { inr, shiftDay, totals, type Usual } from "@/lib/calc";
import type { Tx } from "@/lib/types";
import { CategoryIcon, TxIcon } from "./icons";
import { Tick } from "./Tick";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The day so far, in one card: how much, the streak, and the quickest ways to keep it going.
 * It never lists the day's tallies; tapping it turns the dial to today instead.
 */
export function TodayCard({ txs, now, hour, streak, quiet, usuals, onAdd, onQuiet, onUsual, onDay }: {
  txs: Tx[];
  now: string;
  /** The hour in India. "Spent nothing" is only offered once the day is mostly over, and just after midnight yesterday is still shown. */
  hour: number;
  streak: { days: number; today: boolean };
  quiet: boolean;
  usuals: Usual[];
  onAdd: () => void;
  onQuiet: (on: boolean) => void;
  onUsual: (u: Usual, from: { x: number; y: number }) => void;
  onDay: (date: string) => void;
}) {
  const mine = txs.filter((t) => t.date === now);
  const yesterday = shiftDay(now, -1);
  const before = txs.filter((t) => t.date === yesterday);
  const y = totals(before);
  const lateNight = hour < 5;
  const evening = hour >= 18;
  const t = totals(mine);
  const kinds = [...new Map(mine.map((x) => [x.kind === "transfer" ? "transfer" : `${x.kind}:${x.category}`, x])).values()];
  const flame = streak.days > 0 && (
    <span className={`streak${streak.today ? " lit" : ""}`} aria-label={`${plural(streak.days, "day", "days")} in a row`}>
      <Flame size={15} weight="fill" aria-hidden />{streak.days}
    </span>
  );
  const tap = (u: Usual, e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onUsual(u, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
  };

  return (
    <section className="pulse">
      {mine.length ? (
        <button className="pulse-main" onClick={() => onDay(now)} aria-label={`Today: ${inr(t.spent)} spent, ${plural(mine.length, "tally", "tallies")}. Show on the dial`}>
          <span className="pulse-text">
            <small>Today {flame}</small>
            <b>{t.spent ? `${inr(t.spent)} spent` : t.received ? `${inr(t.received)} received` : "Money moved"}</b>
            <span>{plural(mine.length, "tally", "tallies")}{t.spent && t.received ? `, ${inr(t.received)} in` : ""}</span>
          </span>
          <span className="day-kinds" aria-hidden="true">{kinds.slice(0, 3).map((x) => <i key={x.id}><TxIcon tx={x} size={15} /></i>)}</span>
          <CaretRight className="pulse-caret" size={16} weight="bold" aria-hidden /><Tick />
        </button>
      ) : quiet ? (
        <div className="pulse-main calm">
          <span className="disc leaf"><Leaf size={22} weight="fill" aria-hidden /></span>
          <span className="pulse-text"><small>Today {flame}</small><b>A no-spend day</b><span>Nicely done.</span></span>
          <button className="round small" aria-label="Undo, I did spend today" onClick={() => onQuiet(false)}><ArrowCounterClockwise size={18} weight="bold" aria-hidden /><Tick /></button>
        </div>
      ) : lateNight && before.length ? (
        <>
          <button className="pulse-main" onClick={() => onDay(yesterday)} aria-label={`Yesterday: ${inr(y.spent)} spent, ${plural(before.length, "tally", "tallies")}. Show on the dial`}>
            <span className="pulse-text">
              <small>Yesterday {flame}</small>
              <b>{y.spent ? `${inr(y.spent)} spent` : y.received ? `${inr(y.received)} received` : "Money moved"}</b>
              <span>{plural(before.length, "tally", "tallies")}. A new day has started.</span>
            </span>
            <CaretRight className="pulse-caret" size={16} weight="bold" aria-hidden /><Tick />
          </button>
          <div className="pulse-actions single"><button className="pill-button" onClick={onAdd}><Plus size={17} weight="bold" aria-hidden />Add something<Tick /></button></div>
        </>
      ) : evening ? (
        <div className="pulse-ask">
          <p className="pulse-text">
            <small>Today {flame}</small>
            <b>{streak.days > 1 ? `Keep your ${streak.days}-day streak` : "How did today go?"}</b>
            <span>Add what you spent, or mark today as a no-spend day.</span>
          </p>
          <div className="pulse-actions">
            <button className="pill-button strong" onClick={onAdd}><Plus size={17} weight="bold" aria-hidden />Add a tally<Tick /></button>
            <button className="pill-button" onClick={() => onQuiet(true)}><Leaf size={17} weight="fill" aria-hidden />Spent nothing<Tick /></button>
          </div>
        </div>
      ) : (
        <div className="pulse-ask">
          <p className="pulse-text">
            <small>Today {flame}</small>
            <b>{streak.days > 1 ? `Keep your ${streak.days}-day streak` : "Nothing added yet today"}</b>
            <span>Add spends as they happen. It takes a few seconds.</span>
          </p>
          <div className="pulse-actions">
            <button className="pill-button strong" onClick={onAdd}><Plus size={17} weight="bold" aria-hidden />Add a tally<Tick /></button>
          </div>
        </div>
      )}
      {usuals.length > 0 && (
        <div className="usuals" role="group" aria-label="Add again with one tap">
          {usuals.map((u) => (
            <button key={`${u.category}${u.amount}${u.accountId}${u.note}`} onClick={(e) => tap(u, e)} aria-label={`Add ${inr(u.amount)} ${u.note ?? u.category} again`}>
              <span className="disc"><CategoryIcon name={u.category} kind="spent" size={16} /></span>
              <span><b>{inr(u.amount)}</b><small>{u.note ?? u.category}</small></span><Tick />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
