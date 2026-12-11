"use client";

import { Check } from "@phosphor-icons/react";
import { haptic } from "@/lib/haptics";
import { ROLES, TONES, readAvatar, toneAvatar, type Role } from "@/lib/profile";
import { Avatar } from "./Avatar";
import { Tick } from "./Tick";

export type AboutValue = { avatar: string; role: Role | null; birthday: string | null };

/** The initials avatar, with a row of colours to choose from. */
export function FacePicker({ avatar, name, onAvatar, size = 88 }: { avatar: string; name: string; onAvatar: (a: string) => void; size?: number }) {
  const chosen = readAvatar(avatar).c;
  return (
    <div className="face-picker">
      <Avatar avatar={avatar} name={name} size={size} />
      <div className="tones" role="radiogroup" aria-label="Avatar colour">
        {TONES.map((t, i) => (
          <button type="button" key={t.name} role="radio" aria-checked={i === chosen} aria-label={t.name} style={{ background: t.colour }} onClick={() => { haptic(); onAvatar(toneAvatar(i)); }}>
            {i === chosen && <Check size={14} weight="bold" aria-hidden />}<Tick />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Occupation and date of birth. Both optional. */
export function AboutFields({ value, onChange, now }: { value: AboutValue; onChange: (v: AboutValue) => void; now: string }) {
  return (
    <>
      <p className="group-title">Occupation</p>
      <div className="roles" role="group" aria-label="Occupation">
        {ROLES.map((r) => (
          <button type="button" key={r.value} aria-pressed={value.role === r.value} onClick={() => { haptic(); onChange({ ...value, role: value.role === r.value ? null : r.value }); }}>
            {r.label}<Tick />
          </button>
        ))}
      </div>
      <p className="group-title">Date of birth</p>
      <label className="birthday-field">
        <span className={value.birthday ? undefined : "placeholder"}>{value.birthday ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value.birthday}T00:00:00Z`)) : "Not set"}</span>
        <input type="date" aria-label="Date of birth" max={now} min="1900-01-01" value={value.birthday ?? ""} onChange={(e) => onChange({ ...value, birthday: e.target.value || null })} />
      </label>
      <p className="form-hint">{value.birthday ? "You’ll get a reminder one week before your birthday." : "Optional. Used only for a reminder before your birthday."}</p>
    </>
  );
}
