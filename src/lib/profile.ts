import { shiftDay } from "./calc.ts";

/** Avatars are the person's initials on a muted colour, stored as "0.colour". New profiles get a colour at random. */
export const TONES = [
  { name: "Slate", colour: "#4f6d8f" }, { name: "Teal", colour: "#2f7d74" }, { name: "Indigo", colour: "#5a5fa8" }, { name: "Plum", colour: "#7d4f7a" },
  { name: "Sage", colour: "#5f7f5a" }, { name: "Clay", colour: "#a0634a" }, { name: "Graphite", colour: "#4a4f57" }, { name: "Ochre", colour: "#94763a" },
];
export const AVATAR = /^(\d{1,2})\.(\d)$/;

export function readAvatar(avatar: string | null | undefined): { colour: string; c: number } {
  const m = AVATAR.exec(avatar ?? "");
  const c = m ? Number(m[2]) % TONES.length : 0;
  return { colour: TONES[c].colour, c };
}

export const toneAvatar = (c: number) => `0.${c}`;

/** A colour other than the one given. */
export function randomAvatar(not?: string | null): string {
  const before = not ? readAvatar(not).c : -1;
  let c = Math.floor(Math.random() * TONES.length);
  if (c === before) c = (c + 1) % TONES.length;
  return toneAvatar(c);
}

/** Up to two initials, from the first and last words of the name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const first = [...words[0]][0] ?? "";
  const last = words.length > 1 ? [...words[words.length - 1]][0] ?? "" : "";
  return (first + last).toUpperCase();
}

export const ROLES = [
  { value: "student", label: "Student" },
  { value: "working", label: "Salaried" },
  { value: "business", label: "Business owner" },
  { value: "freelance", label: "Self-employed" },
  { value: "home", label: "Homemaker" },
  { value: "other", label: "Other" },
] as const;
export type Role = (typeof ROLES)[number]["value"];

export type Profile = { name: string; avatar: string | null; role: Role | null; birthday: string | null };

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Days until the next birthday, 0 on the day itself. 29 February is kept on 28 February in other years. */
export function birthdayIn(birthday: string, now: string): number {
  const [, m, d] = birthday.split("-").map(Number);
  const on = (year: number) => {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const day = m === 2 && d === 29 && !leap ? 28 : d;
    return `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };
  const year = Number(now.slice(0, 4));
  const next = on(year) >= now ? on(year) : on(year + 1);
  let days = 0;
  for (let at = now; at < next; at = shiftDay(at, 1)) days++;
  return days;
}

/** "Good morning", "Good afternoon" or "Good evening" for an hour in India, and a plain "Hello" in the small hours. */
export function greeting(hour: number): string {
  return hour < 4 ? "Hello" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** What the birthday card and notification say, or null when it isn't close. */
export function birthdayNote(birthday: string | null, now: string, name: string): { days: number; title: string; line: string } | null {
  if (!birthday) return null;
  const days = birthdayIn(birthday, now);
  if (days > 14) return null;
  if (days === 0) return { days, title: `Happy birthday, ${firstName(name)}`, line: "Best wishes for the year ahead." };
  return {
    days,
    title: days === 1 ? "Your birthday is tomorrow" : `Your birthday is in ${days} days`,
    line: days <= 3 ? "Plan the day’s spending in advance." : "A good time to set some money aside for it.",
  };
}

/** Morning notifications a week before, the day before, and on the day. */
export function birthdayNotices(birthday: string | null, now: string, name: string) {
  if (!birthday) return [];
  const days = birthdayIn(birthday, now);
  const on = shiftDay(now, days);
  if (days === 7) return [{ key: `birthday:${on}:7`, text: "Your birthday is one week away. Consider setting some money aside for it.", open: "today" as const }];
  if (days === 1) return [{ key: `birthday:${on}:1`, text: "Your birthday is tomorrow. Plan the day’s spending in advance.", open: "today" as const }];
  if (days === 0) return [{ key: `birthday:${on}:0`, text: `Happy birthday, ${firstName(name)}. Best wishes from Tally.`, open: "today" as const }];
  return [];
}
