"use client";

import { Export, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

/** In a Safari tab the browser bars spoil the app, so iPhone visitors are shown how to install it. */
export function InstallHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    let seen = false;
    try { seen = localStorage.getItem("tally-install") === "seen"; } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows how the app was opened
    if (/iPhone/.test(navigator.userAgent) && !standalone && !seen) setShow(true);
  }, []);
  if (!show) return null;
  return (
    <aside className="install">
      <Export size={26} aria-hidden />
      <p><b>Use Tally full screen</b>In Safari, tap Share, then Add to Home Screen.</p>
      <button aria-label="Dismiss" onClick={() => { setShow(false); try { localStorage.setItem("tally-install", "seen"); } catch {} }}><X size={18} weight="bold" /></button>
    </aside>
  );
}
