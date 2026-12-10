"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

/** An iOS-style sheet: slides up, and closes by swiping the header down, tapping outside or pressing Escape. */
export function Sheet({ title, onClose, action, children }: { title: string; onClose: () => void; action?: ReactNode; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number } | null>(null);
  const closing = useRef(false);
  const [leaving, setLeaving] = useState(false);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (panel.current) panel.current.style.transform = "";
    setLeaving(true);
    setTimeout(onClose, 260);
  }, [onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);

  const down = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, t: e.timeStamp };
    panel.current!.style.transition = "none";
  };
  const move = (e: PointerEvent) => {
    if (drag.current) panel.current!.style.transform = `translateY(${Math.max(0, e.clientY - drag.current.y)}px)`;
  };
  const up = (e: PointerEvent) => {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.y;
    const speed = dy / Math.max(1, e.timeStamp - drag.current.t);
    drag.current = null;
    panel.current!.style.transition = "";
    if (dy > 120 || (dy > 24 && speed > 0.5)) close();
    else panel.current!.style.transform = "";
  };

  return (
    <div className={`sheet-layer${leaving ? " leaving" : ""}`}>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <header className="sheet-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span className="grabber" />
          <button className="text-button" onClick={close}>Close</button>
          <h2>{title}</h2>
          <span className="sheet-action">{action}</span>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
