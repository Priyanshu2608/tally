import type { CSSProperties } from "react";

/** Colours taken from Indian banknotes. light/dark are for marks on each theme; deep carries white text. */
const NOTES = [
  { light: "#76821a", dark: "#c3cf55", deep: "#56600f" }, // ₹20
  { light: "#6e69ae", dark: "#aaa6e6", deep: "#4c4985" }, // ₹100
  { light: "#b86d00", dark: "#f5b13d", deep: "#8a5200" }, // ₹200
  { light: "#8b5638", dark: "#d9a07c", deep: "#69402a" }, // ₹10
  { light: "#626b5c", dark: "#aeb8a6", deep: "#495044" }, // ₹500
  { light: "#0b8494", dark: "#4fcbda", deep: "#0a5f6b" }, // ₹50
];

export const tint = (n: number) => {
  const c = NOTES[((n % 6) + 6) % 6];
  return { "--t-l": c.light, "--t-d": c.dark, "--t-deep": c.deep } as CSSProperties;
};
export const monthTint = (month: string) => tint(Number(month.slice(5, 7)) - 1);
/** Accounts start from the ₹50 teal and walk backwards, so neighbouring cards never match. */
export const accountTint = (index: number) => tint(5 - index);

/** How far the engraving swells at each of `samples` points around the dial, from one value per day. */
export function swell(days: number[], top: number, samples: number): number[] {
  const n = days.length;
  const v = days.map((d) => Math.min(1, d / top) ** 0.7);
  return Array.from({ length: samples }, (_, i) => {
    const p = (i / samples) * n;
    let sum = 0;
    for (let d = 0; d < n; d++) {
      const gap = Math.abs(p - d - 0.5);
      const near = Math.min(gap, n - gap);
      if (near < 2) sum += v[d] * Math.exp(-((near / 0.62) ** 2));
    }
    return Math.min(1.1, sum);
  });
}

/** One closed engraved line. `u` runs from 0 (inner edge) to 1 (outer edge). */
export function engrave(field: number[], u: number, inner: number, base: number, amp: number, centre: number): string {
  const n = field.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = inner + u * (base + amp * field[i]) + 2.4 * Math.sin(((i / n) * 24 + u * 1.6) * Math.PI * 2) * (0.35 + u * 0.65);
    d += `${i ? "L" : "M"}${(centre + r * Math.cos(a)).toFixed(1)} ${(centre + r * Math.sin(a)).toFixed(1)}`;
  }
  return d + "Z";
}
