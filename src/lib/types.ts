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

export const SPEND_CATEGORIES = ["Food", "Groceries", "Travel", "Shopping", "Bills", "Health", "Fun", "Rent", "Other"];
export const INCOME_CATEGORIES = ["Salary", "Refund", "From someone", "Interest", "Other"];
export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "bank", label: "Bank" },
  { value: "card", label: "Credit card" },
  { value: "wallet", label: "Wallet" },
  { value: "cash", label: "Cash" },
];
