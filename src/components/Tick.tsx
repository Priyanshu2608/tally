"use client";

import { TICK_ID, tapped } from "@/lib/haptics";

/**
 * Put inside a button to make it felt on iPhone. It covers the button invisibly; the tap still reaches the button
 * as usual, and the label passes the finger's own click on to the shared switch, which iOS answers with a tick.
 */
export function Tick() {
  return <label htmlFor={TICK_ID} className="tick-zone" aria-hidden="true" onClick={tapped} />;
}
