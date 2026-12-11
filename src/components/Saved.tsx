"use client";

import { Flame } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { inr } from "@/lib/calc";

export type Saving = { amount: number; line: string; extra?: string; x: number; y: number; state: "saving" | "saved" };

/** Colour floods out from the tapped category. The tick is only drawn once the entry is really stored. */
export function Saved({ saving, onDone }: { saving: Saving; onDone: () => void }) {
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (saving.state !== "saved") return;
    const t = setTimeout(() => done.current(), saving.extra ? 1900 : 1450);
    return () => clearTimeout(t);
  }, [saving.state, saving.extra]);
  return (
    <button className={`saved ${saving.state}`} style={{ "--x": `${saving.x}px`, "--y": `${saving.y}px` } as React.CSSProperties} aria-label={saving.state === "saved" ? "Saved. Continue" : "Saving"} onClick={() => saving.state === "saved" && onDone()}>
      <span className="saved-mark" aria-hidden="true">
        {/* Rings spread out like the engraving on a note. */}
        <i /><i /><i />
        <svg viewBox="0 0 96 96" width="112"><circle cx="48" cy="48" r="44" /><path d="M29 49.5 42.5 63 68 35.5" /></svg>
      </span>
      <b>{inr(saving.amount)}</b>
      <span>{saving.line}</span>
      {saving.extra && <em><Flame size={16} weight="fill" aria-hidden />{saving.extra}</em>}
    </button>
  );
}
