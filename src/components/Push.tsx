"use client";

import { CaretLeft } from "@phosphor-icons/react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";

/** A full-screen page that slides in from the right, as in iPhone Settings. Swipe from the left edge to go back. `covered` is for a page pushed on top; `still` for a sheet, which leaves it in place. */
export function Push({ title, onBack, side, covered, still, children }: { title: string; onBack: () => void; side?: ReactNode; covered?: boolean; still?: boolean; children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = () => {
    if (leaving) return;
    page.current!.style.transform = "";
    page.current!.style.transition = "";
    setLeaving(true);
    setTimeout(onBack, 300);
  };
  const move = (e: PointerEvent) => {
    if (start.current !== null) page.current!.style.transform = `translateX(${Math.max(0, e.clientX - start.current)}px)`;
  };
  const end = (e: PointerEvent) => {
    if (start.current === null) return;
    const dx = e.clientX - start.current;
    start.current = null;
    page.current!.style.transition = "";
    if (dx > 100) leave();
    else page.current!.style.transform = "";
  };
  return (
    <div className={`push${leaving ? " leaving" : ""}${covered ? " covered" : ""}`} ref={page} role="dialog" aria-label={title} inert={covered || still}>
      <header className="push-head">
        <button className="round" aria-label="Back" onClick={leave}><CaretLeft size={20} weight="bold" /></button>
        <h1>{title}</h1>
        <span>{side}</span>
      </header>
      <div className="push-body">{children}</div>
      <div
        className="edge"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = e.clientX; page.current!.style.animation = "none"; page.current!.style.transition = "none"; }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      />
    </div>
  );
}
