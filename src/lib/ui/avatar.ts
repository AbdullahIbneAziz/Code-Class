export type AvatarColor = "lilac" | "mint" | "sun" | "mist";

const COLORS: AvatarColor[] = ["lilac", "mint", "sun", "mist"];

/** Stable colour for an id (string hash mod 4). Presentation only. */
export function avatarColor(id: string): AvatarColor {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
}

/** First letter of the name, uppercased; "?" when there is none. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toUpperCase() : "?";
}
