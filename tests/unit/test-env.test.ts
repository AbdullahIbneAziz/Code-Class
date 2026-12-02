import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  assertTestTarget,
  isLiveSuiteFile,
  LIVE_DIR,
  LIVE_PROJECT_REF,
  liveSuiteTarget,
  resolveEnvFile,
  resolveLiveSuiteEnv,
} from "../env";

const MSG = "Tests must run against the test database (.env.test.local), never the live project.";
const ok = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  DATABASE_URL: "postgresql://postgres.abcdefghijklmnop:pw@aws-0-eu-west-2.pooler.supabase.com:5432/postgres",
};

describe("assertTestTarget", () => {
  it("accepts a non-live project", () => {
    expect(() => assertTestTarget(ok)).not.toThrow();
  });
  it("rejects the live ref in the URL", () => {
    expect(() =>
      assertTestTarget({ ...ok, NEXT_PUBLIC_SUPABASE_URL: `https://${LIVE_PROJECT_REF}.supabase.co` }),
    ).toThrow(MSG);
  });
  it("rejects the live ref in DATABASE_URL", () => {
    expect(() =>
      assertTestTarget({ ...ok, DATABASE_URL: `postgresql://postgres.${LIVE_PROJECT_REF}:pw@host/postgres` }),
    ).toThrow(MSG);
  });
  it("rejects an empty or missing URL", () => {
    expect(() => assertTestTarget({ ...ok, NEXT_PUBLIC_SUPABASE_URL: "" })).toThrow(MSG);
    expect(() => assertTestTarget({ DATABASE_URL: ok.DATABASE_URL })).toThrow(MSG);
  });
});

describe("resolveEnvFile", () => {
  it("uses the test file by default", () => {
    expect(resolveEnvFile({})).toEqual({ file: ".env.test.local", live: false });
  });
  it("refuses a BASE_URL run without ALLOW_LIVE_DB=1", () => {
    expect(() => resolveEnvFile({ BASE_URL: "https://x.example" })).toThrow(
      "Live-site e2e needs ALLOW_LIVE_DB=1 (it writes t_ test data to the live database).",
    );
  });
  it("ignores the BASE_URL=/ that vitest sets itself", () => {
    expect(resolveEnvFile({ BASE_URL: "/" })).toEqual({ file: ".env.test.local", live: false });
  });
  it("allows live only with BASE_URL and ALLOW_LIVE_DB=1", () => {
    expect(resolveEnvFile({ BASE_URL: "https://x.example", ALLOW_LIVE_DB: "1" })).toEqual({
      file: ".env.local",
      live: true,
    });
    expect(resolveEnvFile({ ALLOW_LIVE_DB: "1" })).toEqual({ file: ".env.test.local", live: false });
  });
});

describe("vitest never loads .env.local outside tests/live", () => {
  it("refuses a Vitest run with an http BASE_URL even when ALLOW_LIVE_DB=1", () => {
    expect(() => resolveEnvFile({ VITEST: "true", BASE_URL: "https://x.example", ALLOW_LIVE_DB: "1" })).toThrow(
      /Vitest never loads \.env\.local/,
    );
  });
  it("still lets Playwright (no VITEST) run live with ALLOW_LIVE_DB=1", () => {
    expect(resolveEnvFile({ BASE_URL: "https://x.example", ALLOW_LIVE_DB: "1" }).live).toBe(true);
  });
  it("a Vitest run with the harmless BASE_URL=/ uses the test file", () => {
    expect(resolveEnvFile({ VITEST: "true", BASE_URL: "/", ALLOW_LIVE_DB: "1" })).toEqual({
      file: ".env.test.local",
      live: false,
    });
  });
});

describe("resolveLiveSuiteEnv", () => {
  const file = path.join(LIVE_DIR, "access.live.test.ts");
  const on = { ALLOW_LIVE_DB: "1", CODECLASS_LIVE_SUITE: "1" };
  it("recognises only files under the resolved tests/live folder", () => {
    expect(isLiveSuiteFile(file)).toBe(true);
    expect(isLiveSuiteFile(path.join(LIVE_DIR, "sub", "x.test.ts"))).toBe(true);
    expect(isLiveSuiteFile(path.join(LIVE_DIR, "..", "api", "storage.test.ts"))).toBe(false);
    expect(isLiveSuiteFile(path.join(LIVE_DIR, "..", "live-ish", "x.test.ts"))).toBe(false);
    expect(isLiveSuiteFile(LIVE_DIR)).toBe(false);
    expect(isLiveSuiteFile("")).toBe(false);
  });
  it("refuses without ALLOW_LIVE_DB=1, the marker, or a test file under tests/live", () => {
    expect(() => resolveLiveSuiteEnv({ CODECLASS_LIVE_SUITE: "1" }, file)).toThrow(/ALLOW_LIVE_DB=1/);
    expect(() => resolveLiveSuiteEnv({ ALLOW_LIVE_DB: "1" }, file)).toThrow(/npm run test:live/);
    expect(() => resolveLiveSuiteEnv(on, path.join(LIVE_DIR, "..", "api", "storage.test.ts"))).toThrow(/tests\/live/);
    expect(() => resolveLiveSuiteEnv(on, undefined)).toThrow(/tests\/live/);
  });
  it("loads .env.local when allowed, or the test env with LIVE_SUITE_TARGET=test", () => {
    expect(resolveLiveSuiteEnv(on, file)).toEqual({ file: ".env.local", live: true });
    expect(resolveLiveSuiteEnv({ ...on, LIVE_SUITE_TARGET: "test" }, file)).toEqual({
      file: ".env.test.local",
      live: false,
    });
  });
  it("rejects any LIVE_SUITE_TARGET other than unset or exactly test", () => {
    for (const bad of ["TEST", "codeclass-test", "test ", "live", ""]) {
      expect(() => liveSuiteTarget({ LIVE_SUITE_TARGET: bad }), JSON.stringify(bad)).toThrow(/exactly "test"/);
      expect(() => resolveLiveSuiteEnv({ ...on, LIVE_SUITE_TARGET: bad }, file)).toThrow(/exactly "test"/);
    }
    expect(liveSuiteTarget({})).toBe("live");
    expect(liveSuiteTarget({ LIVE_SUITE_TARGET: "test" })).toBe("test");
  });
});

describe("loadLiveSuiteEnv is confined to tests/live", () => {
  it("is not referenced by any file in src, scripts or tests outside tests/live", () => {
    const root = path.resolve(LIVE_DIR, "..", "..");
    const allowed = new Set([path.resolve(root, "tests", "env.ts"), path.resolve(root, "tests", "unit", "test-env.test.ts")]);
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" || e.name === ".next" ? [] : walk(f);
        return /\.(ts|tsx|js|mjs|cjs|mts|cts)$/.test(e.name) ? [f] : [];
      });
    const offenders = ["src", "scripts", "tests"]
      .flatMap((d) => walk(path.join(root, d)))
      .filter((f) => !allowed.has(f) && !isLiveSuiteFile(f))
      .filter((f) => readFileSync(f, "utf8").includes("loadLiveSuiteEnv"));
    expect(offenders).toEqual([]);
  });
});
