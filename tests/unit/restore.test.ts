import { describe, expect, it, vi } from "vitest";
import { LIVE_PROJECT_REF } from "../env";
import {
  buildLoadPlan,
  checkMigrations,
  checkRestoreTarget,
  confirmed,
  countMismatches,
  dbProjectRef,
  parseRestoreArgs,
  parseRowCounts,
  repoMigrationVersions,
  restoreGate,
  rowCountQuery,
  TEST_PROJECT_REF,
  type RestoreArgs,
} from "../../scripts/lib/backup/restore-plan";
import path from "node:path";
import { checkRestoreTools, PartialRestoreError, RECOVERY_HINT, resetTestProject, runRestore } from "../../scripts/lib/backup/restore";
import { resolvePgDump, resolvePsql, resolveSevenZip, TOOL_FALLBACKS } from "../../scripts/lib/backup/tools";

const fakeTools = () => ({ psql: "psql.exe", sevenZip: "7z.exe", supabaseCli: "supabase.js" });
const envOf = (o: Record<string, string>) => o as NodeJS.ProcessEnv;
const MISSING = path.join(__dirname, "t_no_such_tool.exe");

const OTHER_REF = "abcdefghijklmnopqrst";
const envFor = (urlRef: string, dbRef = urlRef) => ({
  NEXT_PUBLIC_SUPABASE_URL: `https://${urlRef}.supabase.co`,
  DATABASE_URL: `postgresql://postgres.${dbRef}:t_secret@pw@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`,
  SUPABASE_SERVICE_ROLE_KEY: "t_service_key_value",
});
const TEST_ENV = envFor(TEST_PROJECT_REF);
const LIVE_ENV = envFor(LIVE_PROJECT_REF);
const args = (o: Partial<RestoreArgs> = {}): RestoreArgs => ({ zip: "b.zip", target: "codeclass-test", yes: true, resetOnly: false, ...o });
const noSecrets = (s: string) => {
  for (const v of [...Object.values(TEST_ENV), ...Object.values(LIVE_ENV)]) expect(s).not.toContain(v);
  expect(s).not.toContain("t_secret");
};

describe("restore refuses the live project ref (Review Focus 3)", () => {
  it("refuses when the URL is the live project", () => {
    const r = checkRestoreTarget({ ...TEST_ENV, NEXT_PUBLIC_SUPABASE_URL: LIVE_ENV.NEXT_PUBLIC_SUPABASE_URL });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/LIVE/);
  });

  it("refuses when only DATABASE_URL is the live project", () => {
    const r = checkRestoreTarget({ ...TEST_ENV, DATABASE_URL: LIVE_ENV.DATABASE_URL });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/LIVE/);
  });

  it("refuses the live ref even with --target codeclass-test and --yes, without leaking values", () => {
    const r = restoreGate({ args: args({ yes: true }), env: LIVE_ENV, answer: "RESTORE" });
    expect(r.ok).toBe(false);
    if (!r.ok) noSecrets(r.error);
  });

  it("runRestore refuses the live project before verifying or touching anything", async () => {
    const verify = vi.fn();
    const reset = vi.fn();
    const push = vi.fn();
    await expect(runRestore({ env: LIVE_ENV, zipPath: "x.zip", password: "pw", steps: { verify, reset, push } })).rejects.toThrow(/LIVE/);
    expect(verify).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("matches the DATABASE_URL project exactly, not as a substring", () => {
    const pooler = (user: string, pw: string) => `postgresql://${user}:${pw}@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`;
    expect(dbProjectRef(TEST_ENV.DATABASE_URL)).toBe(TEST_PROJECT_REF);
    expect(dbProjectRef(`postgresql://postgres:pw@db.${TEST_PROJECT_REF}.supabase.co:5432/postgres`)).toBe(TEST_PROJECT_REF);
    // The test ref only inside the password: the URL connects to another project.
    const sneaky = pooler(`postgres.${OTHER_REF}`, `x${TEST_PROJECT_REF}`);
    expect(dbProjectRef(sneaky)).toBe(OTHER_REF);
    expect(checkRestoreTarget({ ...TEST_ENV, DATABASE_URL: sneaky }).ok).toBe(false);
    // The test ref in the password with a plain user, or on a non-Supabase host.
    expect(checkRestoreTarget({ ...TEST_ENV, DATABASE_URL: pooler("postgres", TEST_PROJECT_REF) }).ok).toBe(false);
    expect(checkRestoreTarget({ ...TEST_ENV, DATABASE_URL: `postgresql://postgres.${TEST_PROJECT_REF}:pw@db.example.com:5432/postgres` }).ok).toBe(false);
    expect(checkRestoreTarget({ ...TEST_ENV, DATABASE_URL: "not a url" }).ok).toBe(false);
  });

  it("refuses any project that is not codeclass-test, and a mixed URL/DATABASE_URL", () => {
    expect(checkRestoreTarget(envFor(OTHER_REF)).ok).toBe(false);
    expect(checkRestoreTarget(envFor(TEST_PROJECT_REF, OTHER_REF)).ok).toBe(false);
    expect(checkRestoreTarget({ ...TEST_ENV, SUPABASE_SERVICE_ROLE_KEY: undefined }).ok).toBe(false);
    expect(checkRestoreTarget(TEST_ENV).ok).toBe(true);
  });
});

