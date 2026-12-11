"use client";

let label: HTMLLabelElement | null = null;

/**
 * A light tap felt in the hand. Safari on iPhone has no vibration API, but toggling a native switch
 * gives the same tick the system uses, so a hidden one is flipped. Elsewhere it vibrates, or does nothing.
 */
export function haptic(strong = false) {
  if (typeof document === "undefined") return;
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(strong ? [12, 40, 12] : 8);
    return;
  }
  if (!label) {
    label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.append(input);
    document.body.append(label);
  }
  label.click();
  if (strong) setTimeout(() => label?.click(), 70);
}
