"use client";

import { ArrowDown } from "@phosphor-icons/react";
import { useState } from "react";
import { joinTransfers, keepSeparate } from "@/lib/actions";
import { inr, showDate, type Pair } from "@/lib/calc";
import type { Money } from "@/lib/db";
import type { Account, Result } from "@/lib/types";
import { Sheet } from "./Sheet";

const day = (d: string) => showDate(d, { day: "numeric", month: "short" });

export function TransfersSheet({ pairs, accounts, send, onMoney, onClose }: { pairs: Pair[]; accounts: Account[]; send: <T extends object>(work: () => Promise<Result<T>>) => Promise<Result<T>>; onMoney: (m: Money) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  const act = async (work: typeof joinTransfers, list: Pair[]) => {
    if (busy) return;
    setBusy(true);
    setError("");
    const r = await send(() => work(list.map((p) => ({ out: p.out.id, in: p.in.id }))));
    setBusy(false);
    if (r.ok) onMoney(r.money);
    else setError(r.error);
  };
  return (
    <Sheet title="Possible transfers" onClose={onClose}>
      {pairs.length ? (
        <>
          <p className="form-hint">The same amount left one account and reached another. If you moved it yourself, it isn’t spending or income.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          {pairs.map((p) => (
            <article key={p.out.id} className="pair">
              <h3>{inr(p.out.amount)}</h3>
              <p><b>{name.get(p.out.accountId)}</b><span>{p.out.note ?? p.out.category}, {day(p.out.date)}</span></p>
              <ArrowDown size={18} weight="bold" aria-hidden />
              <p><b>{name.get(p.in.accountId)}</b><span>{p.in.note ?? p.in.category}, {day(p.in.date)}</span></p>
              <div><button disabled={busy} onClick={() => act(keepSeparate, [p])}>Not a transfer</button><button className="yes" disabled={busy} onClick={() => act(joinTransfers, [p])}>I moved it</button></div>
            </article>
          ))}
          {pairs.length > 1 && <button className="primary block" disabled={busy} onClick={() => act(joinTransfers, pairs)}>I moved all {pairs.length}</button>}
        </>
      ) : <p className="quiet centre">All sorted. Transfers no longer count as spending or income.</p>}
    </Sheet>
  );
}
