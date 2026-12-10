export type Kind = "spent" | "received" | "transfer";
export type AccountType = "bank" | "card" | "wallet" | "cash";

/** Money is always whole paise. Cards hold a negative balance when money is owed. */
export type Account = {
  id: string;
  name: string;
  type: AccountType;
  last4: string | null;
  opening: number;
  /** The balance this account should not fall below. */
  min: number | null;
};

export type Tx = {
  id: string;
  kind: Kind;
  amount: number;
  accountId: string;
  toAccountId: string | null;
  category: string | null;
  note: string | null;
  /** YYYY-MM-DD, in India time */
  date: string;
  createdAt: string;
};

export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string; locked?: boolean };

/** Entries refer to a category by name; the database renames them together. */
export type Category = {
  id: string;
  kind: "spent" | "received";
  name: string;
  icon: string;
  /** Paise a month, for spending categories only. */
  budget: number | null;
  /** Paid about once a month, like rent, so it says nothing about daily pace. */
  fixed: boolean;
};

export type Every = "week" | "month" | "quarter" | "year";

export type Bill = {
  id: string;
  name: string;
  /** Paise. Used until there is a real payment to go by. */
  amount: number;
  every: Every;
  /** Any one date it falls on. Later dates are counted from here. */
  due: string;
  category: string;
  accountId: string | null;
  /** The name it has on statements, in lower case. Null means it is recognised by category and amount. */
  match: string | null;
  /** The last due date ticked off or skipped by hand, and the day that was done. Payments up to that day are already counted. */
  settled: string | null;
  settledOn: string | null;
};

/** The catch-all. It cannot be renamed or deleted, because imports and deleted categories fall back to it. */
export const OTHER = "Other";
export const STARTERS: Omit<Category, "id" | "budget">[] = [
  ["spent", "Food", "fork"], ["spent", "Groceries", "basket"], ["spent", "Travel", "taxi"], ["spent", "Shopping", "bag"], ["spent", "Bills", "bolt", true],
  ["spent", "Health", "heart"], ["spent", "Fun", "ticket"], ["spent", "Rent", "house", true], ["spent", OTHER, "dots"],
  ["received", "Salary", "money"], ["received", "Refund", "return"], ["received", "From someone", "hand"], ["received", "Interest", "percent"], ["received", OTHER, "dots"],
].map(([kind, name, icon, fixed]) => ({ kind: kind as Category["kind"], name: name as string, icon: icon as string, fixed: fixed === true }));
export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "bank", label: "Bank" },
  { value: "card", label: "Credit card" },
  { value: "wallet", label: "Wallet" },
  { value: "cash", label: "Cash" },
];
