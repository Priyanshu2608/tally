"use client";

import { DotsSixVertical } from "@phosphor-icons/react";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { inr } from "@/lib/calc";
import type { Category } from "@/lib/types";
import { Glyph } from "./icons";

const ROW = 64;

/** Drag the handle to reorder, or focus it and use the arrow keys. The order is the one used in quick add. */
export function CategoryList({ categories, onOpen, onOrder }: { categories: Category[]; onOpen: (c: Category) => void; onOrder: (list: Category[]) => void }) {
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const start = useRef(0);
  const clamp = (n: number) => Math.max(0, Math.min(categories.length - 1, n));
  const to = drag ? clamp(drag.from + Math.round(drag.dy / ROW)) : 0;
  const move = (from: number, at: number) => {
    if (from === at) return;
    const next = [...categories];
    next.splice(at, 0, ...next.splice(from, 1));
    onOrder(next);
  };
  const shift = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= to) return -ROW;
    return i < drag.from && i >= to ? ROW : 0;
  };
  return (
    <ul className={`group sortable${drag ? " sorting" : ""}`}>
      {categories.map((c, i) => (
        <li key={c.id} className={drag?.from === i ? "held" : undefined} style={{ transform: shift(i) ? `translateY(${shift(i)}px)` : undefined }}>
          <button className="row" onClick={() => onOpen(c)}>
            <span className="disc"><Glyph icon={c.icon} size={20} /></span>
            <span className="entry"><b>{c.name}</b>{(c.budget !== null || c.fixed) && <small>{[c.budget !== null && `${inr(c.budget)} a month`, c.fixed && "Paid once a month"].filter(Boolean).join(", ")}</small>}</span>
          </button>
          <button
            className="handle" aria-label={`Move ${c.name}`}
            onPointerDown={(e: PointerEvent<HTMLElement>) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = e.clientY; setDrag({ from: i, dy: 0 }); }}
            onPointerMove={(e) => drag && setDrag({ from: drag.from, dy: e.clientY - start.current })}
            onPointerUp={() => { if (drag) { move(drag.from, to); setDrag(null); } }}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={(e: KeyboardEvent) => { const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; if (by) { e.preventDefault(); move(i, clamp(i + by)); } }}
          ><DotsSixVertical size={24} weight="bold" aria-hidden /></button>
        </li>
      ))}
    </ul>
  );
}
