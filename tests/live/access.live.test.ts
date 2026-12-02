import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadLiveSuiteEnv } from "../env";

// Live access checks (§17.2). Started only by `npm run test:live` (ALLOW_LIVE_DB=1).
// Self-contained on purpose: tests/api/helpers.ts loads the TEST env at import time.
// Every row, object and user created here is a t_ item removed in afterAll.
// The admin client is used for set-up and clean-up only; every assertion uses the anon key or a user session.
await loadLiveSuiteEnv(); // finds this file itself from the Vitest state; refuses outside tests/live

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = () => createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);
const admin: SupabaseClient = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);
const domain = process.env.NEXT_PUBLIC_LOGIN_EMAIL_DOMAIN!;
const HOUR = 3_600_000;
const BUCKETS = ["lectures", "questions", "solutions", "submissions"] as const;
// anon has no privileges on any app table, so PostgREST answers 42501 (a misspelt table would give PGRST205 and fail).
const TABLES = [
  "profiles", "lectures", "lecture_files", "assignments", "assignment_files",
  "assignment_students", "submissions", "replaced_files", "app_meta",
];

type U = { id: string; client: SupabaseClient };
const userIds: string[] = [];
const assignmentIds: string[] = [];
const lectureIds: string[] = [];
const objects: { bucket: string; path: string }[] = [];

// Cleanup is registered before anything is created.
afterAll(async () => {
  const errors: string[] = [];
  for (const b of BUCKETS) {
    const paths = objects.filter((o) => o.bucket === b).map((o) => o.path);
    if (!paths.length) continue;
    const { error } = await admin.storage.from(b).remove(paths);
    if (error) errors.push(`remove ${b}: ${error.message}`);
    await admin.from("replaced_files").delete().eq("bucket", b).in("object_path", paths);
  }
  if (lectureIds.length) {
    const { error } = await admin.from("lectures").delete().in("id", lectureIds); // lecture_files cascade
    if (error) errors.push(`lectures: ${error.message}`);
  }
  if (assignmentIds.length) {
    const { error } = await admin.from("assignments").delete().in("id", assignmentIds);
    if (error) errors.push(`assignments: ${error.message}`);
  }
  for (const id of userIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error && error.status !== 404) errors.push(`deleteUser: ${error.message}`);
  }
  if (errors.length) throw new Error(`cleanup problems: ${errors.join("; ")}`);
}, 60_000);

