import { describe, expect, it } from "vitest";
import { buildManifest, countCopyRows, projectRefFromUrl } from "../../scripts/lib/backup/manifest";
import { backupCliConfig } from "../../scripts/lib/backup/config";
import { LIVE_PROJECT_REF } from "../env";

const SQL = [
  "SET client_encoding = 'UTF8';",
  "COPY auth.users (instance_id, id, email) FROM stdin;",
  "0\t1\tt_a@example.test",
  "0\t2\tline with \\n escaped newline",
  "\\.",
  "",
  "COPY public.app_meta (key, value) FROM stdin;",
  "\\.",
  "",
  'COPY public."profiles" (id, role) FROM stdin;',
  "1\tteacher",
  "\\.",
].join("\n");

describe("manifest", () => {
  it("counts COPY rows per table, including empty tables", () => {
    expect(countCopyRows(SQL)).toEqual({ "auth.users": 2, "public.app_meta": 0, "public.profiles": 1 });
    expect(countCopyRows("")).toEqual({});
  });

  it("buildManifest records time, project, row counts and sorted files", () => {
    const m = buildManifest({
      createdAt: new Date("2026-12-06T15:00:00Z"),
      projectRef: "abcdefghijklmnopqrst",
      rowCounts: { "public.profiles": 1 },
      files: [
        { bucket: "submissions", path: "a/b/c.ipynb", bytes: 12, sha256: "x".repeat(64) },
        { bucket: "lectures", path: "l/1.pdf", bytes: 3, sha256: "y".repeat(64) },
      ],
    });
    expect(m).toEqual({
      format: 1,
      createdAt: "2026-12-06T15:00:00.000Z",
      projectRef: "abcdefghijklmnopqrst",
      rowCounts: { "public.profiles": 1 },
      files: [
        { bucket: "lectures", path: "l/1.pdf", bytes: 3, sha256: "y".repeat(64) },
        { bucket: "submissions", path: "a/b/c.ipynb", bytes: 12, sha256: "x".repeat(64) },
      ],
      skipped: [],
    });
  });

  it("projectRefFromUrl reads the ref from the Supabase URL", () => {
    expect(projectRefFromUrl("https://abcdefghijklmnopqrst.supabase.co")).toBe("abcdefghijklmnopqrst");
    expect(() => projectRefFromUrl("http://localhost:54321")).toThrow();
  });
});

describe("backup CLI gate", () => {
  const live = {
    NEXT_PUBLIC_SUPABASE_URL: `https://${LIVE_PROJECT_REF}.supabase.co`,
    SUPABASE_SERVICE_ROLE_KEY: "k",
    DATABASE_URL: `postgresql://postgres.${LIVE_PROJECT_REF}:pw@host:5432/postgres`,
    BACKUP_DIR: "C:\\Drive\\Backups",
    BACKUP_PASSWORD: "a long passphrase",
  };

  it("accepts the live project with BACKUP_DIR and BACKUP_PASSWORD", () => {
    const r = backupCliConfig(live);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config).toMatchObject({ outDir: live.BACKUP_DIR, password: live.BACKUP_PASSWORD, env: { projectRef: LIVE_PROJECT_REF } });
  });

  it("refuses anything that is not the live project, and missing settings", () => {
    const test = { ...live, NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" };
    expect(backupCliConfig(test)).toMatchObject({ ok: false, error: expect.stringMatching(/live project/) });
    const mixed = { ...live, DATABASE_URL: "postgresql://postgres.abcdefghijklmnopqrst:pw@host:5432/postgres" };
    expect(backupCliConfig(mixed)).toMatchObject({ ok: false, error: expect.stringMatching(/live project/) });
    expect(backupCliConfig({ ...live, BACKUP_DIR: "" })).toMatchObject({ ok: false, error: expect.stringMatching(/BACKUP_DIR/) });
    expect(backupCliConfig({ ...live, BACKUP_PASSWORD: undefined })).toMatchObject({ ok: false, error: expect.stringMatching(/BACKUP_PASSWORD/) });
    expect(backupCliConfig({ ...live, SUPABASE_SERVICE_ROLE_KEY: undefined })).toMatchObject({ ok: false });
    // Errors never echo the values.
    const r = backupCliConfig(mixed);
    expect(JSON.stringify(r)).not.toContain("pw@host");
  });
});
