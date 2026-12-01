// Runs runCleanup over the WHOLE test project with an injected clock (nowMs = now + 2 h makes every
// orphan "old"). It lives outside tests/api so `npm run test:api` never runs it beside other suites: run it
// alone with `npm run test:cleanup` when nothing else is using the test project (parallel rule).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  adminSeedQuestion,
  adminSeedSolution,
  adminSeedSubmission,
  cleanupTestUsers,
  fileOfSize,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  trackLecture,
  trackObject,
  type TestUser,
} from "../api/helpers";
import { cleanUpIfDue, cleanupMessage, runCleanup } from "@/lib/maintenance/cleanup";

const HOUR = 3_600_000;
const tag = Math.random().toString(16).slice(2, 8);
const admin = adminClient();
let student: TestUser;
let hw: string;
let lectureId: string;
let live: { bucket: string; path: string }[] = [];
let savedMeta: { value: string | null } | null = null;

async function exists(bucket: string, path: string): Promise<boolean> {
  const { data } = await admin.storage.from(bucket).download(path);
  return data !== null;
}

/** Uploads an object with no row (cleanup registered first). */
async function orphan(bucket: string, path: string): Promise<string> {
  trackObject(bucket, path);
  const { error } = await admin.storage.from(bucket).upload(path, fileOfSize(8), { upsert: false, contentType: "application/octet-stream" });
  if (error) throw new Error(`orphan upload ${bucket}/${path}: ${error.message}`);
  return path;
}

const subPath = () => `${hw}/${student.id}/${randomUUID()}.ipynb`;
const teacherOrphans = () => ({
  questions: `${hw}/${randomUUID()}.pdf`,
  solutions: `${hw}/${randomUUID()}.ipynb`,
  lectures: `${lectureId}/${randomUUID()}.pdf`,
});

async function readMeta(): Promise<string | null> {
  const { data, error } = await admin.from("app_meta").select("value").eq("key", "last_cleanup_at").maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.value as string | null | undefined) ?? null;
}