async function makeStudent(): Promise<U> {
  const username = `t_live_${randomBytes(3).toString("hex")}`;
  const password = `Pw-${randomBytes(9).toString("hex")}`;
  const email = `${username}@${domain}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  userIds.push(data.user.id);
  const { error: pErr } = await admin.from("profiles").insert({
    id: data.user.id, role: "student", username, display_name: "t_live student", is_active: true, must_change_password: false,
  });
  if (pErr) throw new Error(`profile insert failed: ${pErr.message}`);
  const client = anon();
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw new Error(`sign-in failed: ${sErr.message}`);
  return { id: data.user.id, client };
}

async function seedAssignment(partial: Record<string, unknown> = {}): Promise<string> {
  const now = Date.now();
  const { data, error } = await admin
    .from("assignments")
    .insert({
      kind: "homework", title: "t_live_access", max_marks: 10,
      visible_from: new Date(now - 3 * HOUR).toISOString(),
      opens_at: new Date(now - 2 * HOUR).toISOString(),
      due_at: new Date(now + 24 * HOUR).toISOString(),
      ...partial,
    })
    .select("id")
    .single();
  if (error) throw new Error(`seed assignment failed: ${error.message}`);
  assignmentIds.push(data.id);
  return data.id as string;
}

async function assign(a: string, s: string) {
  const { error } = await admin.from("assignment_students").insert({ assignment_id: a, student_id: s });
  if (error) throw new Error(`assign failed: ${error.message}`);
}

async function putObject(bucket: string, p: string, body = '{"cells":[]}') {
  objects.push({ bucket, path: p });
  const { error } = await admin.storage.from(bucket).upload(p, new Blob([body], { type: "application/octet-stream" }), {
    upsert: false, contentType: "application/octet-stream",
  });
  if (error) throw new Error(`seed upload failed: ${error.message}`);
}

async function seedSubmission(a: string, s: string): Promise<string> {
  const p = `${a}/${s}/${randomUUID()}.ipynb`;
  await putObject("submissions", p);
  const { error } = await admin.from("submissions").insert({
    assignment_id: a, student_id: s, original_name: "t_live.ipynb", object_path: p, size_bytes: 12,
    submitted_at: new Date().toISOString(),
  });
  if (error) throw new Error(`seed submission failed: ${error.message}`);
  return p;
}

async function seedFileRow(a: string, bucket: "questions" | "solutions", ext: string): Promise<string> {
  const p = `${a}/${randomUUID()}.${ext}`;
  await putObject(bucket, p, "t_live");
  const { error } = await admin.from("assignment_files").insert({
    assignment_id: a, purpose: bucket === "questions" ? "question" : "solution",
    original_name: `t_live.${ext}`, object_path: p, size_bytes: 6,
  });
  if (error) throw new Error(`seed file row failed: ${error.message}`);
  return p;
}

async function seedLecture(): Promise<string> {
  const { data, error } = await admin.from("lectures").insert({ title: "t_live_lecture" }).select("id").single();
  if (error) throw new Error(`seed lecture failed: ${error.message}`);
  lectureIds.push(data.id);
  const p = `${data.id}/${randomUUID()}.pdf`;
  await putObject("lectures", p, "t_live");
  const { error: fErr } = await admin.from("lecture_files").insert({
    lecture_id: data.id, original_name: "t_live.pdf", object_path: p, size_bytes: 6,
  });
  if (fErr) throw new Error(`seed lecture file failed: ${fErr.message}`);
  return p;
}

const signFails = async (c: SupabaseClient, bucket: string, p: string) =>
  expect((await c.storage.from(bucket).createSignedUrl(p, 60)).error, `${bucket}/${p}`).not.toBeNull();
const downloadFails = async (c: SupabaseClient, bucket: string, p: string) =>
  expect((await c.storage.from(bucket).download(p)).error, `${bucket}/${p}`).not.toBeNull();
/** anon is refused outright: permission denied (42501), no data. A misspelt table would give PGRST205 and fail. */
async function denied(c: SupabaseClient, table: string) {
  const r = await c.from(table).select("*").limit(5);
  expect(r.error?.code, table).toBe("42501");
  expect(r.data, table).toBeNull();
}
/** A signed-in student gets nothing: RLS filters to no rows, or the table is not granted to them (42501). Any other error fails. */
async function nothingForStudent(c: SupabaseClient, table: string) {
  const r = await c.from(table).select("*").limit(5);
  if (r.error) {
    expect(r.error.code, table).toBe("42501");
    expect(r.data, table).toBeNull();
  } else {
    expect(r.data, table).toEqual([]);
  }
}

let a: U, b: U, d: U;
let shared: string, bOnly: string;
let bSub: string, bOnlyQuestion: string, sharedSolution: string, lecturePath: string;

beforeAll(async () => {
  a = await makeStudent();
  b = await makeStudent();
  d = await makeStudent();
  shared = await seedAssignment(); // A and B, open, deadline tomorrow
  bOnly = await seedAssignment(); // B only
  for (const s of [a, b]) await assign(shared, s.id);
  await assign(bOnly, b.id);
  bSub = await seedSubmission(shared, b.id);
  bOnlyQuestion = await seedFileRow(bOnly, "questions", "pdf");
  sharedSolution = await seedFileRow(shared, "solutions", "pdf");
  lecturePath = await seedLecture();
}, 90_000);

describe("live access checks", () => {
  it("anon reads nothing: every app table and every bucket (each against its own real object)", async () => {
    const c = anon();
    for (const t of TABLES) await denied(c, t);
    const real: Record<(typeof BUCKETS)[number], string> = {
      lectures: lecturePath, questions: bOnlyQuestion, solutions: sharedSolution, submissions: bSub,
    };
    for (const bucket of BUCKETS) {
      const list = await c.storage.from(bucket).list();
      expect(list.data ?? [], bucket).toHaveLength(0);
      await signFails(c, bucket, real[bucket]);
      await downloadFails(c, bucket, real[bucket]);
      // the object really exists (set-up side only), so the refusal above is access control, not a wrong path
      const exists = await admin.storage.from(bucket).download(real[bucket]);
      expect(exists.error, `${bucket} seed exists`).toBeNull();
    }
  });

  it("student A cannot read or sign B's submission", async () => {
    const { data } = await a.client.from("submissions").select("id").eq("student_id", b.id);
    expect(data ?? []).toHaveLength(0);
    await signFails(a.client, "submissions", bSub);
    await downloadFails(a.client, "submissions", bSub);
  });

  it("student A cannot read or sign work that is assigned only to B", async () => {
    const { data } = await a.client.from("assignments").select("id").eq("id", bOnly);
    expect(data ?? []).toHaveLength(0);
    const files = await a.client.from("assignment_files").select("id").eq("assignment_id", bOnly);
    expect(files.data ?? []).toHaveLength(0);
    await signFails(a.client, "questions", bOnlyQuestion);
    // control: A does see the assignment shared with them
    const own = await a.client.from("assignments").select("id").eq("id", shared);
    expect(own.data ?? []).toHaveLength(1);
  });

  it("a deactivated student gets nothing: no rows, no signed URLs", async () => {
    await assign(shared, d.id);
    const own = await seedSubmission(shared, d.id);
    expect((await d.client.storage.from("submissions").createSignedUrl(own, 60)).error).toBeNull(); // active control
    const { error } = await admin.from("profiles").update({ is_active: false }).eq("id", d.id);
    expect(error).toBeNull();
    for (const t of ["profiles", "assignment_students", "assignments", "assignment_files", "submissions", "lectures"]) {
      await nothingForStudent(d.client, t);
    }
    await signFails(d.client, "submissions", own);
    await signFails(d.client, "questions", bOnlyQuestion);
  });

  it("public sign-up is refused", async () => {
    const username = `t_live_${randomBytes(3).toString("hex")}`;
    const res = await anon().auth.signUp({ email: `${username}@${domain}`, password: `Pw-${randomBytes(9).toString("hex")}` });
    if (res.data.user) userIds.push(res.data.user.id); // should not happen; make sure it is removed anyway
    expect(res.error?.code, "signUp must be refused as disabled").toBe("signup_disabled");
    expect(res.error?.message).toMatch(/signups not allowed/i);
    expect(res.data.user).toBeNull();
  });

  it("a solution is neither readable nor signable before the student's own deadline", async () => {
    const rows = await a.client.from("assignment_files").select("id").eq("assignment_id", shared).eq("purpose", "solution");
    expect(rows.data ?? []).toHaveLength(0);
    await signFails(a.client, "solutions", sharedSolution);
    await downloadFails(a.client, "solutions", sharedSolution);
  });

  it("uploads with a non-octet-stream type or a wrong extension are refused", async () => {
    const path = (ext: string) => {
      const p = `${shared}/${a.id}/${randomUUID()}.${ext}`;
      objects.push({ bucket: "submissions", path: p });
      return p;
    };
    const up = (p: string, type: string, name = "x") =>
      a.client.storage.from("submissions").upload(p, new Blob([name], { type }), { upsert: false, contentType: type });
    expect((await up(path("ipynb"), "application/pdf")).error, "non-octet-stream type").not.toBeNull();
    expect((await up(path("exe"), "application/octet-stream")).error, "wrong extension").not.toBeNull();
    // control: a right-type, right-extension upload to the student's own folder is accepted
    expect((await up(path("ipynb"), "application/octet-stream")).error, "control").toBeNull();
  });
});
