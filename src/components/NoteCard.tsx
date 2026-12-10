"use client";

import { accountTint } from "@/lib/notes";
import { inr } from "@/lib/calc";
import { ACCOUNT_TYPES, type Account } from "@/lib/types";
import { AccountIcon } from "./icons";

const W = 360;
const waves = (index: number) =>
  Array.from({ length: 17 }, (_, k) => {
    let d = "";
    for (let x = 0; x <= W; x += 6) {
      const t = x / W;
      const y = 118 + (k - 8) * (3 + 7 * Math.sin(Math.PI * (t * 1.5 + index * 0.23)) ** 2) + 15 * Math.sin(Math.PI * 2 * (t * (1.6 + (index % 3) * 0.4) + k * 0.018 + index * 0.31));
      d += `${x ? "L" : "M"}${x} ${y.toFixed(1)}`;
    }
    return d;
  });

export function NoteCard({ account, index, balance }: { account: Account; index: number; balance: number }) {
  const owed = account.type === "card" && balance < 0;
  return (
    <span className="note" style={accountTint(index)}>
      <svg viewBox={`0 0 ${W} 210`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">{waves(index).map((d, i) => <path key={i} d={d} />)}</svg>
      <span className="note-top"><AccountIcon type={account.type} /><b>{account.name}</b><span>{owed ? `${inr(-balance)} owed` : inr(balance)}</span></span>
      <span className="note-foot"><span>{ACCOUNT_TYPES.find((t) => t.value === account.type)!.label}</span>{account.last4 && <span>•••• {account.last4}</span>}</span>
    </span>
  );
}
