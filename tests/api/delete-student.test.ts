import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  adminSeedQuestion,
  adminSeedSubmission,
  cleanupTestUsers,
  fileOfSize,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  trackObject,
  type TestUser,
} from "./helpers";
import { deleteStudent, setStudentActive } from "@/lib/accounts/students";
import { BUCKETS, listStorageObjects } from "@/lib/maintenance/cleanup";

const tag = Math.random().toString(16).slice(2, 8);
const admin = adminClient();
let teacher: TestUser;
let active: TestUser;

async function exists(path: string): Promise<boolean> {
  const { data } = await admin.storage.from("submissions").download(path);
  return data !== null;
}

async function studentSubmits(u: TestUser, assignmentId: string): Promise<string> {
  const path = `${assignmentId}/${u.id}/${randomUUID()}.ipynb`;
  trackObject("submissions", path);
  const up = await u.client.storage.from("submissions").upload(path, fileOfSize(8), { upsert: false, contentType: "application/octet-stream" });
  expect(up.error).toBeNull();
  const { error } = await u.client.rpc("finalize_submission", {
    p_assignment_id: assignmentId,
    p_object_path: path,
    p_original_name: "t_work.ipynb",
  });
  expect(error).toBeNull();
  return path;
}

beforeAll(async () => {
  teacher = await makeTestUser("teacher");
  active = await makeTestUser("student");
}, 120_000);

afterAll(async () => {
  await cleanupTestUsers();
}, 120_000);

