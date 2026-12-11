"use client";

import { Cake, Shuffle } from "@phosphor-icons/react";
import { useState } from "react";
import { haptic } from "@/lib/haptics";
import { ROLES, randomAvatar, type Role } from "@/lib/profile";
import { Avatar } from "./Avatar";
import { Tick } from "./Tick";

export type AboutValue = { avatar: string; role: Role | null; birthday: string | null };

/** Tap the face for another one. Choosing what you do pins a little badge on it. */
export function FacePicker({ avatar, role, onAvatar, size = 132 }: { avatar: string; role: Role | null; onAvatar: (a: string) => void; size?: number }) {
  const [spins, setSpins] = useState(0);
  const badge = ROLES.find((r) => r.value === role)?.emoji;
  const shuffle = () => {
    haptic();
    setSpins((n) => n + 1);
    onAvatar(randomAvatar(avatar));
  };
  return (
    <div className="face-picker">
      <button type="button" className="face-button" aria-label="Pick another avatar" onClick={shuffle}>
        <span key={spins} className={spins ? "spin" : "bob"}><Avatar avatar={avatar} size={size} /></span>
        {badge && <span key={role} className="role-badge" aria-hidden="true">{badge}</span>}
        <Tick />
      </button>
      <button type="button" className="shuffle" onClick={shuffle}><Shuffle size={16} weight="bold" aria-hidden />Shuffle<Tick /></button>
    </div>
  );
}

/** What they do and when their birthday is. Both optional. */
export function AboutFields({ value, onChange, now }: { value: AboutValue; onChange: (v: AboutValue) => void; now: string }) {
  return (
    <>
      <p className="group-title">What do you do?</p>
      <div className="roles" role="group" aria-label="What do you do">
        {ROLES.map((r) => (
          <button type="button" key={r.value} aria-label={r.label} aria-pressed={value.role === r.value} onClick={() => { haptic(); onChange({ ...value, role: value.role === r.value ? null : r.value }); }}>
            <span aria-hidden="true">{r.emoji}</span>{r.label}<Tick />
          </button>
        ))}
      </div>
      <p className="group-title">Your birthday</p>
      <label className="birthday-field">
        <Cake size={22} weight="fill" aria-hidden />
        <span>{value.birthday ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value.birthday}T00:00:00Z`)) : "Add your birthday"}</span>
        <input type="date" aria-label="Birthday" max={now} min="1900-01-01" value={value.birthday ?? ""} onChange={(e) => onChange({ ...value, birthday: e.target.value || null })} />
      </label>
      <p className="form-hint">{value.birthday ? "We’ll remind you a week before. The party’s on you, so you’ll want to save!" : "Only used to remind you before the day. It stays in your profile."}</p>
    </>
  );
}
