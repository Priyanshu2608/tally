"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { checkIn, lockNow } from "@/lib/auth-actions";

/** Keeps the session alive while the app is on screen, and locks it after the chosen time away. Returns true while the screen should be covered. */
export function useStayOpen(lockAfter: number | null, onWake?: () => void) {
  const router = useRouter();
  const [covered, setCovered] = useState(false);
  const wake = useRef(onWake);
  useEffect(() => { wake.current = onWake; });

  useEffect(() => {
    let left = 0;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const r = await checkIn().catch(() => null);
      if (r && !r.ok && r.locked) router.refresh();
    };
    const timer = setInterval(check, 30_000);
    const change = async () => {
      if (document.visibilityState === "hidden") {
        left = Date.now();
        if (lockAfter === null) return;
        setCovered(true);
        if (lockAfter === 0) navigator.sendBeacon("/api/lock");
        return;
      }
      if (lockAfter !== null && left && Date.now() - left >= lockAfter * 1000) {
        await lockNow().catch(() => null);
        return router.refresh();
      }
      setCovered(false);
      await check();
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