describe("restore requires --target codeclass-test and the RESTORE confirmation", () => {
  it("refuses without --target or with another target", () => {
    expect(restoreGate({ args: args({ target: undefined }), env: TEST_ENV, answer: null }).ok).toBe(false);
    expect(restoreGate({ args: args({ target: "codeclass-dev" }), env: TEST_ENV, answer: null }).ok).toBe(false);
  });

  it("without --yes, only the exact word RESTORE confirms", () => {
    const g = (answer: string | null) => restoreGate({ args: args({ yes: false }), env: TEST_ENV, answer }).ok;
    expect(g(null)).toBe(false); // no terminal to ask
    expect(g("")).toBe(false);
    expect(g("y")).toBe(false);
    expect(g("restore")).toBe(false);
    expect(g("RESTORE")).toBe(true);
    expect(g(" RESTORE \n")).toBe(true);
    expect(confirmed(true, null)).toBe(true);
  });

  it("parses the arguments and refuses unknown or missing ones", () => {
    expect(parseRestoreArgs(["--zip", "C:\\a b\\x.zip", "--target", "codeclass-test", "--yes"])).toEqual({
      ok: true,
      value: { zip: "C:\\a b\\x.zip", target: "codeclass-test", yes: true, resetOnly: false },
    });
    expect(parseRestoreArgs(["--reset-only", "--target", "codeclass-test"]).ok).toBe(true);
    expect(parseRestoreArgs(["--target", "codeclass-test"]).ok).toBe(false); // no zip
    expect(parseRestoreArgs(["--zip", "--target", "codeclass-test"]).ok).toBe(false);
    expect(parseRestoreArgs(["--zip", "a.zip", "--reset-only"]).ok).toBe(false);
    expect(parseRestoreArgs(["--zip", "a.zip", "--force"]).ok).toBe(false);
  });
});

