import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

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

/** Colour classes that have no readable dark-mode contrast on their own. */
const LIGHT_ONLY = ["text-red-600", "text-gray-500"];

describe("UI tokens", () => {
  it("no source file uses an audited light-only colour without a dark: pair", () => {
    const hits: string[] = [];
    for (const f of files) {
      fs.readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (LIGHT_ONLY.some((c) => line.includes(c)) && !line.includes("dark:")) {
            hits.push(`${rel(f)}:${i + 1}`);
          }
        });
    }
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
    for (const k of ["buttonClass", "buttonPrimary", "inputClass", "cardClass", "alertError", "statusOk", "muted", "badge", "linkButton"]) {
      expect(typeof (t as Record<string, unknown>)[k]).toBe("string");
    }
    expect(t.alertError).toContain("text-red-700");
    expect(t.alertError).toContain("dark:text-red-400");
    expect(t.buttonClass).toContain("min-h-10");
  });
});
