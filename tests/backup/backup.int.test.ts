// Runs the real backup (pg_dump + storage download + 7-Zip) against the TEST project only
// (.env.test.local via tests/api/helpers -> loadTestEnv, which refuses the live ref). Run it alone with
// `npm run test:backup`: it reads the whole test project, so other suites' rows may appear in the dump.
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminAssign,
  adminSeedAssignment,
  adminSeedQuestion,
  adminSeedSubmission,
  cleanupTestUsers,
  makeTestUser,
  type TestUser,
} from "../api/helpers";
import { assertTestTarget } from "../env";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { finishBackup, LAST_BACKUP_KEY, markBackupDone } from "../../scripts/lib/backup/finish";
import { runBackup } from "../../scripts/lib/backup/run";
import { verifyBackup } from "../../scripts/lib/backup/verify";
import { resolveSevenZip } from "../../scripts/lib/backup/tools";
import type { Manifest } from "../../scripts/lib/backup/manifest";

const run = promisify(execFile);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const PASSWORD = `t_pw-${randomBytes(12).toString("hex")}`;
const TITLE = `t_backup_${randomBytes(3).toString("hex")}`;
const NOW = new Date();

let scratch = "";
let student: TestUser;
let sub: { objectPath: string };
let question: { objectPath: string };
let zipPath = "";
let manifest: Manifest;
let extracted = "";
let admin: SupabaseClient;
let previousLastBackup: string | null = null;

beforeAll(async () => {
  assertTestTarget(process.env);
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), "codeclass backup test "));
  admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const prev = await admin.from("app_meta").select("value").eq("key", LAST_BACKUP_KEY).maybeSingle();
  previousLastBackup = (prev.data?.value as string | undefined) ?? null;
  student = await makeTestUser("student");
  const hw = await adminSeedAssignment({ title: TITLE });
  await adminAssign(hw, student.id);
  sub = await adminSeedSubmission(hw, student.id);
  question = await adminSeedQuestion(hw, "t_question.pdf");

  const out = path.join(scratch, "out dir");
  await fs.mkdir(out);
  const r = await runBackup({
    env: {
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
      serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
      databaseUrl: process.env.DATABASE_URL!,
    },
    now: NOW,
    outDir: out,
    password: PASSWORD,
  });
  zipPath = r.zipPath;
  manifest = r.manifest;

  extracted = path.join(scratch, "extracted");
  await run(resolveSevenZip(), ["x", `-p${PASSWORD}`, "-y", "-bso0", "-bsp0", `-o${extracted}`, zipPath], { windowsHide: true });
}, 300_000);

afterAll(async () => {
  try {
    if (admin) {
      if (previousLastBackup === null) await admin.from("app_meta").delete().eq("key", LAST_BACKUP_KEY);
      else await admin.from("app_meta").upsert({ key: LAST_BACKUP_KEY, value: previousLastBackup }, { onConflict: "key" });
    }
    await cleanupTestUsers();
  } finally {
    if (scratch) await fs.rm(scratch, { recursive: true, force: true });
  }
});