describe("restore refuses a zip that fails verification", () => {
  it("nothing is reset, pushed or loaded, and the reason is reported", async () => {
    const reset = vi.fn();
    const push = vi.fn();
    const verify = vi.fn(async () => ({ ok: false as const, reason: "The zip would not open with the password." }));
    await expect(runRestore({ env: TEST_ENV, zipPath: "x.zip", password: "t_zip_pw", steps: { preflight: fakeTools, verify, reset, push } })).rejects.toThrow(
      /failed verification, nothing was changed: The zip would not open/,
    );
    expect(verify).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

const DUMP = [
  "SET statement_timeout = 0;",
  "SELECT pg_catalog.set_config('search_path', '', false);",
  "COPY auth.users (instance_id, id, email) FROM stdin;",
  "\\N\tu1\tt_a@x",
  "\\N\tu2\tt_b@x",
  "\\.",
  "COPY public.profiles (id, username) FROM stdin;",
  "u1\tt_a",
  "\\.",
  "COPY public.app_meta (key, value) FROM stdin;",
  "\\.",
  "COPY supabase_migrations.schema_migrations (version, statements, name) FROM stdin;",
  "20261024000001\t{\"create table\"}\tschema",
  "20261024000002\t{}\taccess",
  "\\.",
  "",
].join("\n");

describe("load plan", () => {
  it("puts session_replication_role = replica first and keeps every data COPY", () => {
    const p = buildLoadPlan(DUMP);
    expect(p.sql.split("\n")[0]).toBe("SET session_replication_role = replica;");
    expect(p.tables).toEqual(["auth.users", "public.profiles", "public.app_meta"]);
    expect(p.sql).toContain("\\N\tu2\tt_b@x");
    expect(p.sql).toContain("COPY public.app_meta (key, value) FROM stdin;\n\\.");
  });

  it("drops the migration-history COPY and returns its versions", () => {
    const p = buildLoadPlan(DUMP);
    expect(p.sql).not.toContain("schema_migrations");
    expect(p.sql).not.toContain("20261024000001");
    expect(p.migrationVersions).toEqual(["20261024000001", "20261024000002"]);
  });

  it("refuses a truncated dump and one without auth.users or public tables", () => {
    expect(() => buildLoadPlan(DUMP.split("\n").slice(0, 5).join("\n"))).toThrow(/truncated/);
    expect(() => buildLoadPlan("COPY public.x (a) FROM stdin;\n\\.\n")).toThrow(/auth\.users/);
  });

  it("fails when the backup has migrations the repo lacks; reports repo migrations the backup lacks", () => {
    const repo = repoMigrationVersions(["20261024000001_schema.sql", "20261024000002_access.sql", "20261203000001_x.sql", "README.md"]);
    expect(repo).toEqual(["20261024000001", "20261024000002", "20261203000001"]);
    const ok = checkMigrations(["20261024000001", "20261024000002"], repo);
    expect(ok).toEqual({ ok: true, value: { notInBackup: ["20261203000001"] } });
    const bad = checkMigrations(["20261024000001", "20270101000001"], repo);
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error).toContain("20270101000001");
  });

  it("builds a row-count query from validated names and compares it with the manifest", () => {
    const q = rowCountQuery(["auth.users", "public.profiles"]);
    expect(q).toContain(`from "auth"."users"`);
    expect(q).toContain("union all");
    expect(() => rowCountQuery(["public.x; drop table y"])).toThrow();
    expect(() => rowCountQuery(['public."x"'])).toThrow();
    const actual = parseRowCounts("auth.users|2\npublic.profiles|1\n\n");
    expect(actual).toEqual({ "auth.users": 2, "public.profiles": 1 });
    const expected = { "auth.users": 2, "public.profiles": 2, "supabase_migrations.schema_migrations": 23 };
    expect(countMismatches(expected, actual)).toEqual(["public.profiles: restored 1, backup 2"]);
  });
});

describe("tools are found before anything is wiped", () => {
  it("each install-folder fallback is the expected absolute Windows path", () => {
    // Spelled out segment by segment (joined with one backslash) so no escape sequence can hide a bug.
    const win = (...parts: string[]) => parts.join(String.fromCharCode(92));
    expect(TOOL_FALLBACKS).toEqual({
      pg_dump: win("C:", "Program Files", "PostgreSQL", "17", "bin", "pg_dump.exe"),
      psql: win("C:", "Program Files", "PostgreSQL", "17", "bin", "psql.exe"),
      sevenZip: win("C:", "Program Files", "7-Zip", "7z.exe"),
    });
    for (const p of Object.values(TOOL_FALLBACKS)) expect(path.win32.isAbsolute(p) && p.startsWith("C:" + String.fromCharCode(92))).toBe(true);
  });

  it("with an empty PATH each resolver uses (or names) its fallback", () => {
    const cases: [(e: NodeJS.ProcessEnv) => string, string][] = [
      [resolvePgDump, TOOL_FALLBACKS.pg_dump],
      [resolvePsql, TOOL_FALLBACKS.psql],
      [resolveSevenZip, TOOL_FALLBACKS.sevenZip],
    ];
    for (const [resolve, expected] of cases) {
      let got: string;
      try {
        got = resolve(envOf({ PATH: "" }));
      } catch (e) {
        got = (e as Error).message; // not installed here: the message must name the right fallback
      }
      expect(got).toContain(expected);
    }
  });

  it("a missing psql refuses the restore before verify, reset or push", async () => {
    expect(() => checkRestoreTools(envOf({ PATH: "", PSQL_PATH: MISSING }))).toThrow(/PSQL_PATH/);
    const verify = vi.fn();
    const reset = vi.fn();
    const push = vi.fn();
    const preflight = () => checkRestoreTools(envOf({ PATH: "", PSQL_PATH: MISSING }));
    await expect(runRestore({ env: TEST_ENV, zipPath: "x.zip", password: "t_zip_pw", steps: { preflight, verify, reset, push } })).rejects.toThrow(
      /Refusing, nothing was changed: PSQL_PATH/,
    );
    expect(verify).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("a missing tool refuses the reset before any bucket is emptied", async () => {
    const emptyBuckets = vi.fn();
    for (const toolEnv of [envOf({ PATH: "", PSQL_PATH: MISSING }), envOf({ PATH: "", SEVENZIP_PATH: MISSING })]) {
      const err = await resetTestProject(TEST_ENV, () => undefined, { toolEnv, emptyBuckets }).catch((e: Error) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(PartialRestoreError); // nothing was changed
    }
    expect(emptyBuckets).not.toHaveBeenCalled();
  });

  it("the recovery hint names the reset-only command and db:push:test", () => {
    expect(RECOVERY_HINT).toContain("npm run restore -- --reset-only --target codeclass-test");
    expect(RECOVERY_HINT).toContain("npm run db:push:test");
    expect(new PartialRestoreError("x").projectChanged).toBe(true);
  });
});
