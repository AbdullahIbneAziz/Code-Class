import { config } from "dotenv";
import { existsSync } from "node:fs";
import path from "node:path";

/** The live project (the one the real site uses). Tests must never point at it. */
export const LIVE_PROJECT_REF = "xkwilscvfsneiovelfil";

const GUARD_MESSAGE = "Tests must run against the test database (.env.test.local), never the live project.";
const VITEST_LIVE_MESSAGE =
  "Vitest never loads .env.local outside tests/live (the live access checks). Unset BASE_URL, or run `npm run test:live`.";
const LIVE_SUITE_MESSAGE =
  "The live access checks need ALLOW_LIVE_DB=1 and must be started with `npm run test:live`, from a test file under tests/live.";
const LIVE_MESSAGE = "Live-site e2e needs ALLOW_LIVE_DB=1 (it writes t_ test data to the live database).";

type Env = Record<string, string | undefined>;

/** Pure guard: throws unless the env points at a non-live Supabase project. */
export function assertTestTarget(env: Env): void {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const db = env.DATABASE_URL ?? "";
  if (!url || url.includes(LIVE_PROJECT_REF) || db.includes(LIVE_PROJECT_REF)) {
    throw new Error(GUARD_MESSAGE);
  }
}

/** Pure: which env file to load. A BASE_URL (live-site) run needs ALLOW_LIVE_DB=1. */
export function resolveEnvFile(env: Env): { file: string; live: boolean } {
  // Vitest itself sets BASE_URL="/" (a Vite built-in), so only a real http(s) address counts.
  if (env.BASE_URL && /^https?:\/\//i.test(env.BASE_URL)) {
    // Vitest (tests/api, tests/db, ...) must never reach the live database; only Playwright may, and only via BASE_URL.
    if (env.VITEST) throw new Error(VITEST_LIVE_MESSAGE);
    if (env.ALLOW_LIVE_DB !== "1") throw new Error(LIVE_MESSAGE);
    return { file: ".env.local", live: true };
  }
  return { file: ".env.test.local", live: false };
}

/** Loads the test env (or, on purpose, the live one) and runs the guard. Returns the values. */
export function loadTestEnv(): Env {
  const { file, live } = resolveEnvFile(process.env);
  if (!live && !existsSync(file)) throw new Error(GUARD_MESSAGE);
  config({ path: file, quiet: true });
  if (!live) assertTestTarget(process.env);
  return process.env;
}

/** The only folder whose Vitest files may load .env.local. */
export const LIVE_DIR = path.resolve(__dirname, "live");

/** Pure: true when the file is inside tests/live (resolved paths, so ".." tricks and other folders fail). */
export function isLiveSuiteFile(file: string, liveDir: string = LIVE_DIR): boolean {
  if (!file) return false;
  const rel = path.relative(liveDir, path.resolve(file));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

const TARGET_MESSAGE = 'LIVE_SUITE_TARGET must be unset (live project) or exactly "test" (codeclass-test).';

/** Pure: which project the live suite targets. Unset = live; exactly "test" = codeclass-test; anything else is an error. */
export function liveSuiteTarget(env: Env): "live" | "test" {
  const t = env.LIVE_SUITE_TARGET;
  if (t === undefined) return "live";
  if (t === "test") return "test";
  throw new Error(TARGET_MESSAGE);
}

/**
 * Pure: env file for the live access checks. Needs ALLOW_LIVE_DB=1, the CODECLASS_LIVE_SUITE=1 marker (set by
 * `npm run test:live`; a plain env var, so only a speed bump) and, the real check, a running test file under tests/live.
 */
export function resolveLiveSuiteEnv(env: Env, testPath: string | undefined): { file: string; live: boolean } {
  if (env.ALLOW_LIVE_DB !== "1" || env.CODECLASS_LIVE_SUITE !== "1" || !isLiveSuiteFile(testPath ?? "")) {
    throw new Error(LIVE_SUITE_MESSAGE);
  }
  return liveSuiteTarget(env) === "test"
    ? { file: ".env.test.local", live: false }
    : { file: ".env.local", live: true };
}

/**
 * For tests/live only (a unit test fails if anything else imports it). The guard finds the running test file
 * itself from Vitest's state, so a caller cannot claim a path.
 */
export async function loadLiveSuiteEnv(): Promise<Env> {
  const { expect } = await import("vitest");
  const { file, live } = resolveLiveSuiteEnv(process.env, expect.getState().testPath);
  if (!existsSync(file)) throw new Error(`${file} not found.`);
  config({ path: file, quiet: true });
  if (live) {
    if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes(LIVE_PROJECT_REF)) {
      throw new Error("The live access checks expected .env.local to point at the live project.");
    }
  } else assertTestTarget(process.env);
  return process.env;
}
