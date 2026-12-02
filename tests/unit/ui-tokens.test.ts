import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastPairs, contrastRatio, darkTokens, lightTokens, type TokenName } from "@/lib/ui/tokens";

const ROOT = path.resolve(__dirname, "../..");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(path.join(ROOT, "src")).filter((f) => /\.(ts|tsx)$/.test(f));
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");

const COLOURS = "red|green|gray|amber|blue|yellow|orange|slate|zinc|neutral|stone|rose|pink|purple|indigo|teal|emerald|lime|sky|cyan|violet|fuchsia";
const SCALE = new RegExp(String.raw`(?<![:\w-])(text|bg|border)-(?:` + COLOURS + String.raw`)-(\d+)(?![/\d])`, "g");

/**
 * Blind spots (this guard is a safety net, not proof of dark-mode correctness): it does not see
 * variant-prefixed classes other than dark: (hover:, focus:, sm: ...), alpha tints (text-red-600/50),
 * ring-/outline-/divide-/fill-/stroke-/accent-/decoration-/placeholder- colours, arbitrary values
 * (bg-[#fff]), or solid black/white (text-black, bg-white).
 *
 * Light-only colour classes in one class string: a solid text-/bg- colour scale with no
 * `dark:text-` / `dark:bg-` pair, or a border scale at the extremes (<=300, >=700) with no
 * `dark:border-` pair. Mid-tone borders (400-600) and /alpha tints read on both backgrounds.
 */
export function lightOnly(classString: string): string[] {
  const bad: string[] = [];
  for (const m of classString.matchAll(SCALE)) {
    const [whole, kind, shade] = m;
    const n = Number(shade);
    if (kind === "border" && n > 300 && n < 700) continue;
    if (!classString.includes(`dark:${kind}-`)) bad.push(whole);
  }
  return bad;
}

function classStrings(src: string): string[] {
  const nl = String.fromCharCode(10);
  const re = new RegExp(`"([^"${nl}]*)"|'([^'${nl}]*)'|\`([^\`]*)\``, "g");
  return [...src.matchAll(re)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
}

describe("UI tokens", () => {
  it("the guard flags a deliberate light-only regression and accepts paired colours", () => {
    expect(lightOnly("text-sm text-red-600")).toEqual(["text-red-600"]);
    expect(lightOnly("bg-amber-50 text-amber-900")).toEqual(["bg-amber-50", "text-amber-900"]);
    expect(lightOnly("border-green-200")).toEqual(["border-green-200"]);
    expect(lightOnly("text-red-700 dark:text-red-400")).toEqual([]);
    expect(lightOnly("border-amber-500 bg-amber-50 dark:bg-amber-950")).toEqual([]);
    expect(lightOnly("border-red-600/40 bg-red-600/10")).toEqual([]);
    // a dark: pair for a different property does not excuse it
    expect(lightOnly("text-red-600 dark:bg-red-950")).toEqual(["text-red-600"]);
  });

  it("no source file uses a light-only colour class without a dark: pair in the same class string", () => {
    const hits: string[] = [];
    for (const f of files) {
      if (rel(f) === "src/lib/ui/styles.ts") continue; // the tokens module defines the pairs
      for (const str of classStrings(fs.readFileSync(f, "utf8"))) {
        for (const h of lightOnly(str)) hits.push(`${rel(f)}: ${h}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("the tokens module's own colours are all paired", () => {
    const src = fs.readFileSync(path.join(ROOT, "src/lib/ui/styles.ts"), "utf8");
    const hits = classStrings(src).flatMap(lightOnly);
    // alertWarn is one string with its pairs; template pieces are checked individually
    expect(hits).toEqual([]);
  });

  it("buttonClass/inputClass live in @/lib/ui/styles only (no route module exports or imports them)", () => {
    const styles = fs.readFileSync(path.join(ROOT, "src/lib/ui/styles.ts"), "utf8");
    expect(styles).toMatch(/export const buttonClass\b/);
    expect(styles).toMatch(/export const inputClass\b/);
    const bad: string[] = [];
    for (const f of files) {
      if (rel(f) === "src/lib/ui/styles.ts") continue;
      const src = fs.readFileSync(f, "utf8");
      if (/export const (buttonClass|inputClass)\b/.test(src)) bad.push(`${rel(f)} exports`);
      if (/import[^;]*\b(buttonClass|inputClass)\b[^;]*from\s+["'][^"']*assignment-form["']/.test(src)) {
        bad.push(`${rel(f)} imports from assignment-form`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("defines the shared tokens", async () => {
    const t = await import("../../src/lib/ui/styles");
    for (const k of ["buttonClass", "buttonPrimary", "inputClass", "cardClass", "alertError", "statusOk", "alertWarn", "muted", "badge", "linkButton"]) {
      expect(typeof (t as Record<string, unknown>)[k]).toBe("string");
    }
    expect(t.alertError).toContain("text-danger-text");
    expect(t.buttonClass).toContain("min-h-11");
  });
});

describe("contrastRatio", () => {
  it("black on white is 21", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
  });
  it("ink on page passes AA", () => {
    expect(contrastRatio("#0E1A3A", "#F3F5FB")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("token table", () => {
  it("light values match the spec", () => {
    expect(lightTokens).toMatchObject({
      ink: "#0E1A3A", page: "#F3F5FB", brand: "#2B50E8", sun: "#FFD23F",
      ok: "#2FBF71", late: "#FF6B4A", danger: "#B0172F", muted: "#4A5574",
    });
  });
  for (const [mode, tokens] of [["light", lightTokens], ["dark", darkTokens]] as const) {
    for (const { fg, bg, min } of contrastPairs) {
      it(`${mode}: ${fg} on ${bg} >= ${min}`, () => {
        expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
      });
    }
    it(`${mode}: white on brand and on danger buttons >= 4.5`, () => {
      expect(contrastRatio("#FFFFFF", tokens.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio("#FFFFFF", tokens["brand-strong"])).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("globals.css mirrors tokens.ts", () => {
  const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
  const dark = css.slice(css.indexOf("prefers-color-scheme: dark"));
  const light = css.slice(0, css.indexOf("prefers-color-scheme: dark"));
  const read = (block: string, name: string) =>
    new RegExp(String.raw`--cc-${name}:\s*([^;]+);`).exec(block)?.[1].trim().replace(/\s+/g, "");
  for (const [mode, block, tokens] of [["light", light, lightTokens], ["dark", dark, darkTokens]] as const) {
    it(`declares every token for ${mode}`, () => {
      for (const name of Object.keys(tokens) as TokenName[]) {
        expect(read(block, name), `${mode} --cc-${name}`).toBe(tokens[name].replace(/\s+/g, ""));
      }
    });
  }
});
