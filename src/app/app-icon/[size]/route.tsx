import { ImageResponse } from "next/og";
import { engrave, swell } from "@/lib/notes";

const SIZES = [192, 512];

/** The app icon at the sizes Android needs to install Tally, drawn like the iPhone one. */
export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = Number((await params).size);
  if (!SIZES.includes(n)) return new Response("Not found", { status: 404 });
  const days = Array.from({ length: 31 }, (_, i) => [0.2, 0.9, 0.3, 0.15, 0.6, 0.25, 1, 0.4, 0.1, 0.5][i % 10]);
  const field = swell(days, 1, 220);
  const paths = Array.from({ length: 9 }, (_, k) => `<path d="${engrave(field, k / 8, 31, 12, 26, 90)}"/>`).join("");
  // Drawn at 180 and scaled, with the art kept inside the safe circle Android may crop to.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="-18 -18 216 216"><rect x="-18" y="-18" width="216" height="216" fill="#0a5f6b"/><g fill="none" stroke="#d9f3f5" stroke-width="1.7">${paths}</g><circle cx="90" cy="90" r="13" fill="#ffffff"/></svg>`;
  return new ImageResponse(
    // eslint-disable-next-line jsx-a11y/alt-text, @next/next/no-img-element -- drawn by the image generator, not the page
    <img width={n} height={n} src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} />,
    { width: n, height: n, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
