"use client";

import { CaretUp, CheckCircle, Circle } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { inr } from "@/lib/calc";
import { haptic } from "@/lib/haptics";
import { accountTint } from "@/lib/notes";
import type { Account } from "@/lib/types";
import { AccountIcon } from "./icons";
import { Tick } from "./Tick";

const BAR = 66;
const HEAD = 58;

/** Closed, it is one bar showing the chosen account. Open, the bar grows upwards into a list; the pick glides back into the bar. */
export function AccountPicker({ accounts, balance, label, value, onChange }: {
  accounts: Account[]; balance: Map<string, number>; label: string; value: string; onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const many = accounts.length > 1;

  const close = () => {
    clearTimeout(timer.current);
    panel.current?.scrollTo({ top: 0 });
    setOpen(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    // Escape closes the list first, not the whole sheet.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open]);

  const pick = (id: string) => {
    haptic();
    if (!open) return setOpen(true);
    onChange(id);
    // Let the tick land before the row travels.
    clearTimeout(timer.current);
    timer.current = setTimeout(close, 190);
  };

  return (
    <div className={`payer${open ? " open" : ""}`}>
      <div className="payer-scrim" onClick={close} />
      <div className="payer-panel" ref={panel} role="group" aria-label={label} style={{ height: open ? HEAD + accounts.length * BAR + 8 : BAR }}>
        <p className="payer-head" aria-hidden={!open}>{label}</p>
        {accounts.map((a, i) => {
          const on = a.id === value;
          const b = balance.get(a.id) ?? 0;
          return (
            <button
              key={a.id} className={`payer-row${on ? " on" : ""}`} inert={!open && !on} disabled={!many}
              aria-expanded={!open && many ? false : undefined} aria-pressed={open ? on : undefined} aria-label={open ? a.name : `${label}: ${a.name}`}
              style={{ ...accountTint(i), transform: `translateY(${open ? HEAD + i * BAR : on ? 0 : 26}px)`, transitionDelay: open && !on ? `${40 + i * 28}ms` : "0ms" }}
              onClick={() => pick(a.id)}
            >
              <span className="mini"><AccountIcon type={a.type} size={18} /></span>
              <span className="entry">
                <b>{a.name}{a.last4 && <em>•• {a.last4}</em>}</b>
                <small>{!open && on ? label : a.type === "card" && b < 0 ? `${inr(-b)} owed` : inr(b)}</small>
              </span>
              {many && <span className="payer-end">{!open ? <CaretUp size={18} weight="bold" /> : on ? <CheckCircle key="on" className="tick" size={26} weight="fill" /> : <Circle size={26} />}</span>}
              {many && <Tick />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
