import { shiftDay } from "./calc.ts";

/** Avatars are an animal on a colour, stored as "animal.colour". New profiles get one at random. */
export const ANIMALS = ["🦊", "🐼", "🐨", "🐯", "🦁", "🐸", "🐵", "🐧", "🦉", "🐙", "🦄", "🐰", "🐻", "🐶", "🐱", "🐹", "🦋", "🐢", "🐳", "🦜"];
export const BACKDROPS = [
  ["#ffc08a", "#ff7a45"], ["#9fd8ff", "#3f84ff"], ["#c3f59a", "#2fb563"], ["#ffe08a", "#ffa62e"],
  ["#dcbcff", "#8f5cff"], ["#ffb0d2", "#ff4f93"], ["#8ff0e2", "#12a998"], ["#cfd5ff", "#6b78ff"],
];
export const AVATAR = /^(\d{1,2})\.(\d)$/;

export function readAvatar(avatar: string | null | undefined): { animal: string; from: string; to: string; a: number; c: number } {
  const m = AVATAR.exec(avatar ?? "");
  const a = m ? Number(m[1]) % ANIMALS.length : 0;
  const c = m ? Number(m[2]) % BACKDROPS.length : 0;
  return { animal: ANIMALS[a], from: BACKDROPS[c][0], to: BACKDROPS[c][1], a, c };
}

/** A different animal on a different colour from the one given, so a shuffle always visibly changes. */
export function randomAvatar(not?: string | null): string {
  const before = not ? readAvatar(not) : null;
  let a = Math.floor(Math.random() * ANIMALS.length);
  let c = Math.floor(Math.random() * BACKDROPS.length);
  if (before && a === before.a) a = (a + 1 + Math.floor(Math.random() * (ANIMALS.length - 1))) % ANIMALS.length;
  if (before && c === before.c) c = (c + 1) % BACKDROPS.length;
  return `${a}.${c}`;
}

export const ROLES = [
  { value: "student", label: "Student", emoji: "🎓" },
  { value: "working", label: "Working", emoji: "💼" },
  { value: "business", label: "Own business", emoji: "🏪" },
  { value: "freelance", label: "Freelance", emoji: "💻" },
  { value: "home", label: "Running a home", emoji: "🏡" },
  { value: "other", label: "Something else", emoji: "✨" },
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

/** One line under the greeting. Chosen afresh each time the app opens, from what fits the moment. */
export function nudge(o: { hour: number; logged: boolean; streak: number; role: Role | null; birthday: number | null }, pick = Math.random()): string {
  const lines: string[] = [];
  if (o.birthday !== null && o.birthday <= 14 && o.birthday > 0) lines.push(`${o.birthday === 1 ? "Birthday tomorrow" : `Birthday in ${o.birthday} days`}. The party’s on you, so save a little.`);
  if (o.logged) {
    lines.push("Nicely kept today. Anything else to add?", "On top of it. Your future self says thanks.", "Every rupee noted is a rupee you can see.");
    if (o.streak >= 3) lines.push(`${o.streak} days in a row. Don’t break the chain.`);
  } else {
    if (o.streak >= 2) lines.push(`Keep your ${o.streak}-day streak alive. One tally does it.`);
    if (o.hour < 11) lines.push("Morning chai counts too. Tally it.", "Start the day knowing what’s left.");
    else if (o.hour < 16) lines.push("Lunch done? Add it before it slips your mind.", "Paid by UPI? Add it while you remember.");
    else if (o.hour < 21) lines.push("Anything spent on the way home?", "Evening snacks count. Just saying.");
    else lines.push("Before bed: anything to add from today?", "Close the day in five seconds.");
    lines.push("Small spends add up. Catch them here.", "Know where it goes, keep more of it.", "A quick tally now beats a month-end mystery.");
  }
  if (o.role === "student") lines.push("Canteen, xerox, recharge: they all count.", "Pocket money lasts longer when you watch it.");
  if (o.role === "working") lines.push("Salary goes fast. See exactly where.", "Office lunches add up quicker than you think.");
  if (o.role === "business" || o.role === "freelance") lines.push("Keep your own spending apart from work money.", "Paid yourself this month? Tally it.");
  if (o.role === "home") lines.push("Groceries, milk, gas: the house runs on tallies.", "Running a home is a budget job. You’ve got this.");
  return lines[Math.min(lines.length - 1, Math.floor(pick * lines.length))];
}

/** What the birthday card and notification say, or null when it isn't close. */
export function birthdayNote(birthday: string | null, now: string, name: string): { days: number; title: string; line: string } | null {
  if (!birthday) return null;
  const days = birthdayIn(birthday, now);
  if (days > 14) return null;
  if (days === 0) return { days, title: `Happy birthday, ${firstName(name)}!`, line: "Have a lovely day. Treats today, tallies tomorrow." };
  return {
    days,
    title: days === 1 ? "Your birthday is tomorrow" : `Your birthday is in ${days} days`,
    line: days <= 3 ? "Party’s on you. Hope the savings are ready!" : "Party’s on you, so buckle up and save a little each day.",
  };
}

/** Morning notifications a week before, the day before, and on the day. */
export function birthdayNotices(birthday: string | null, now: string, name: string) {
  if (!birthday) return [];
  const days = birthdayIn(birthday, now);
  const on = shiftDay(now, days);
  if (days === 7) return [{ key: `birthday:${on}:7`, text: "Your birthday is a week away. The party’s on you, so go easy and save up this week.", open: "today" as const }];
  if (days === 1) return [{ key: `birthday:${on}:1`, text: "Birthday tomorrow! Hope you’ve saved for the treats.", open: "today" as const }];
  if (days === 0) return [{ key: `birthday:${on}:0`, text: `Happy birthday, ${firstName(name)}! Enjoy today.`, open: "today" as const }];
  return [];
}
