"use client";

import { useEffect, useState } from "react";
import { notifyState, sendTest, setNotify, type NotifyState } from "@/lib/push-actions";
import { disablePush, enablePush, pushSupport } from "@/lib/push-client";
import type { Result } from "@/lib/types";
import { Push } from "./Push";

const WHY = {
  install: "Add Tally to your Home Screen first: in Safari, tap Share, then Add to Home Screen. Open it from there and come back to this page.",
  blocked: "Notifications are blocked for Tally. Turn them on in your phone’s Settings, under Notifications, Tally.",
  no: "This browser doesn’t support notifications.",
};

function Switch({ label, hint, on, disabled, onChange }: { label: string; hint?: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return <li><label className="row switch"><span className="entry"><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></label></li>;
}

export function NotificationsPage({ act, say, onBack }: { act: <T extends object>(work: () => Promise<Result<T>>) => Promise<Result<T>>; say: (t: string) => void; onBack: () => void }) {
  const [state, setState] = useState<NotifyState | null>(null);
  const [support] = useState(pushSupport);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void act(notifyState).then((r) => r.ok && setState(r)); }, [act]);

  const flip = async (on: boolean) => {
    if (!state || busy) return;
    setBusy(true);
    const r = await act(() => (on ? enablePush(state.key) : disablePush()));
    setBusy(false);
    if (r.ok) setState({ ...state, on });
  };
  const choose = async (next: Partial<NotifyState>) => {
    if (!state) return;
    const after = { ...state, ...next };
    setState(after);
    if (!(await act(() => setNotify(after.amounts, after.evening))).ok) setState(state);
  };

  return (
    <Push title="Notifications" onBack={onBack}>
      {support !== "yes" && <p className="form-hint">{WHY[support]}</p>}
      <ul className="group settings">
        <Switch label="Notify me on this device" on={state?.on ?? false} disabled={!state || busy || (support !== "yes" && !state.on)} onChange={flip} />
      </ul>
      {state && (state.on || support === "yes") && (
        <>
          <h2 className="group-title">Around 9 am, only if something needs you</h2>
          <p className="form-hint">Bills three days before they’re due, the day before and on the day, accounts that may run low, budgets running out, and a reminder to upload last month’s statement. Each is sent once.</p>
          <ul className="group settings">
            <Switch label="Evening reminder" hint="Around 9 pm, if you’ve added nothing that day" on={state.evening} onChange={(evening) => void choose({ evening })} />
            <Switch label="Show amounts" hint="Anyone who sees your lock screen can read them" on={state.amounts} onChange={(amounts) => void choose({ amounts })} />
          </ul>
        </>
      )}
      {state?.on && <button className="wide gap-top" disabled={busy} onClick={async () => { setBusy(true); if ((await act(sendTest)).ok) say("Test sent"); setBusy(false); }}>Send a test</button>}
    </Push>
  );
}
