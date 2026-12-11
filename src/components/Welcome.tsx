"use client";

import { CaretLeft, FilePdf, Plus, ScanSmiley } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { removeAccount, saveAccount, saveBudget } from "@/lib/actions";
import { advanceSetup, checkNewPasscode, checkRecoveryCode, createProfile, openSample, recover, replaceRecovery } from "@/lib/auth-actions";
import { balances, toPaise } from "@/lib/calc";
import { SUPPORTED } from "@/lib/statement";
import { monthTint } from "@/lib/notes";
import { addPasskey, canUsePasskey, faceName, openWithPasskey } from "@/lib/passkey";
import type { Account, Result, Tx } from "@/lib/types";
import { Engraving } from "./Engraving";
import { AccountForm } from "./Forms";
import { InstallHint } from "./InstallHint";
import { NewPasscode } from "./Passcode";
import { NoteCard } from "./NoteCard";
import { RecoveryCode } from "./RecoveryCode";
import { StatementSheet } from "./StatementSheet";
import { useStayOpen } from "./useStayOpen";
import { AboutFields, FacePicker, type AboutValue } from "./AboutYou";
import { firstName, randomAvatar } from "@/lib/profile";
import { today } from "@/lib/calc";

type Step = "hello" | "name" | "about" | "pass" | "face" | "recovery" | "accounts" | "budget" | "signin" | "code" | "newpass";
const ORDER: Step[] = ["name", "about", "pass", "face", "recovery", "accounts", "budget"];
const OFFLINE: Result = { ok: false, error: "Couldn't connect. Check your internet and try again." };

function StayOpen() {
  useStayOpen(null);
  return null;
}

