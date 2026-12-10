import { ImageResponse } from "next/og";
import { engrave, swell } from "@/lib/notes";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  const days = Array.from({ length: 31 }, (_, i) => [0.2, 0.9, 0.3, 0.15, 0.6, 0.25, 1, 0.4, 0.1, 0.5][i % 10]);
  const field = swell(days, 1, 220);
  const paths = Array.from({ length: 9 }, (_, k) => `<path d="${engrave(field, k / 8, 31, 12, 26, 90)}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#0a5f6b"/><g fill="none" stroke="#d9f3f5" stroke-width="1.7">${paths}</g><circle cx="90" cy="90" r="13" fill="#ffffff"/></svg>`;
  // eslint-disable-next-line jsx-a11y/alt-text -- drawn by the image generator, not the page
  return new ImageResponse(<img width={180} height={180} src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} />, size);
}
