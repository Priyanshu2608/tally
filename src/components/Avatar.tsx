import { initials, readAvatar } from "@/lib/profile";

/** The person's initials on their colour. `size` is in pixels. */
export function Avatar({ avatar, name, size = 44, className }: { avatar: string | null; name: string; size?: number; className?: string }) {
  const { colour } = readAvatar(avatar);
  return (
    <span className={`face${className ? ` ${className}` : ""}`} style={{ width: size, height: size, fontSize: size * 0.38, background: colour }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
