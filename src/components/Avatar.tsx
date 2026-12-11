import { readAvatar } from "@/lib/profile";

/** An animal on a colour. `size` is in pixels; the animal scales with it. */
export function Avatar({ avatar, size = 44, className }: { avatar: string | null; size?: number; className?: string }) {
  const { animal, from, to } = readAvatar(avatar);
  return (
    <span className={`face${className ? ` ${className}` : ""}`} style={{ width: size, height: size, fontSize: size * 0.56, background: `linear-gradient(150deg, ${from}, ${to})` }} aria-hidden="true">
      <span>{animal}</span>
    </span>
  );
}