/** First run, and signing in on a new device. Setup that was interrupted picks up where it stopped. */
export function Welcome({ setup, accounts: saved, txs: savedTxs, passkeys, month, invite, sample }: { setup: "recovery" | "accounts" | null; accounts: Account[]; txs: Tx[]; passkeys: number; month: string; invite: boolean; sample: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(setup === "accounts" ? "accounts" : setup === "recovery" ? "recovery" : "hello");
  const [name, setName] = useState("");
  // Assigned in the browser, so the page the server sends and the one that runs agree.
  const [about, setAbout] = useState<AboutValue>({ avatar: "0.0", role: null, birthday: null });
  const [dealt, setDealt] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- random, so only in the browser
    setAbout((a) => ({ ...a, avatar: randomAvatar() }));
    setDealt(true);
  }, []);
  const [inviteCode, setInviteCode] = useState("");
  const [typedCode, setTypedCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [accounts, setAccounts] = useState(saved);
  const [txs, setTxs] = useState(savedTxs);
  const [upload, setUpload] = useState(false);
  const balance = balances(accounts, txs);
  const [form, setForm] = useState<{ account: Account | null } | null>(null);
  const [budget, setBudget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [face, setFace] = useState<string | null>(null);
  const [faceAsked, setFaceAsked] = useState(false);
  const fetched = useRef(false);

  useEffect(() => { void canUsePasskey().then((yes) => yes && setFace(faceName())); }, []);
  const go = (s: Step) => { setError(""); setStep(s); };

  /** Runs one server step, showing its error and ignoring double taps. */
  async function act<T extends object>(work: () => Promise<Result<T>>, then: (r: { ok: true } & T) => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    const r = await work().catch(() => OFFLINE as Result<T>);
    setBusy(false);
    if (r.ok) then(r);
    else if (r.locked) router.refresh();
    else setError(r.error);
  }

  // Codes are never stored, so coming back to this step needs a new one.
  useEffect(() => {
    if (step !== "recovery" || recovery || fetched.current) return;
    fetched.current = true;
    void replaceRecovery(null).catch(() => OFFLINE as Result<{ recovery: string }>).then((r) => {
      if (r.ok) setRecovery(r.recovery);
      else setError(r.error);
    });
  }, [step, recovery]);

  const finish = () => act(() => advanceSetup("done"), () => router.refresh());
  const afterRecovery = () => (saved.length ? finish() : act(() => advanceSetup("accounts"), () => go("accounts")));
  const signInFace = () => act(openWithPasskey, () => router.refresh());

  let body: ReactNode;
  if (step === "hello") {
    body = (
      <>
        <div className="floaters" aria-hidden="true">{["☕", "🛺", "🍕", "🛍️", "🎬", "💡", "🍦", "🚇"].map((e, i) => <i key={e} style={{ "--i": i } as React.CSSProperties}>{e}</i>)}</div>
        <div className="step-text hello"><h1>Tally</h1><p>Know where every rupee goes, and what’s left.</p></div>
        <div className="step-end">
          <button className="primary" onClick={() => go("name")}>Get started</button>
          <button className="link" onClick={() => go("signin")}>I already have a profile</button>
          {sample && <button className="link" disabled={busy} onClick={() => act(openSample, () => router.refresh())}>Try it with sample data</button>}
        </div>
      </>
    );
  } else if (step === "name") {
    const next = (e: FormEvent) => {
      e.preventDefault();
      if (!name.trim()) return setError("Enter your name to continue.");
      if (invite && !inviteCode.trim()) return setError("Enter your invite code to continue.");
      go("about");
    };
    const first = firstName(name);
    body = (
      <form className="step-form" onSubmit={next}>
        <div className={`meet${dealt ? "" : " waiting"}`}><FacePicker avatar={about.avatar} role={null} onAvatar={(avatar) => setAbout({ ...about, avatar })} size={120} /></div>
        <div className="step-text tight"><h1 aria-live="polite">{first ? <>Hi, <span className="name-pop" key={first}>{first}</span>! <span className="wave">👋</span></> : "What should we call you?"}</h1><p>{first ? "This little one is yours. Tap it for another." : "No email or phone number needed."}</p></div>
        <input className="big-input" aria-label="Your name" placeholder="Your name" autoComplete="given-name" maxLength={40} autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(""); }} />
        {invite && <input className="big-input" aria-label="Invite code" placeholder="Invite code" autoCapitalize="none" autoCorrect="off" value={inviteCode} onChange={(e) => { setInviteCode(e.target.value); setError(""); }} />}
        <Problem text={error} />
        <div className="step-end"><button className="primary">Continue</button></div>
      </form>
    );
  } else if (step === "about") {
    body = (
      <form className="step-form" onSubmit={(e) => { e.preventDefault(); go("pass"); }}>
        <div className="step-scroll">
          <div className="about-head"><FacePicker avatar={about.avatar} role={about.role} onAvatar={(avatar) => setAbout({ ...about, avatar })} size={84} /><div className="step-text tight"><h1>Nice to meet you, {firstName(name)}</h1><p>A little about you, so Tally feels like yours. Skip anything you like.</p></div></div>
          <AboutFields value={about} onChange={setAbout} now={today()} />
        </div>
        <div className="step-end"><button className="primary">{about.role || about.birthday ? "Continue" : "Skip for now"}</button></div>
      </form>
    );
  } else if (step === "pass") {
    body = (
      <NewPasscode title="Create a passcode" check={checkNewPasscode} onDone={async (c) => {
        const r = await createProfile(name, c, inviteCode, about);
        if (r.ok) {
          fetched.current = true;
          setRecovery(r.recovery);
          go(face ? "face" : "recovery");
        } else if (r.error.includes("invite")) {
          go("name");
          setError(r.error);
        }
        return r;
      }} />
    );
  } else if (step === "face") {
    body = (
      <>
        <div className="step-text"><ScanSmiley size={76} weight="light" /><h1>Unlock with {face}</h1><p>Faster than your passcode, and it signs you in on a new phone. Tally never sees your face or fingerprint.</p></div>
        <Problem text={error} />
        <div className="step-end">
          <button className="primary" disabled={busy} onClick={() => act(() => addPasskey(null), () => { setFaceAsked(true); go("recovery"); })}>Turn on {face}</button>
          <button className="link" onClick={() => { setFaceAsked(true); go("recovery"); }}>Not now</button>
        </div>
      </>
    );
  } else if (step === "recovery") {
    body = (
      <>
        <div className="step-text"><h1>Save your recovery code</h1><p>If you lose your phone or forget your passcode, this code gets you back in. Keep it somewhere safe, such as a password manager. Earlier codes no longer work.</p></div>
        {recovery ? <RecoveryCode code={recovery} /> : <div className="recovery" aria-busy={!error}><p>{error ? "" : "Creating your code"}</p></div>}
        <Problem text={error} />
        <div className="step-end">
          {recovery ? <button className="primary" disabled={busy} onClick={afterRecovery}>I’ve saved it</button> : error && <button className="primary" onClick={() => { fetched.current = false; setError(""); setStep("accounts"); setTimeout(() => setStep("recovery")); }}>Try again</button>}
          {face && !passkeys && !faceAsked && <button className="link" disabled={busy} onClick={() => go("face")}>Set up {face}</button>}
        </div>
      </>
    );
  } else if (step === "accounts") {
    body = (
      <>
        <div className="step-text"><h1>{accounts.length ? "Anything else?" : "Where do you keep your money?"}</h1><p>{accounts.length ? "Add every bank, card, wallet and your cash." : "Upload a bank statement to start with your past spending, or add accounts by hand with today’s balance."}</p></div>
        <div className="step-scroll">
          <ul className="stack">{accounts.map((a, i) => <li key={a.id}><button onClick={() => setForm({ account: a })}><NoteCard account={a} index={i} balance={balance.get(a.id) ?? 0} /></button></li>)}</ul>
          <button className="add-card tall" onClick={() => setUpload(true)}><FilePdf size={26} weight="fill" aria-hidden /><span><b>Upload a statement</b><small>{SUPPORTED} only, for now</small></span></button>
          <button className="add-card tall" onClick={() => setForm({ account: null })}><Plus size={26} weight="bold" aria-hidden /><span><b>Add by hand</b><small>Any bank, card, wallet or cash</small></span></button>
        </div>
        <Problem text={error} />
        {accounts.length > 0 && <div className="step-end"><button className="primary" onClick={() => go("budget")}>Continue</button></div>}
      </>
    );
  } else if (step === "budget") {
    const save = (e: FormEvent) => {
      e.preventDefault();
      const paise = toPaise(budget);
      if (!paise) return setError("Enter an amount, such as 25000, or skip this.");
      void act(() => saveBudget(paise), () => void advanceSetup("done").catch(() => null).then(() => router.refresh()));
    };
    body = (
      <form className="step-form" onSubmit={save}>
        <div className="step-text"><h1>Set a monthly budget</h1><p>Include everything, even rent and bills. Tally warns you in the app if you’re on track to run out early.</p></div>
        <label className="big-money"><span>₹</span><input aria-label="Monthly budget in rupees" inputMode="decimal" placeholder="0" autoFocus value={budget} onChange={(e) => { setBudget(e.target.value); setError(""); }} /></label>
        <Problem text={error} />
        <div className="step-end"><button className="primary" disabled={busy}>Finish</button><button type="button" className="link" disabled={busy} onClick={finish}>Skip for now</button></div>
      </form>
    );
  } else if (step === "signin") {
    body = (
      <>
        <div className="step-text"><h1>Welcome back</h1><p>{face ? `Use ${face} if you turned it on, or your recovery code.` : "Use the recovery code you saved when you set up Tally."}</p></div>
        <Problem text={error} />
        <div className="step-end">
          {face && <button className="primary" disabled={busy} onClick={signInFace}>Use {face}</button>}
          <button className={face ? "link" : "primary"} onClick={() => go("code")}>Use recovery code</button>
        </div>
      </>
    );
  } else if (step === "code") {
    body = (
      <form className="step-form" onSubmit={(e) => { e.preventDefault(); void act(() => checkRecoveryCode(typedCode), () => go("newpass")); }}>
        <div className="step-text"><h1>Enter your recovery code</h1><p>You’ll choose a new passcode next. Your other devices will be signed out.</p></div>
        <input className="big-input code" aria-label="Recovery code" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} autoFocus value={typedCode} onChange={(e) => { setTypedCode(e.target.value); setError(""); }} />
        <Problem text={error} />
        <div className="step-end"><button className="primary" disabled={busy}>Continue</button></div>
      </form>
    );
  } else {
    body = <NewPasscode title="Choose a new passcode" check={checkNewPasscode} onDone={async (c) => { const r = await recover(typedCode, c); if (r.ok) { fetched.current = true; setRecovery(r.recovery); go("recovery"); } return r; }} />;
  }

  const back: Partial<Record<Step, Step>> = { name: "hello", about: "name", pass: "about", signin: "hello", code: "signin", newpass: "code", budget: "accounts" };
  const at = ORDER.indexOf(step);
  return (
    <div className={`app gate${form || upload ? " behind" : ""}`} style={monthTint(month)}>
      {setup && <StayOpen />}
      <div className="stage" inert={form !== null || upload}>
        {!["pass", "newpass", "name", "about"].includes(step) && <div className={`art ${step === "hello" ? "full" : ""}`}><Engraving /></div>}
        <header className="gate-top">
          {back[step] ? <button className="round" aria-label="Back" onClick={() => go(back[step]!)}><CaretLeft size={20} weight="bold" /></button> : <span />}
          {at >= 0 && <div className="progress" role="img" aria-label={`Step ${at + 1} of ${ORDER.length}`}>{ORDER.map((s, i) => <i key={s} className={i <= at ? "on" : undefined} />)}</div>}
          <span />
        </header>
        <div className="step" key={step}>{body}</div>
      </div>
      {upload && <StatementSheet accounts={accounts} txs={txs} onClose={() => setUpload(false)} onLocked={() => router.refresh()} onMoney={(m) => { setAccounts(m.accounts); setTxs(m.txs); }} />}
      {form && (
        <AccountForm account={form.account} used={txs.filter((t) => t.accountId === form.account?.id || t.toAccountId === form.account?.id).length} fresh={!txs.some((t) => t.accountId === form.account?.id)} onClose={() => setForm(null)}
          onSave={async (a) => {
            const r = await saveAccount(a).catch(() => OFFLINE);
            if (r.ok) { setAccounts((all) => (all.some((x) => x.id === a.id) ? all.map((x) => (x.id === a.id ? a : x)) : [...all, a])); setForm(null); }
            return r;
          }}
          onDelete={async (a) => {
            const r = await removeAccount(a.id).catch(() => OFFLINE as Extract<Awaited<ReturnType<typeof removeAccount>>, { ok: false }>);
            if (r.ok) { setAccounts(r.money.accounts); setTxs(r.money.txs); setForm(null); }
            return r;
          }} />
      )}
      {step === "hello" && <InstallHint />}
    </div>
  );
}

const Problem = ({ text }: { text: string }) => (text ? <p className="form-error" role="alert">{text}</p> : null);
