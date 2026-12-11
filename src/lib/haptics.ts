"use client";

export const TICK_ID = "tally-tick";
let lastTap = 0;

/**
 * Safari on iPhone has no vibration API. Toggling a native switch gives the system's own tick, but since iOS 26.5
 * only when the person's finger does the toggling. So buttons carry an invisible label for one shared switch
 * (see Tick), and a real tap on it flips the switch. This mounts that switch once.
 */
export function mountTick() {
  if (document.getElementById(TICK_ID)) return;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = TICK_ID;
  input.setAttribute("switch", "");
  input.setAttribute("aria-hidden", "true");
  // Laid out at its own size so WebKit keeps a real switch behind it, but never seen, reached or focused.
  input.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;z-index:-1;margin:0";
  document.body.append(input);
}

/** Called by a Tick label when a finger taps it, so the fallback below doesn't tick a second time. */
export const tapped = () => { lastTap = performance.now(); };

/**
 * A tap felt in the hand where there is no Tick to carry it: Android vibrates; iPhones before iOS 26.5
 * accept a switch flipped by code. Newer iPhones ignore that, so on them only Tick buttons are felt.
 */
export function haptic(strong = false) {
  if (typeof document === "undefined") return;
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(strong ? [12, 40, 12] : 8);
    return;
  }
  if (performance.now() - lastTap < 150) return;
  const input = document.getElementById(TICK_ID);
  input?.click();
  if (strong) setTimeout(() => input?.click(), 70);
}
