/**
 * Design tokens, mirrored from src/app/globals.css (the CSS is what the pages use;
 * this copy exists so a unit test can check contrast for both modes).
 * Keep the two in step: tests/unit/ui-tokens.test.ts compares them.
 */

export type TokenName =
  | "ink" | "on-fill" | "page" | "dot" | "surface"
  | "brand" | "brand-strong" | "link"
  | "sun" | "sun-soft" | "lilac" | "mint"
  | "ok" | "ok-soft" | "ok-text"
  | "late" | "late-soft" | "late-hatch"
  | "danger" | "on-danger" | "danger-soft" | "danger-text"
  | "info" | "muted" | "secondary" | "faint"
  | "line" | "empty" | "outline" | "shadow";

export const lightTokens: Record<TokenName, string> = {
  ink: "#0E1A3A",
  "on-fill": "#0E1A3A",
  page: "#F3F5FB",
  dot: "#D3DAEB",
  surface: "#FFFFFF",
  brand: "#2B50E8",
  "brand-strong": "#1B36B0",
  link: "#2B50E8",
  sun: "#FFD23F",
  "sun-soft": "#FFF3C4",
  lilac: "#B9A7FF",
  mint: "#5EE2A0",
  ok: "#2FBF71",
  "ok-soft": "#DDF7E8",
  "ok-text": "#0F7A43",
  late: "#FF6B4A",
  "late-soft": "#FFE0D6",
  "late-hatch": "rgba(255,107,74,.45)",
  danger: "#B0172F",
  "on-danger": "#FFFFFF",
  "danger-soft": "#FCE3E8",
  "danger-text": "#8F1026",
  info: "#E4EAFF",
  muted: "#4A5574",
  secondary: "#2E3A5C",
  faint: "#5E6A88",
  line: "#E3E7F0",
  empty: "#7C87A5",
  outline: "#0E1A3A",
  shadow: "#0E1A3A",
};

export const darkTokens: Record<TokenName, string> = {
  ink: "#E3E9FF",
  "on-fill": "#0E1A3A",
  page: "#0B1430",
  dot: "#1C2A52",
  surface: "#131F42",
  brand: "#2B50E8",
  "brand-strong": "#1B36B0",
  link: "#93A9FF",
  sun: "#FFD23F",
  "sun-soft": "#4A3D0F",
  lilac: "#B9A7FF",
  mint: "#5EE2A0",
  ok: "#2FBF71",
  "ok-soft": "#11382A",
  "ok-text": "#7DE3AC",
  late: "#FF6B4A",
  "late-soft": "#4A2520",
  "late-hatch": "rgba(255,107,74,.28)",
  danger: "#E0566B",
  "on-danger": "#0E1A3A",
  "danger-soft": "#4A1826",
  "danger-text": "#FF9DAD",
  info: "#1D2D66",
  muted: "#A9B4D6",
  secondary: "#C5CEEA",
  faint: "#A5B0D2",
  line: "#22305C",
  empty: "#7283B0",
  outline: "#C9D3F0",
  shadow: "#000000",
};

/** Every text/background pair the redesign relies on. min 4.5 = text, 3 = large text or UI outline. */
export const contrastPairs: { fg: TokenName; bg: TokenName; min: 3 | 4.5 }[] = [
  { fg: "ink", bg: "page", min: 4.5 },
  { fg: "ink", bg: "surface", min: 4.5 },
  { fg: "muted", bg: "page", min: 4.5 },
  { fg: "muted", bg: "surface", min: 4.5 },
  { fg: "secondary", bg: "page", min: 4.5 },
  { fg: "secondary", bg: "surface", min: 4.5 },
  { fg: "faint", bg: "page", min: 4.5 },
  { fg: "faint", bg: "surface", min: 4.5 },
  { fg: "link", bg: "page", min: 4.5 },
  { fg: "link", bg: "surface", min: 4.5 },
  { fg: "muted", bg: "sun-soft", min: 4.5 },
  { fg: "faint", bg: "sun-soft", min: 4.5 },
  { fg: "link", bg: "sun-soft", min: 4.5 },
  { fg: "danger-text", bg: "sun-soft", min: 4.5 },
  { fg: "muted", bg: "info", min: 4.5 },
  { fg: "link", bg: "info", min: 4.5 },
  { fg: "muted", bg: "danger-soft", min: 4.5 },
  { fg: "muted", bg: "ok-soft", min: 4.5 },
  { fg: "muted", bg: "late-soft", min: 4.5 },
  { fg: "ink", bg: "sun-soft", min: 4.5 },
  { fg: "ink", bg: "info", min: 4.5 },
  { fg: "ink", bg: "ok-soft", min: 4.5 },
  { fg: "ink", bg: "late-soft", min: 4.5 },
  { fg: "ink", bg: "danger-soft", min: 4.5 },
  { fg: "ok-text", bg: "ok-soft", min: 4.5 },
  { fg: "ok-text", bg: "surface", min: 4.5 },
  { fg: "ok-text", bg: "page", min: 4.5 },
  { fg: "danger-text", bg: "danger-soft", min: 4.5 },
  { fg: "danger-text", bg: "surface", min: 4.5 },
  { fg: "danger-text", bg: "page", min: 4.5 },
  { fg: "on-fill", bg: "sun", min: 4.5 },
  { fg: "on-fill", bg: "late", min: 4.5 },
  { fg: "on-fill", bg: "ok", min: 4.5 },
  { fg: "on-fill", bg: "lilac", min: 4.5 },
  { fg: "on-fill", bg: "mint", min: 4.5 },
  { fg: "outline", bg: "page", min: 3 },
  { fg: "outline", bg: "surface", min: 3 },
  { fg: "empty", bg: "page", min: 3 },
  { fg: "empty", bg: "surface", min: 3 },
  { fg: "on-danger", bg: "danger", min: 4.5 },
  { fg: "danger", bg: "surface", min: 3 },
];

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const n = parseInt(h, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = luminance(hexA);
  const b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
