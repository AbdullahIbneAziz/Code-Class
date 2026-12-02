// The self round-trip (Task 5, Ruling G5): seed t_ data (incl. a 25 MB lecture, Review Focus 4) in
// codeclass-test -> runBackup of the TEST project -> runRestore into the TEST project (reset, replay every
// migration, load, upload) -> row counts and every file's SHA-256 match the manifest -> wipe codeclass-test
// back to a clean, migrated state.
//
// DESTRUCTIVE for codeclass-test: it deletes every user, row and file there. Run it ALONE with
// `npm run test:restore` (never alongside another suite). It is skipped under any other npm script
// (e.g. a bare `vitest run`) so it can never wipe the test project by accident.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { adminAssign, adminSeedAssignment, adminSeedQuestion, adminSeedSubmission, makeTestUser, type TestUser } from "../api/helpers";
import { assertTestTarget } from "../env";
import { usernameToEmail } from "@/lib/auth/username";
import { BUCKETS, listStorageObjects } from "../../src/lib/maintenance/cleanup";
import { runBackup } from "../../scripts/lib/backup/run";
import type { Manifest } from "../../scripts/lib/backup/manifest";
import { checkRestoreTarget, repoMigrationVersions } from "../../scripts/lib/backup/restore-plan";
import { pushMigrations, resetTestProject, RESTORE_PREFIX, runPsql, runRestore, type RestoreSummary } from "../../scripts/lib/backup/restore";
import { makeMasker } from "../../scripts/lib/backup/dump";

const ENABLED = process.env.npm_lifecycle_event === "test:restore";
const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");
const PASSWORD = `t_pw-${randomBytes(12).toString("hex")}`;
const TITLE = `t_restore_${randomBytes(3).toString("hex")}`;
/** The lecture bucket's limit (25 MiB): the largest file a teacher can upload. */
const BIG = 26_214_400;
const LONG = 900_000;

let scratch = "";
let admin: SupabaseClient;
let student: TestUser;
let big: { path: string; sha: string };
let manifest: Manifest;
let summary: RestoreSummary;
const logs: string[] = [];
let wiped = false;

const target = () => {
  const t = checkRestoreTarget(process.env);
  if (!t.ok) throw new Error(t.error);
  return t.value;
};

