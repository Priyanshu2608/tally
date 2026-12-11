"use client";

import { DeviceMobile, DotsThreeVertical, Export, PlusSquare } from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";
import { canPrompt, platform, promptInstall, type Platform } from "@/lib/install";

function Steps({ items }: { items: ReactNode[] }) {
  return <ol className="install-steps">{items.map((t, i) => <li key={i}><span className="n">{i + 1}</span><span>{t}</span></li>)}</ol>;
}

/** Step-by-step instructions for adding Tally to the home screen, for the phone in hand, with the other platform a tap away. */
export function InstallSteps({ onInstalled }: { onInstalled?: () => void }) {
  const [os, setOs] = useState<Platform>("ios");
  const [oneTap, setOneTap] = useState(false);
  useEffect(() => {
    const p = platform();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows which phone it is
    setOs(p === "other" ? "ios" : p);
    setOneTap(canPrompt());
    const offer = () => setOneTap(true);
    addEventListener("beforeinstallprompt", offer);
    return () => removeEventListener("beforeinstallprompt", offer);
  }, []);

  return (
    <div className="install-guide">
      <div className="segment" role="group" aria-label="Phone">
        <button type="button" aria-pressed={os === "ios"} onClick={() => setOs("ios")}>iPhone</button>
        <button type="button" aria-pressed={os === "android"} onClick={() => setOs("android")}>Android</button>
      </div>
      {os === "ios" ? (
        <Steps items={[
          <>Open Tally in <b>Safari</b> (Chrome on iPhone also works).</>,
          <>Tap the <b>Share</b> button <Export size={18} weight="bold" aria-label="Share icon" className="inline-icon" /> in the toolbar.</>,
          <>Scroll down and tap <b>Add to Home Screen</b> <PlusSquare size={18} weight="bold" aria-hidden className="inline-icon" />.</>,
          <>Tap <b>Add</b>, then open Tally from your Home Screen.</>,
        ]} />
      ) : (
        <>
          {oneTap && <button type="button" className="primary install-now" onClick={async () => { if (await promptInstall()) onInstalled?.(); setOneTap(false); }}><DeviceMobile size={20} weight="bold" aria-hidden />Install Tally</button>}
          <Steps items={[
            <>Open Tally in <b>Chrome</b>.</>,
            <>Tap the menu <DotsThreeVertical size={18} weight="bold" aria-label="three dots" className="inline-icon" /> at the top right.</>,
            <>Tap <b>Add to Home screen</b> or <b>Install app</b>.</>,
            <>Tap <b>Install</b>, then open Tally from your home screen.</>,
          ]} />
        </>
      )}
      <p className="form-hint">{os === "ios" ? "On iPhone, notifications only work when Tally is opened from the Home Screen." : "Fingerprint or face unlock works the same way as Face ID on iPhone."}</p>
    </div>
  );
}