async function setMeta(value: string | null) {
  const { error } = await admin.from("app_meta").upsert({ key: "last_cleanup_at", value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

async function expectLiveKept() {
  for (const l of live) expect(await exists(l.bucket, l.path), `${l.bucket}/${l.path}`).toBe(true);
}

beforeAll(async () => {
  const { data, error } = await admin.from("app_meta").select("value").eq("key", "last_cleanup_at").maybeSingle();
  if (error) throw new Error(error.message);
  savedMeta = data ? { value: data.value as string | null } : null;

  student = await makeTestUser("student");
  const title = `t_cleanup_${tag}`;
  trackAssignmentTitle(title);
  hw = await adminSeedAssignment({ title });
  for (const b of ["questions", "solutions", "submissions"]) trackFolder(b, hw);
  await adminAssign(hw, student.id);

  const lec = await admin.from("lectures").insert({ title: `t_cleanup_lec_${tag}` }).select("id").single();
  if (lec.error) throw new Error(lec.error.message);
  lectureId = lec.data.id as string;
  trackLecture(lectureId);
  trackFolder("lectures", lectureId);
  const lPath = `${lectureId}/${randomUUID()}.pdf`;
  trackObject("lectures", lPath);
  expect((await admin.storage.from("lectures").upload(lPath, fileOfSize(8), { contentType: "application/octet-stream" })).error).toBeNull();
  const lf = await admin
    .from("lecture_files")
    .insert({ lecture_id: lectureId, original_name: "t_l.pdf", object_path: lPath, size_bytes: 8 });
  expect(lf.error).toBeNull();

  const sub = await adminSeedSubmission(hw, student.id);
  const q = await adminSeedQuestion(hw, "t_q.pdf");
  const s = await adminSeedSolution(hw, "t_s.ipynb");
  live = [
    { bucket: "submissions", path: sub.objectPath },
    { bucket: "questions", path: q.objectPath },
    { bucket: "solutions", path: s.objectPath },
    { bucket: "lectures", path: lPath },
  ];
}, 120_000);

afterAll(async () => {
  if (savedMeta) await setMeta(savedMeta.value);
  else await admin.from("app_meta").delete().eq("key", "last_cleanup_at");
  await cleanupTestUsers();
}, 120_000);

describe("file clean-up", () => {
  it("replaced files older than 1 hour are removed with their rows; younger ones stay", { timeout: 120_000 }, async () => {
    const now = Date.now();
    const old = await orphan("submissions", subPath());
    const young = await orphan("submissions", subPath());
    const rows = [
      { bucket: "submissions", object_path: old, replaced_at: new Date(now - 2 * HOUR).toISOString() },
      { bucket: "submissions", object_path: young, replaced_at: new Date(now).toISOString() },
      // A stale replaced_files row that a live submission still points to: the file must survive.
      { bucket: "submissions", object_path: live[0].path, replaced_at: new Date(now - 2 * HOUR).toISOString() },
    ];
    expect((await admin.from("replaced_files").insert(rows)).error).toBeNull();

    const r = await runCleanup(admin, now);
    expect(r.removed).toBeGreaterThanOrEqual(1);

    expect(await exists("submissions", old)).toBe(false);
    expect(await exists("submissions", young)).toBe(true);
    const left = await admin
      .from("replaced_files")
      .select("object_path")
      .eq("bucket", "submissions")
      .in("object_path", [old, young]);
    expect((left.data ?? []).map((x) => x.object_path)).toEqual([young]);
    await expectLiveKept();
    expect(await readMeta()).toBe(new Date(now).toISOString());
  });

  it("a recent orphan and every live file are kept", { timeout: 120_000 }, async () => {
    const t = teacherOrphans();
    const paths = {
      submissions: await orphan("submissions", subPath()),
      questions: await orphan("questions", t.questions),
      solutions: await orphan("solutions", t.solutions),
      lectures: await orphan("lectures", t.lectures),
    };
    await runCleanup(admin, Date.now());
    for (const [bucket, path] of Object.entries(paths)) expect(await exists(bucket, path), bucket).toBe(true);
    await expectLiveKept();
  });

  it("an abandoned upload older than 1 hour is removed", { timeout: 120_000 }, async () => {
    const abandoned = await orphan("submissions", subPath());
    const r = await runCleanup(admin, Date.now() + 2 * HOUR);
    expect(r.removed).toBeGreaterThanOrEqual(1);
    expect(await exists("submissions", abandoned)).toBe(false);
    await expectLiveKept();
  });

  it("teacher orphans in questions/solutions/lectures are removed after 1 hour", { timeout: 120_000 }, async () => {
    const t = teacherOrphans();
    for (const [bucket, path] of Object.entries(t)) await orphan(bucket, path);
    const r = await runCleanup(admin, Date.now() + 2 * HOUR);
    expect(r.removed).toBeGreaterThanOrEqual(3);
    for (const [bucket, path] of Object.entries(t)) expect(await exists(bucket, path), bucket).toBe(false);
    await expectLiveKept();
  });

  it("an old object whose replaced_files row is younger than 1 hour is kept with its row", { timeout: 120_000 }, async () => {
    const nowMs = Date.now() + 2 * HOUR;
    const path = await orphan("submissions", subPath());
    const row = { bucket: "submissions", object_path: path, replaced_at: new Date(nowMs - 30 * 60_000).toISOString() };
    expect((await admin.from("replaced_files").insert(row)).error).toBeNull();
    await runCleanup(admin, nowMs);
    expect(await exists("submissions", path)).toBe(true);
    const left = await admin.from("replaced_files").select("object_path").eq("bucket", "submissions").eq("object_path", path);
    expect(left.data).toHaveLength(1);
    await expectLiveKept();
  });

  it("two due checks at once start exactly one run, claimed before it starts", { timeout: 120_000 }, async () => {
    const now = Date.now();
    await setMeta(new Date(now - 7 * HOUR).toISOString());
    const results = await Promise.all([cleanUpIfDue(admin, now), cleanUpIfDue(admin, now + 1)]);
    expect(results.filter((r) => r.ran)).toHaveLength(1);
    const meta = await readMeta();
    expect([new Date(now).toISOString(), new Date(now + 1).toISOString()]).toContain(meta);

    // With no row at all, the claim is an insert; the second concurrent insert loses.
    await admin.from("app_meta").delete().eq("key", "last_cleanup_at");
    const r2 = await Promise.all([cleanUpIfDue(admin, now), cleanUpIfDue(admin, now + 1)]);
    expect(r2.filter((r) => r.ran)).toHaveLength(1);
    await expectLiveKept();
  });

  it("maybeCleanUp runs at most once every 6 hours", { timeout: 120_000 }, async () => {
    const now = Date.now();
    const recent = new Date(now - 1 * HOUR).toISOString();
    await setMeta(recent);
    expect(await cleanUpIfDue(admin, now)).toEqual({ ran: false });
    expect(await readMeta()).toBe(recent);

    await setMeta(new Date(now - 7 * HOUR).toISOString());
    const r = await cleanUpIfDue(admin, now);
    expect(r.ran).toBe(true);
    expect(await readMeta()).toBe(new Date(now).toISOString());
    await expectLiveKept();
  });

  it("result copy", () => {
    expect(cleanupMessage(0)).toBe("Nothing to clean up.");
    expect(cleanupMessage(1)).toBe("Removed 1 file.");
    expect(cleanupMessage(3)).toBe("Removed 3 files.");
  });
});
