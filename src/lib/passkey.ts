import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { passkeyCreate, passkeyCreateOptions, passkeyUse, passkeyUseOptions } from "./auth-actions";
import type { Result } from "./types";

export const faceName = () => (/iPhone/.test(navigator.userAgent) ? "Face ID" : /Mac/.test(navigator.userAgent) ? "Touch ID" : "your device lock");

/** Browsers only allow passkeys on https or localhost, so the Wi-Fi demo goes without. */
export async function canUsePasskey() {
  try {
    return window.isSecureContext && !/^[\d.]+$/.test(location.hostname) && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

const CANCELLED: Result = { ok: false, error: "" };
/** Closing the Face ID prompt is a choice, not an error, so it shows no message. */
function explain(e: unknown): Result {
  const name = (e as Error).name;
  if (name === "NotAllowedError" || name === "AbortError") return CANCELLED;
  if (name === "InvalidStateError") return { ok: false, error: "This device is already set up." };
  return { ok: false, error: "That didn't work. Please try again." };
}

export async function addPasskey(passcode: string | null): Promise<Result> {
  try {
    const o = await passkeyCreateOptions(passcode);
    return o.ok ? await passkeyCreate(await startRegistration({ optionsJSON: o.options })) : o;
  } catch (e) {
    return explain(e);
  }
}

export async function openWithPasskey(): Promise<Result> {
  try {
    const o = await passkeyUseOptions();
    return o.ok ? await passkeyUse(await startAuthentication({ optionsJSON: o.options })) : o;
  } catch (e) {
    return explain(e);
  }
}
