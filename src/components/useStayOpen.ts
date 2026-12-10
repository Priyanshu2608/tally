"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { checkIn, lockNow } from "@/lib/auth-actions";
import { isOutdated } from "@/lib/browser";

/** Keeps the session alive while the app is on screen, and locks it after the chosen time away. Returns true while the screen should be covered. */
export function useStayOpen(lockAfter: number | null, onWake?: () => void) {
  const router = useRouter();
  const [covered, setCovered] = useState(false);
  const wake = useRef(onWake);
  useEffect(() => { wake.current = onWake; });

  useEffect(() => {
    let left = 0;
    const check = async (returning = false) => {
      if (document.visibilityState !== "visible") return;
      const r = await checkIn().catch((e) => {
        // Coming back to the app is the one moment a reload interrupts nothing.
        if (returning && isOutdated(e)) location.reload();
        return null;
      });
      if (r && !r.ok && r.locked) router.refresh();
    };
    const timer = setInterval(() => void check(), 30_000);
    const change = async () => {
      if (document.visibilityState === "hidden") {
        left = Date.now();
        if (lockAfter === null) return;
        setCovered(true);
        if (lockAfter === 0) navigator.sendBeacon("/api/lock");
        return;
      }
      if (lockAfter !== null && left && Date.now() - left >= lockAfter * 1000) {
        await lockNow().catch((e) => isOutdated(e) && location.reload());
        return router.refresh();
      }
      setCovered(false);
      await check(true);
      wake.current?.();
    };
    document.addEventListener("visibilitychange", change);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", change);
    };
  }, [lockAfter, router]);
  return covered;
}
