import "server-only";
import { z } from "zod";
import { LockedError, Problem } from "./auth";
import type { Result } from "./types";

/** Turns anything that goes wrong into a message for the screen, without leaking details. */
export async function run<T extends object = object>(work: () => Promise<T | void>): Promise<Result<T>> {
  try {
    return { ok: true, ...((await work()) ?? ({} as T)) };
  } catch (e) {
    if (e instanceof LockedError) return { ok: false, locked: true, error: "Tally is locked." };
    if (e instanceof Problem) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: "Something in that entry isn't valid." };
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