describe("deleteStudent", () => {
  it("deleteStudent removes all of the student's rows and objects and nothing else", { timeout: 120_000 }, async () => {
    const A = await makeTestUser("student");
    const B = await makeTestUser("student");
    const title1 = `t_delstu_${tag}_1`;
    const title2 = `t_delstu_${tag}_2`;
    trackAssignmentTitle(title1);
    trackAssignmentTitle(title2);
    const hw1 = await adminSeedAssignment({ title: title1 });
    const hw2 = await adminSeedAssignment({ title: title2 });
    trackFolder("submissions", hw1);
    trackFolder("submissions", hw2);
    for (const hw of [hw1, hw2]) {
      await adminAssign(hw, A.id);
      await adminAssign(hw, B.id);
    }

    // A: hw1 submitted twice (the first becomes a replaced version), hw2 once, plus an abandoned upload.
    const aReplaced = await studentSubmits(A, hw1);
    const aCurrent1 = await studentSubmits(A, hw1);
    const aCurrent2 = await studentSubmits(A, hw2);
    const aAbandoned = `${hw1}/${A.id}/${randomUUID()}.ipynb`;
    trackObject("submissions", aAbandoned);
    expect((await A.client.storage.from("submissions").upload(aAbandoned, fileOfSize(8), { contentType: "application/octet-stream" })).error).toBeNull();
    const b = await adminSeedSubmission(hw1, B.id);
    // A replaced_files row for B too, which must survive.
    const bReplaced = `${hw2}/${B.id}/${randomUUID()}.ipynb`;
    trackObject("submissions", bReplaced);
    expect((await admin.storage.from("submissions").upload(bReplaced, fileOfSize(8), { contentType: "application/octet-stream" })).error).toBeNull();
    expect((await admin.from("replaced_files").insert({ bucket: "submissions", object_path: bReplaced })).error).toBeNull();

    const aPaths = [aReplaced, aCurrent1, aCurrent2, aAbandoned];
    const rf = await admin.from("replaced_files").select("object_path").eq("bucket", "submissions").in("object_path", aPaths);
    expect((rf.data ?? []).map((r) => r.object_path)).toEqual([aReplaced]);
    for (const p of aPaths) expect(await exists(p)).toBe(true);

    expect(await setStudentActive(admin, A.id, false)).toEqual({ ok: true });
    const r = await deleteStudent(admin, A.id, ` ${A.username} `);
    expect(r).toEqual({ ok: true, username: A.username });

    // A: everything gone
    expect((await admin.auth.admin.getUserById(A.id)).data.user).toBeNull();
    expect((await admin.from("profiles").select("id").eq("id", A.id)).data).toEqual([]);
    expect((await admin.from("assignment_students").select("student_id").eq("student_id", A.id)).data).toEqual([]);
    expect((await admin.from("submissions").select("id").eq("student_id", A.id)).data).toEqual([]);
    for (const p of aPaths) expect(await exists(p)).toBe(false);
    const rf2 = await admin.from("replaced_files").select("object_path").eq("bucket", "submissions").in("object_path", aPaths);
    expect(rf2.data).toEqual([]);

    // B and the teacher are untouched
    expect((await admin.from("profiles").select("id").eq("id", B.id)).data).toHaveLength(1);
    expect((await admin.from("submissions").select("id").eq("student_id", B.id)).data).toHaveLength(1);
    expect(await exists(b.objectPath)).toBe(true);
    expect(await exists(bReplaced)).toBe(true);
    expect((await admin.from("replaced_files").select("object_path").eq("object_path", bReplaced)).data).toHaveLength(1);
    expect((await admin.from("profiles").select("id").eq("id", teacher.id)).data).toHaveLength(1);
    expect((await admin.from("assignments").select("id").in("id", [hw1, hw2])).data).toHaveLength(2);
  });

  it("deleteStudent refuses an active student, a wrong username, a teacher id and an unknown id", { timeout: 120_000 }, async () => {
    // active student: refused, nothing deleted
    expect(await deleteStudent(admin, active.id, active.username)).toEqual({
      ok: false,
      message: "Deactivate the student before deleting them.",
    });
    expect((await admin.from("profiles").select("id").eq("id", active.id)).data).toHaveLength(1);

    // deactivated student, wrong username: refused
    const gone = await makeTestUser("student", { isActive: false });
    const hw = await adminSeedAssignment({ title: `t_delstu_${tag}_3` });
    trackAssignmentTitle(`t_delstu_${tag}_3`);
    await adminAssign(hw, gone.id);
    const s = await adminSeedSubmission(hw, gone.id);
    expect(await deleteStudent(admin, gone.id, "someone_else")).toEqual({
      ok: false,
      message: "The username doesn't match.",
    });
    expect(await deleteStudent(admin, gone.id, "")).toEqual({ ok: false, message: "The username doesn't match." });
    expect((await admin.from("profiles").select("id").eq("id", gone.id)).data).toHaveLength(1);
    expect(await exists(s.objectPath)).toBe(true);

    // teacher id and unknown id
    const missing = { ok: false, message: "That student no longer exists." };
    expect(await deleteStudent(admin, teacher.id, teacher.username)).toEqual(missing);
    expect((await admin.from("profiles").select("id").eq("id", teacher.id)).data).toHaveLength(1);
    expect(await deleteStudent(admin, randomUUID(), "anyone")).toEqual(missing);
  });

  it("list_storage_objects with a student filter returns only that student's submission objects", { timeout: 120_000 }, async () => {
    const A = await makeTestUser("student");
    const B = await makeTestUser("student");
    const title = `t_delstu_${tag}_list`;
    trackAssignmentTitle(title);
    const hw = await adminSeedAssignment({ title });
    trackFolder("submissions", hw);
    trackFolder("questions", hw);
    await adminAssign(hw, A.id);
    await adminAssign(hw, B.id);
    const a1 = await studentSubmits(A, hw);
    const aLoose = `${hw}/${A.id}/${randomUUID()}.ipynb`;
    trackObject("submissions", aLoose);
    expect((await admin.storage.from("submissions").upload(aLoose, fileOfSize(8), { contentType: "application/octet-stream" })).error).toBeNull();
    const b = await adminSeedSubmission(hw, B.id);
    const q = await adminSeedQuestion(hw, "t_q.pdf");

    const listed = await listStorageObjects(admin, BUCKETS, A.id);
    expect(listed.map((o) => `${o.bucket}/${o.path}`).sort()).toEqual([`submissions/${a1}`, `submissions/${aLoose}`].sort());
    expect(listed.every((o) => Number.isFinite(o.stamp))).toBe(true);
    // Unfiltered, the same call sees B's submission and the question file.
    const all = new Set((await listStorageObjects(admin, BUCKETS)).map((o) => `${o.bucket}/${o.path}`));
    expect(all.has(`submissions/${b.objectPath}`)).toBe(true);
    expect(all.has(`questions/${q.objectPath}`)).toBe(true);
    // The teacher's session cannot call it.
    const t = await teacher.client.rpc("list_storage_objects", { p_buckets: [...BUCKETS], p_student_id: A.id });
    expect(t.error?.code).toBe("42501");
    expect(t.data).toBeNull();
  });
});
