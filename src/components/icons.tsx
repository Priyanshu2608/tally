"use client";

import {
  ArrowsLeftRight, Bag, Bank, Basket, Coins, CreditCard, DotsThree, ForkKnife, HandCoins, Heartbeat, House, Lightning, Money, Percent, Taxi, Ticket, Wallet, ArrowUUpLeft, type Icon,
} from "@phosphor-icons/react";
import type { AccountType, Tx } from "@/lib/types";

const CATEGORY: Record<string, Icon> = {
  Food: ForkKnife, Groceries: Basket, Travel: Taxi, Shopping: Bag, Bills: Lightning, Health: Heartbeat, Fun: Ticket, Rent: House,
  Salary: Money, Refund: ArrowUUpLeft, "From someone": HandCoins, Interest: Percent, Other: DotsThree,
};
const ACCOUNT: Record<AccountType, Icon> = { bank: Bank, card: CreditCard, wallet: Wallet, cash: Coins };

export function CategoryIcon({ name, size = 22 }: { name: string | null; size?: number }) {
  const I = CATEGORY[name ?? ""] ?? DotsThree;
  return <I size={size} weight={I === DotsThree ? "bold" : "fill"} aria-hidden />;
}
export function TxIcon({ tx }: { tx: Tx }) {
  return tx.kind === "transfer" ? <ArrowsLeftRight size={20} weight="bold" aria-hidden /> : <CategoryIcon name={tx.category} size={20} />;
}
export function AccountIcon({ type, size = 20 }: { type: AccountType; size?: number }) {
  const I = ACCOUNT[type];
  return <I size={size} weight="fill" aria-hidden />;
}
