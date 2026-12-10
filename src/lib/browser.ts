import { unstable_isUnrecognizedActionError } from "next/navigation";

/** After an update, a screen loaded before it asks the server for things that no longer exist. Only a reload helps. */
export const isOutdated = (e: unknown) => unstable_isUnrecognizedActionError(e);

export function applyTheme(theme: string) {
  const root = document.documentElement;
  if (theme === "auto") delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (theme === "auto") localStorage.removeItem("tally-theme");
    else localStorage.setItem("tally-theme", theme);
  } catch {}
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const dark = theme === "auto" ? m.media.includes("dark") : theme === "dark";
    m.content = dark ? "#000000" : "#eef0ec";
  });
}

/** crypto.randomUUID only exists on https and localhost; the phone demo runs on plain http. */
export function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Plain http (the Wi-Fi demo) has no clipboard access, so the older way is used.
    const t = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(t);
    t.select();
    document.execCommand("copy");
    t.remove();
  }
}