/** Versions in codeclass-test's migration history (via psql, masked). */
async function appliedMigrations(): Promise<string[]> {
  const out = await runPsql({
    databaseUrl: process.env.DATABASE_URL!,
    sql: "select version from supabase_migrations.schema_migrations order by version;",
    extraArgs: ["-A", "-t"],
    mask: makeMasker([process.env.DATABASE_URL]),
  });
  return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

const repoVersions = async () => repoMigrationVersions(await fs.readdir(path.resolve(__dirname, "../../supabase/migrations")));

async function wipe(): Promise<void> {
  await resetTestProject(target(), (m) => logs.push(m));
  await pushMigrations(target(), (m) => logs.push(m));
  wiped = true;
}

describe.runIf(ENABLED)("backup -> restore round trip on codeclass-test", () => {
  beforeAll(async () => {
    assertTestTarget(process.env);
    target(); // the restore's own gate must accept this project
    admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    scratch = await fs.mkdtemp(path.join(os.tmpdir(), "codeclass restore test "));

    student = await makeTestUser("student");
    const hw = await adminSeedAssignment({ title: TITLE });
    await adminAssign(hw, student.id);
    await adminSeedSubmission(hw, student.id);
    await adminSeedQuestion(hw, "t_question.pdf");

    const { data: lecture, error: lErr } = await admin.from("lectures").insert({ title: TITLE }).select("id").single();
    if (lErr) throw new Error(lErr.message);
    const bytes = randomBytes(BIG);
    big = { path: `${lecture.id}/${randomUUID()}.pdf`, sha: sha(bytes) };
    const { error: uErr } = await admin.storage.from("lectures").upload(big.path, bytes, { contentType: "application/octet-stream", upsert: false });
    if (uErr) throw new Error(`25 MB upload: ${uErr.message}`);
    const { error: fErr } = await admin
      .from("lecture_files")
      .insert({ lecture_id: lecture.id, original_name: "t_big.pdf", object_path: big.path, size_bytes: BIG });
    if (fErr) throw new Error(fErr.message);

    const out = path.join(scratch, "out");
    await fs.mkdir(out);
    const env = { supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!, databaseUrl: process.env.DATABASE_URL! };
    const b = await runBackup({ env, now: new Date(), outDir: out, password: PASSWORD, log: (m) => logs.push(m) });
    manifest = b.manifest;

    summary = await runRestore({ env: target(), zipPath: b.zipPath, password: PASSWORD, log: (m) => logs.push(m) });
  }, LONG);

  afterAll(async () => {
    try {
      if (!wiped) await wipe();
    } finally {
      if (scratch) await fs.rm(scratch, { recursive: true, force: true });
      console.log(logs.join("\n")); // already masked by runBackup / runRestore / resetTestProject
    }
  }, LONG);

  it("the backup held the seeded rows and the 25 MB lecture", () => {
    expect(manifest.projectRef).toBe(target().projectRef);
    const f = manifest.files.find((x) => x.bucket === "lectures" && x.path === big.path);
    expect(f).toEqual({ bucket: "lectures", path: big.path, bytes: BIG, sha256: big.sha });
    expect(manifest.rowCounts["auth.users"]).toBeGreaterThanOrEqual(1);
    expect(manifest.rowCounts["public.lecture_files"]).toBeGreaterThanOrEqual(1);
  });

  it("every table's row count after the restore equals the manifest (incl. auth.users)", () => {
    for (const [t, n] of Object.entries(manifest.rowCounts)) {
      if (t === "supabase_migrations.schema_migrations") continue;
      expect(summary.rowCounts[t], t).toBe(n);
    }
    expect(summary.authUsers).toBe(manifest.rowCounts["auth.users"]);
    expect(summary.files).toBe(manifest.files.length);
  });

  it("the 25 MB lecture comes back byte-for-byte (Review Focus 4), as does every file", async () => {
    const { data, error } = await admin.storage.from("lectures").download(big.path);
    expect(error).toBeNull();
    const bytes = new Uint8Array(await data!.arrayBuffer());
    expect(bytes.length).toBe(BIG);
    expect(sha(bytes)).toBe(big.sha);
    const listed = await listStorageObjects(admin, BUCKETS);
    expect(listed.map((o) => `${o.bucket}/${o.path}`).sort()).toEqual(manifest.files.map((f) => `${f.bucket}/${f.path}`).sort());
  }, 120_000);

  it("the restored rows are the seeded ones, and the restored student can sign in", async () => {
    const { data: hw } = await admin.from("assignments").select("id").eq("title", TITLE);
    expect(hw).toHaveLength(1);
    const { data: prof } = await admin.from("profiles").select("id").eq("username", student.username).single();
    expect(prof?.id).toBe(student.id);
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data, error } = await anon.auth.signInWithPassword({ email: usernameToEmail(student.username), password: student.password });
    expect(error).toBeNull();
    expect(data.user?.id).toBe(student.id);
    // RLS came back with the replayed migrations: the student sees their own assignment only.
    const own = await anon.from("assignments").select("title");
    expect(own.data?.map((r) => r.title)).toEqual([TITLE]);
  });

  it("every repo migration was replayed onto the reset project", async () => {
    expect(summary.migrationsNotInBackup).toEqual([]);
    expect(await appliedMigrations()).toEqual(await repoVersions());
  });

  it("left no decrypted restore folder behind and never logged the zip password", async () => {
    expect((await fs.readdir(os.tmpdir())).filter((n) => n.startsWith(RESTORE_PREFIX))).toEqual([]);
    expect(logs.join("\n")).not.toContain(PASSWORD);
    expect(logs.join("\n")).not.toContain(process.env.DATABASE_URL!);
  });

  it("wipes codeclass-test back to a clean, migrated state", async () => {
    await wipe();
    const users = await admin.auth.admin.listUsers({ page: 1, perPage: 50 });
    expect(users.error).toBeNull();
    expect(users.data.users).toEqual([]);
    expect(await listStorageObjects(admin, BUCKETS)).toEqual([]);
    for (const t of ["profiles", "assignments", "lectures", "lecture_files", "submissions", "app_meta"]) {
      const { count, error } = await admin.from(t).select("*", { count: "exact", head: true });
      expect(error, t).toBeNull();
      expect(count, t).toBe(0);
    }
    const repo = await repoVersions();
    expect(repo.length).toBeGreaterThan(20);
    expect(await appliedMigrations()).toEqual(repo);
    expect(logs.join("\n")).not.toContain(PASSWORD);
  }, LONG);
});
