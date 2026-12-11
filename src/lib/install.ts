/** How this browser can add Tally to the home screen, worked out from the user agent. */
export type Platform = "ios" | "android" | "other";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __tallyInstall?: InstallEvent } }

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "other";
}

export const installed = () => matchMedia("(display-mode: standalone)").matches || Boolean((navigator as { standalone?: boolean }).standalone);

/** Whether Chrome has offered a one-tap install. */
export const canPrompt = () => Boolean(window.__tallyInstall);

/** Shows Chrome's own install dialog. True if the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = window.__tallyInstall;
  if (!e) return false;
  window.__tallyInstall = undefined;
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}

/** A short description of the device for feedback, such as "iPhone, iOS 18.2, Home Screen app, 393×852". */
export function describeDevice(): string {
  const ua = navigator.userAgent;
  const ios = /OS (\d+)[_.](\d+)/.exec(ua);
  const android = /Android ([\d.]+)/.exec(ua);
  const model = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : android ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Other";
  const os = /iPhone|iPad/.test(ua) && ios ? `iOS ${ios[1]}.${ios[2]}` : android ? `Android ${android[1]}` : "";
  const browser = /CriOS|Chrome/.test(ua) && !/Edg/.test(ua) ? "Chrome" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Edg/.test(ua) ? "Edge" : /Safari/.test(ua) ? "Safari" : "";
  return [model, os, installed() ? "Home Screen app" : browser, `${screen.width}×${screen.height}`].filter(Boolean).join(", ");
}
