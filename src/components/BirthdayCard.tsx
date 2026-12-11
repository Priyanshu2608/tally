"use client";

import { birthdayNote } from "@/lib/profile";

const BITS = ["🎉", "🎈", "✨", "🎂", "🥳", "🎊"];

/** Shown for the fortnight before a birthday, with a little celebration on the day itself. */
export function BirthdayCard({ birthday, now, name }: { birthday: string | null; now: string; name: string }) {
  const note = birthdayNote(birthday, now, name);
  if (!note) return null;
  return (
    <section className={`birthday${note.days === 0 ? " today" : ""}`}>
      {note.days === 0 && <div className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties}>{BITS[i % BITS.length]}</i>)}</div>}
      <span className="cake" aria-hidden="true">🎂</span>
      <span className="pulse-text"><b>{note.title}</b><span>{note.line}</span></span>
      {note.days > 0 && <span className="count"><b>{note.days}</b><small>{note.days === 1 ? "day" : "days"}</small></span>}
    </section>
  );
}
