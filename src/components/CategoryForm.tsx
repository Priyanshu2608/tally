"use client";

import { useRef, useState } from "react";
import { newId } from "@/lib/browser";
import { toPaise } from "@/lib/calc";
import { OTHER, type Category, type Result } from "@/lib/types";
import { Glyph, ICON_KEYS } from "./icons";
import { Sheet } from "./Sheet";

export function CategoryForm({ category, kind, used, onSave, onDelete, onClose }: {
  category: Category | null; kind: Category["kind"]; used: number; onSave: (c: Category) => Promise<Result>; onDelete: (c: Category) => Promise<Result>; onClose: () => void;
}) {
  const [id] = useState(() => category?.id ?? newId());
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState(category?.icon ?? "star");
  const [budget, setBudget] = useState(category?.budget ? String(category.budget / 100) : "");
  const [fixed, setFixed] = useState(category?.fixed ?? false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const locked = category?.name === OTHER;

  const submit = async (work: () => Promise<Result>) => {
    if (busy.current) return;
    busy.current = true;
    setError("");
    const r = await work();
    busy.current = false;
    if (!r.ok) setError(r.error);
  };
  const save = () => {
    const paise = budget.trim() ? toPaise(budget) : null;
    if (!name.trim()) return setError("Give the category a name.");
    if (budget.trim() && !paise) return setError("Enter the budget as a number, such as 3000, or leave it blank.");
    void submit(() => onSave({ id, kind, name: name.trim(), icon, budget: paise, fixed }));
  };

  return (
    <Sheet title={category ? "Edit category" : kind === "spent" ? "New spending category" : "New income category"} onClose={onClose} action={<button className="text-button strong" onClick={save}>Save</button>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="cat-preview"><span className="disc"><Glyph icon={icon} size={38} /></span></div>
        <div className="fields">
          <label><span>Name</span><input maxLength={20} placeholder="Such as Pets" disabled={locked} value={name} onChange={(e) => setName(e.target.value)} /></label>
          {kind === "spent" && <label><span>Monthly budget</span><input inputMode="decimal" placeholder="No limit" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>}
          {kind === "spent" && <label><span>Paid once a month</span><input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /></label>}
        </div>
        {kind === "spent" && <p className="form-hint">Turn on “Paid once a month” for things like rent, so they don’t make your daily spending look faster than it is.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {!locked && (
          <div className="icon-grid" role="group" aria-label="Icon">
            {ICON_KEYS.map((k) => <button type="button" key={k} aria-label={k} aria-pressed={icon === k} onClick={() => setIcon(k)}><Glyph icon={k} size={24} /></button>)}
          </div>
        )}
        {category && !locked && (
          sure ? (
            <>
              <p className="form-hint">{used ? `Its ${used} ${used === 1 ? "entry moves" : "entries move"} to Other. Nothing else changes.` : "No entries use it."}</p>
              <button type="button" className="danger" onClick={() => submit(() => onDelete(category))}>Yes, delete {category.name}</button>
            </>
          ) : <button type="button" className="danger" onClick={() => setSure(true)}>Delete category</button>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
