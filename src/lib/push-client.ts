import { turnOff, turnOn } from "./push-actions";
import type { Result } from "./types";

export const installed = () => matchMedia("(display-mode: standalone)").matches || Boolean((navigator as { standalone?: boolean }).standalone);

/** iPhones only offer notifications to apps opened from the Home Screen. */
export function pushSupport(): "yes" | "install" | "blocked" | "no" {
  if ("PushManager" in window && "Notification" in window && "serviceWorker" in navigator) return Notification.permission === "denied" ? "blocked" : "yes";
  return /iPhone|iPad/.test(navigator.userAgent) && !installed() ? "install" : "no";
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Must be called straight from a tap: the permission question comes first, before anything slow. */
export async function enablePush(key: string): Promise<Result> {
  try {
    if ((await Notification.requestPermission()) !== "granted") return { ok: false, error: "Notifications weren’t allowed. You can change this in your phone’s Settings, under Notifications, Tally." };
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    const old = await reg.pushManager.getSubscription();
    if (old) await old.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    return await turnOn(sub.toJSON());
  } catch (e) {
    console.error(e);
    return { ok: false, error: "Notifications couldn’t be turned on. Please try again." };
  }
}

export async function disablePush(): Promise<Result> {
  const r = await turnOff();
  if (r.ok) await navigator.serviceWorker.getRegistration().then((reg) => reg?.pushManager.getSubscription()).then((s) => s?.unsubscribe()).catch(() => null);
  return r;
}
