"use client";

import { Cake } from "@phosphor-icons/react";
import { birthdayNote } from "@/lib/profile";

/** Shown for the fortnight before a birthday, and on the day. */
export function BirthdayCard({ birthday, now, name }: { birthday: string | null; now: string; name: string }) {
  const note = birthdayNote(birthday, now, name);
  if (!note) return null;
  return (
    <section className="birthday">
      <span className="disc"><Cake size={20} weight="regular" aria-hidden /></span>
      <span className="pulse-text"><b>{note.title}</b><span>{note.line}</span></span>
    </section>
  );
}
