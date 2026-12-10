import "server-only";
import { randomUUID } from "node:crypto";
import { daysIn, monthOf, shiftMonth, today } from "./calc";
import type { Query } from "./db";

/** Made-up entries for trying the app without using your own. */
export async function seedSample(db: { tx: <T>(work: (q: Query) => Promise<T>) => Promise<T> }, userId: string) {
  const [bank, second, card, cash] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const now = today();
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const daily: [string, string | null, number, number][] = [
    ["Food", "Chai", 15, 40], ["Food", "Lunch", 90, 240], ["Food", "Dinner order", 220, 520], ["Travel", "Auto", 40, 160], ["Travel", "Metro", 20, 60],
    ["Groceries", "Vegetables", 80, 350], ["Groceries", null, 150, 900], ["Shopping", "T-shirt", 399, 1299], ["Health", "Pharmacy", 60, 480], ["Fun", "Movie", 180, 450],
  ];
  await db.tx(async (q) => {
    await q(`update users set budget = 2800000, setup = 'done' where id = $1`, [userId]);
    const account = (id: string, name: string, type: string, last4: string | null, rupees: number, order: number) =>
      q(`insert into accounts (id, user_id, name, type, last4, opening, created_at) values ($1,$2,$3,$4,$5,$6, now() + $7 * interval '1 ms')`, [id, userId, name, type, last4, rupees * 100, order]);
    await account(bank, "Main bank", "bank", "4021", 18400, 1);
    await account(second, "Savings", "bank", "7716", 42000, 2);
    await account(card, "Credit card", "card", "9008", -2150, 3);
    await account(cash, "Cash", "cash", null, 1200, 4);

    const add = (date: string, kind: string, rupees: number, from: string, category: string | null, note: string | null, to: string | null = null, hour = 12) =>
      date <= now && q(
        `insert into transactions (id, user_id, kind, amount, account_id, to_account_id, category, note, date, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [randomUUID(), userId, kind, rupees * 100, from, to, category, note, date, `${date}T${String(hour).padStart(2, "0")}:00:00Z`],
      );
    for (const back of [-3, -2, -1, 0]) {
      const m = shiftMonth(monthOf(now), back);
      const on = (d: number) => `${m}-${String(d).padStart(2, "0")}`;
      await add(on(1), "received", 46000, bank, "Salary", null, null, 4);
      await add(on(2), "spent", 12000, bank, "Rent", null, null, 5);
      await add(on(3), "transfer", 5000, bank, null, "Monthly saving", second, 5);
      await add(on(4), "transfer", 1000, bank, null, "ATM", cash, 5);
      await add(on(5), "spent", 649, card, "Bills", "Mobile recharge", null, 6);
      await add(on(8), "spent", 1180, bank, "Bills", "Electricity", null, 6);
      await add(on(18), "transfer", 2400, bank, null, "Card bill", card, 6);
      for (let d = 1; d <= daysIn(m); d++) {
        for (let n = Math.floor(rand() * 4); n > 0; n--) {
          const [category, note, low, high] = pick(daily);
          const rupees = Math.round(low + rand() * (high - low));
          await add(on(d), "spent", rupees, rupees < 60 ? cash : pick([bank, bank, card]), category, note, null, 7 + n * 3);
        }
      }
    }
  });
}