describe("runBackup (test project)", () => {
  it("writes codeclass-backup-<UK date>.zip into the output folder and nothing else", async () => {
    expect(path.basename(zipPath)).toMatch(/^codeclass-backup-\d{4}-\d{2}-\d{2}(-\d+)?\.zip$/);
    expect(await fs.readdir(path.dirname(zipPath))).toEqual([path.basename(zipPath)]);
  });

  it("the zip is encrypted: it will not open with a wrong password", async () => {
    await expect(
      run(resolveSevenZip(), ["t", "-pnot-the-password", "-bso0", "-bsp0", zipPath], { windowsHide: true }),
    ).rejects.toBeTruthy();
  });

  it("the zip holds data.sql, manifest.json, migrations/ and project-settings.md", async () => {
    const top = (await fs.readdir(extracted)).sort();
    expect(top).toEqual(["data.sql", "files", "manifest.json", "migrations", "project-settings.md"]);

    const sql = await fs.readFile(path.join(extracted, "data.sql"), "utf8");
    expect(sql).toMatch(/^COPY auth\.users \(/m);
    expect(sql).toMatch(/^COPY auth\.identities \(/m);
    expect(sql).toMatch(/^COPY supabase_migrations\.schema_migrations \(/m);
    for (const t of ["profiles", "assignments", "assignment_students", "submissions", "assignment_files", "app_meta"]) {
      expect(sql).toMatch(new RegExp(`^COPY public\\.${t} \\(`, "m"));
    }
    expect(sql).not.toMatch(/^COPY storage\./m);
    expect(sql).toContain(TITLE);
    expect(sql).toContain(student.username);

    const onDisk = JSON.parse(await fs.readFile(path.join(extracted, "manifest.json"), "utf8")) as Manifest;
    expect(onDisk).toEqual(manifest);
    expect(manifest.projectRef).toBe(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0]);
    expect(manifest.createdAt).toBe(NOW.toISOString());
    expect(manifest.rowCounts["public.assignments"]).toBeGreaterThanOrEqual(1);
    expect(manifest.rowCounts["auth.users"]).toBeGreaterThanOrEqual(1);

    const migrations = (await fs.readdir(path.join(extracted, "migrations"))).sort();
    const source = (await fs.readdir(path.resolve(__dirname, "../../supabase/migrations"))).filter((f) => f.endsWith(".sql")).sort();
    expect(migrations).toEqual(source);
    const settings = await fs.readFile(path.join(extracted, "project-settings.md"), "utf8");
    expect(settings).toBe(await fs.readFile(path.resolve(__dirname, "../../supabase/project-settings.md"), "utf8"));
  });

  it("both seeded files are in the zip with the size and SHA-256 the manifest records", async () => {
    const seeded = [
      { bucket: "submissions", path: sub.objectPath, body: '{"cells":[]}' },
      { bucket: "questions", path: question.objectPath, body: "%PDF-1.4 t_question" },
    ];
    for (const s of seeded) {
      const entry = manifest.files.find((f) => f.bucket === s.bucket && f.path === s.path);
      expect(entry, `${s.bucket}/${s.path} in manifest`).toBeDefined();
      expect(entry!.bytes).toBe(Buffer.byteLength(s.body));
      expect(entry!.sha256).toBe(sha(s.body));
      const bytes = await fs.readFile(path.join(extracted, "files", s.bucket, ...s.path.split("/")));
      expect(bytes.length).toBe(entry!.bytes);
      expect(sha(bytes)).toBe(entry!.sha256);
    }
  });

  it("every manifest file is present with matching size and SHA-256", async () => {
    for (const f of manifest.files) {
      const bytes = await fs.readFile(path.join(extracted, "files", f.bucket, ...f.path.split("/")));
      expect(bytes.length, `${f.bucket}/${f.path}`).toBe(f.bytes);
      expect(sha(bytes), `${f.bucket}/${f.path}`).toBe(f.sha256);
    }
  });

  it("leaves no plaintext staging folder behind", async () => {
    const left = (await fs.readdir(os.tmpdir())).filter((n) => n.startsWith("codeclass-backup-staging-"));
    expect(left).toEqual([]);
  });
});

describe("verification and last backup (test project)", () => {
  it("verifyBackup passes the real backup, and finishBackup writes last_backup_at then keeps retention", async () => {
    const v = await verifyBackup(zipPath, PASSWORD);
    expect(v.ok, JSON.stringify(v)).toBe(true);
    expect((await verifyBackup(zipPath, "not-the-password")).ok).toBe(false);

    const now = new Date();
    const r = await finishBackup({
      zipPath,
      password: PASSWORD,
      outDir: path.dirname(zipPath),
      markBackupDone: () => markBackupDone(admin, now),
    });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.ok && r.deleted).toEqual([]);
    const row = await admin.from("app_meta").select("value").eq("key", LAST_BACKUP_KEY).single();
    expect(row.data?.value).toBe(now.toISOString());
  }, 120_000);
});

describe("runBackup failure", () => {
  it("a failed dump leaves no zip and no plaintext, and never prints the connection string", async () => {
    const out = path.join(scratch, "fail out");
    await fs.mkdir(out);
    const good = process.env.DATABASE_URL!;
    const wrongPw = `t_wrong-${randomBytes(6).toString("hex")}`;
    const at = good.lastIndexOf("@");
    const colon = good.indexOf(":", good.indexOf("://") + 3);
    const badUrl = `${good.slice(0, colon + 1)}${wrongPw}${good.slice(at)}`;
    const logged: string[] = [];
    const err = await runBackup({
      env: { supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!, databaseUrl: badUrl },
      now: NOW,
      outDir: out,
      password: PASSWORD,
      log: (m) => logged.push(m),
    }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const text = [(err as Error).message, ...logged].join("\n");
    expect(text).toMatch(/pg_dump failed/);
    expect(text).not.toContain(wrongPw);
    expect(text).not.toContain(badUrl);
    expect(text).not.toContain(PASSWORD);
    expect(await fs.readdir(out)).toEqual([]);
    const left = (await fs.readdir(os.tmpdir())).filter((n) => n.startsWith("codeclass-backup-staging-"));
    expect(left).toEqual([]);
  }, 120_000);
});
