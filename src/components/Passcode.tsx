"use client";

import { Backspace, ScanSmiley } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { Result } from "@/lib/types";
import { Engraving } from "./Engraving";

const OFFLINE: Result = { ok: false, error: "Couldn't connect. Check your internet and try again." };

/** Six dots and a keypad. Submits itself on the sixth digit; a refusal shakes and clears. */
export function Passcode({ title, hint, onEnter, onFace }: { title: string; hint?: string; onEnter: (code: string) => Promise<Result>; onFace?: () => Promise<Result> }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const busy = useRef(false);
  const now = useRef("");

  const settle = (r: Result) => {
    busy.current = false;
    now.current = "";
    setCode("");
    if (r.ok) return setError("");
    setError(r.error);
    if (r.error) setShake((n) => n + 1);
  };
  const press = async (k: string) => {
    if (busy.current) return;
    now.current = k === "del" ? now.current.slice(0, -1) : (now.current + k).slice(0, 6);
    setCode(now.current);
    if (k !== "del") setError("");
    if (now.current.length < 6) return;
    busy.current = true;
    settle(await onEnter(now.current).catch(() => OFFLINE));
  };
  const face = async () => {
    if (busy.current || !onFace) return;
    busy.current = true;
    settle(await onFace().catch(() => OFFLINE));
  };

  const latest = useRef(press);
  useEffect(() => { latest.current = press; });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) void latest.current(e.key);
      else if (e.key === "Backspace") void latest.current("del");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <div className="passcode">
      <div className={`ring${error ? " bad" : ""}`}>
        <Engraving filled={code.length} />
        <div key={shake} className={`dots${shake ? " nudge" : ""}`} role="status" aria-label={`${code.length} of 6 digits entered`}>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < code.length ? "on" : undefined} />)}</div>
      </div>
      <h1>{title}</h1>
      <p className={error ? "bad" : undefined} role={error ? "alert" : undefined}>{error || hint || " "}</p>
      <div className="pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => <button key={k} type="button" onClick={() => press(k)}>{k}</button>)}
        {onFace ? <button type="button" className="plain" aria-label="Use Face ID" onClick={face}><ScanSmiley size={34} /></button> : <span />}
        <button type="button" onClick={() => press("0")}>0</button>
        <button type="button" className="plain" aria-label="Delete digit" onClick={() => press("del")}><Backspace size={30} /></button>
      </div>
    </div>
  );
}

/** Asks for a new passcode twice. `check` refuses weak ones before they are repeated. */
export function NewPasscode({ title, check, onDone }: { title: string; check: (code: string) => Promise<Result>; onDone: (code: string) => Promise<Result> }) {
  const [first, setFirst] = useState("");
  const [note, setNote] = useState("");
  if (!first) return <Passcode key="one" title={title} hint={note || "Six digits you’ll remember"} onEnter={async (c) => { const r = await check(c); if (r.ok) { setNote(""); setFirst(c); } return r; }} />;
  return (
    <Passcode key="two" title="Enter it again" hint="To make sure it’s right" onEnter={async (c) => {
      if (c === first) return onDone(c);
      setNote("Those didn’t match. Start again.");
      setFirst("");
      return { ok: true };
    }} />
  );
}
