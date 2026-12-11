"use client";

import {
  Airplane, ArrowsLeftRight, ArrowUUpLeft, Baby, Bag, Bank, Barbell, Basket, BeerStein, Bicycle, BookOpen, Briefcase, Bus, Car, Coffee, Coins, CreditCard, Desktop, DeviceMobile, DotsThree, Drop, FilmSlate, Flower,
  ForkKnife, GameController, GasPump, Gift, GraduationCap, HandCoins, HandsPraying, Heartbeat, House, Lightning, Money, MusicNotes, PawPrint, Percent, PiggyBank, Pill, Scissors, ShieldCheck, Star, Storefront, TShirt, Taxi, Ticket, Train, TrendUp,
  Users, Wallet, WifiHigh, Wrench, type Icon,
} from "@phosphor-icons/react";
import { createContext, useContext } from "react";
import { OTHER, type AccountType, type Category, type Tx } from "@/lib/types";

/** Keys are stored in the database, so they must never change meaning. */
const ICONS: Record<string, Icon> = {
  fork: ForkKnife, basket: Basket, taxi: Taxi, bag: Bag, bolt: Lightning, heart: Heartbeat, ticket: Ticket, house: House, coffee: Coffee, beer: BeerStein, shirt: TShirt, store: Storefront,
  car: Car, bus: Bus, train: Train, bicycle: Bicycle, plane: Airplane, fuel: GasPump, phone: DeviceMobile, wifi: WifiHigh, water: Drop, tools: Wrench, desktop: Desktop,
  pill: Pill, gym: Barbell, scissors: Scissors, film: FilmSlate, game: GameController, music: MusicNotes, book: BookOpen, study: GraduationCap, baby: Baby, pet: PawPrint, gift: Gift, flower: Flower,
  pray: HandsPraying, shield: ShieldCheck, people: Users, star: Star, money: Money, work: Briefcase, hand: HandCoins, percent: Percent, growth: TrendUp, pig: PiggyBank, return: ArrowUUpLeft, dots: DotsThree,
};
/** Each icon belongs to a colour family, so a category keeps one colour everywhere it appears. Styled in globals.css. */
const HUES: Record<string, string> = {
  fork: "orange", coffee: "orange", beer: "orange",
  basket: "green", flower: "green", money: "green", growth: "green", pig: "green", hand: "green",
  taxi: "blue", car: "blue", bus: "blue", train: "blue", bicycle: "blue", plane: "blue", fuel: "blue",
  bag: "pink", shirt: "pink", store: "pink", gift: "pink", scissors: "pink",
  bolt: "violet", phone: "violet", wifi: "violet", water: "violet", desktop: "violet", tools: "violet",
  heart: "red", pill: "red", gym: "red",
  ticket: "amber", film: "amber", game: "amber", music: "amber", star: "amber", percent: "amber",
  house: "teal", shield: "teal", return: "teal", pet: "teal", baby: "teal",
  book: "indigo", study: "indigo", work: "indigo", pray: "indigo", people: "indigo",
};
export const ICON_KEYS = Object.keys(ICONS).filter((k) => k !== "dots");
const ACCOUNT: Record<AccountType, Icon> = { bank: Bank, card: CreditCard, wallet: Wallet, cash: Coins };

export const CategoriesContext = createContext<Category[]>([]);
export const useCategories = () => useContext(CategoriesContext);

export function Glyph({ icon, size = 22 }: { icon: string; size?: number }) {
  const I = ICONS[icon] ?? DotsThree;
  return <I size={size} weight={I === DotsThree ? "bold" : "fill"} data-hue={HUES[icon]} aria-hidden />;
}
export function CategoryIcon({ name, kind, size }: { name: string | null; kind: Category["kind"]; size?: number }) {
  const all = useCategories();
  return <Glyph icon={all.find((c) => c.kind === kind && c.name === (name ?? OTHER))?.icon ?? "dots"} size={size} />;
}
export function TxIcon({ tx, size = 20 }: { tx: Tx; size?: number }) {
  return tx.kind === "transfer" ? <ArrowsLeftRight size={size} weight="bold" aria-hidden /> : <CategoryIcon name={tx.category} kind={tx.kind} size={size} />;
}
export function AccountIcon({ type, size = 20 }: { type: AccountType; size?: number }) {
  const I = ACCOUNT[type];
  return <I size={size} weight="fill" aria-hidden />;
}
