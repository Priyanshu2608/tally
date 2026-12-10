"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut, unlockWithPasscode } from "@/lib/auth-actions";
import { monthTint } from "@/lib/notes";
import { canUsePasskey, openWithPasskey } from "@/lib/passkey";
import { Passcode } from "./Passcode";

export function Locked({ name, passkeys, month }: { name: string; passkeys: number; month: string }) {
  const router = useRouter();
  const [face, setFace] = useState(false);
  const [forgot, setForgot] = useState(false);
  const asked = useRef(false);
  const useFace = async () => {
    const r = await openWithPasskey();
    if (r.ok) router.refresh();
    return r;
  };
  useEffect(() => {
    if (!passkeys) return;
    void canUsePasskey().then((yes) => {
      setFace(yes);
      // Offer Face ID straight away. If the browser wants a tap first, the button is there.
      if (yes && !asked.current) {
        asked.current = true;
        void openWithPasskey().then((r) => r.ok && router.refresh());
      }
    });
  }, [passkeys, router]);

  return (
    <div className="app gate" style={monthTint(month)}>
      {forgot ? (
        <div className="step">
          <div className="step-text"><h1>Forgot your passcode?</h1><p>Sign out on this device, then sign back in with {passkeys ? "Face ID or " : ""}your recovery code. With the code you can choose a new passcode. Nothing is deleted.</p></div>
          <div className="step-end">
            <button className="primary" onClick={async () => { await signOut().catch(() => null); router.refresh(); }}>Sign out</button>
            <button className="link" onClick={() => setForgot(false)}>Go back</button>
          </div>
        </div>
      ) : (
        <>
          <Passcode title={`Hello, ${name.trim().split(/\s+/)[0]}`} hint="Enter your passcode" onFace={face ? useFace : undefined} onEnter={async (c) => { const r = await unlockWithPasscode(c); if (r.ok || r.locked) router.refresh(); return r; }} />
          <button className="link" onClick={() => setForgot(true)}>Forgot passcode?</button>
        </>
      )}
    </div>
  );
}
