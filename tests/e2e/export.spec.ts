import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  trackObject,
} from "../api/helpers";
import { cleanupAfterAll, expectPath, loginVia } from "./helpers";

cleanupAfterAll();

const admin = adminClient();
const HOUR = 3_600_000;
const ITEMS_HEADER =
  "Type,Title,Show from,Start,Deadline or end,Status,Submitted at,Late,Mark,Out of,Feedback,Marked at,Excused,File";
const PROFILE_HEADER = "Username,Display name,Joined,Last login,Active,Deactivated on";

const hasBom = (b: Uint8Array) => b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;

async function putObject(assignmentId: string, studentId: string, ext: string, bytes: string): Promise<string> {
  const path = `${assignmentId}/${studentId}/${randomUUID()}.${ext}`;
  trackObject("submissions", path);
  const { error } = await admin.storage
    .from("submissions")
    .upload(path, new Blob([bytes], { type: "application/octet-stream" }), { upsert: false, contentType: "application/octet-stream" });
  if (error) throw new Error(`upload failed: ${error.message}`);
  return path;
}

async function downloadZip(page: Page, row: Locator) {
  const dl = page.waitForEvent("download");
  await row.getByRole("button", { name: "Export data" }).click();
  const download = await dl;
  const file = await download.path();
  return { name: download.suggestedFilename(), entries: unzipSync(new Uint8Array(await readFile(file))) };
}

test("export contains the profile, one row per item and the latest files", async ({ page }) => {
  test.setTimeout(90_000);
  const teacher = await makeTestUser("teacher");
  const student = await makeTestUser("student", { displayName: "t_Export Kid" });
  const nowMs = new Date().getTime();
  const tag = Math.random().toString(16).slice(2, 8);

  const hwTitle = `t_exp_${tag}_hw`;
  const lateTitle = `t_exp_${tag}_late: a/b`;
  const testTitle = `t_exp_${tag}_test`;
  for (const t of [hwTitle, lateTitle, testTitle]) trackAssignmentTitle(t);
  const hw = await adminSeedAssignment({ title: hwTitle });
  const late = await adminSeedAssignment({
    title: lateTitle,
    visible_from: new Date(nowMs - 48 * HOUR).toISOString(),
    opens_at: new Date(nowMs - 47 * HOUR).toISOString(),
    due_at: new Date(nowMs - 24 * HOUR).toISOString(),
  });
  const tst = await adminSeedAssignment({
    kind: "test",
    title: testTitle,
    visible_from: new Date(nowMs - 5 * HOUR).toISOString(),
    opens_at: new Date(nowMs - 4 * HOUR).toISOString(),
    due_at: new Date(nowMs - 3 * HOUR).toISOString(),
  });
  for (const a of [hw, late, tst]) {
    trackFolder("submissions", a);
    await adminAssign(a, student.id);
  }

  // hw: a replaced version (in replaced_files, no submission row) and the current one.
  const oldPath = await putObject(hw, student.id, "ipynb", "OLD-VERSION");
  expect((await admin.from("replaced_files").insert({ bucket: "submissions", object_path: oldPath })).error).toBeNull();
  const curPath = await putObject(hw, student.id, "ipynb", "CURRENT-VERSION");
  const sub = (a: string, path: string, name: string, at: number, extra: object = {}) =>
    admin.from("submissions").insert({
      assignment_id: a,
      student_id: student.id,
      original_name: name,
      object_path: path,
      size_bytes: 5,
      submitted_at: new Date(at).toISOString(),
      revision: 1,
      ...extra,
    });
  expect((await sub(hw, curPath, "work.ipynb", nowMs - HOUR)).error).toBeNull();
  // late + marked
  const latePath = await putObject(late, student.id, "ipynb", "LATE-WORK");
  expect(
    (
      await sub(late, latePath, "work.ipynb", nowMs - 20 * HOUR, {
        mark: 7,
        feedback: "Well done, mostly",
        marked_at: new Date(nowMs - 10 * HOUR).toISOString(),
      })
    ).error,
  ).toBeNull();
  // test with a file sharing the original name
  const testPath = await putObject(tst, student.id, "ipynb", "TEST-WORK");
  expect((await sub(tst, testPath, "work.ipynb", nowMs - 4 * HOUR)).error).toBeNull();

  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");
  const row = page.getByRole("article", { name: new RegExp(student.username) });
  const { name, entries } = await downloadZip(page, row);

  expect(name).toMatch(new RegExp(`^codeclass-${student.username}-\\d{4}-\\d{2}-\\d{2}\\.zip$`));
  const text = (n: string) => strFromU8(entries[n]);
  const profile = text("profile.csv");
  expect(hasBom(entries["profile.csv"])).toBe(true);
  expect(profile.startsWith(PROFILE_HEADER + "\r\n")).toBe(true);
  expect(profile).toContain(`${student.username},t_Export Kid,`);
  const items = text("items.csv");
  expect(hasBom(entries["items.csv"])).toBe(true);
  expect(items.startsWith(ITEMS_HEADER + "\r\n")).toBe(true);
  const lines = items.trimEnd().split("\r\n");
  expect(lines).toHaveLength(4); // header + 3 items
  expect(items).toContain("Class test");
  expect(items).toContain("Submitted · Late · Marked 7/10");
  expect(items).toContain('"Well done, mostly"');

  const fileNames = Object.keys(entries).filter((n) => n.startsWith("files/"));
  expect(fileNames).toHaveLength(3);
  const contents = fileNames.map((n) => text(n));
  expect([...contents].sort()).toEqual(["CURRENT-VERSION", "LATE-WORK", "TEST-WORK"]);
  expect(contents.join("")).not.toContain("OLD-VERSION");
  // Same original name in three folders; the late title's "/" and ":" never make a path segment.
  for (const n of fileNames) expect(n).toMatch(/^files\/\d\d [^/]+\/work\.ipynb$/);
});

test("export of a student with no files still has both CSVs", async ({ page }) => {
  test.setTimeout(90_000);
  const teacher = await makeTestUser("teacher");
  const student = await makeTestUser("student");
  const nowMs = new Date().getTime();
  const tag = Math.random().toString(16).slice(2, 8);
  const exTitle = `t_exp_${tag}_excused`;
  const runTitle = `t_exp_${tag}_running`;
  trackAssignmentTitle(exTitle);
  trackAssignmentTitle(runTitle);
  const ex = await adminSeedAssignment({ title: exTitle });
  const run = await adminSeedAssignment({
    kind: "test",
    title: runTitle,
    visible_from: new Date(nowMs - 2 * HOUR).toISOString(),
    opens_at: new Date(nowMs - HOUR).toISOString(),
    due_at: new Date(nowMs + 2 * HOUR).toISOString(),
  });
  for (const a of [ex, run]) {
    trackFolder("submissions", a);
    await adminAssign(a, student.id);
  }
  expect(
    (await admin.from("assignment_students").update({ excused: true }).eq("assignment_id", ex).eq("student_id", student.id))
      .error,
  ).toBeNull();

  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");
  const { entries } = await downloadZip(page, page.getByRole("article", { name: new RegExp(student.username) }));
  expect(Object.keys(entries).sort()).toEqual(["items.csv", "profile.csv"]);
  const lines = strFromU8(entries["items.csv"]).trimEnd().split("\r\n");
  expect(hasBom(entries["items.csv"])).toBe(true);
  expect(lines[0]).toBe(ITEMS_HEADER);
  expect(lines).toHaveLength(3);
  expect(lines.join("\n")).toContain("Excused");
  expect(strFromU8(entries["profile.csv"])).toContain(PROFILE_HEADER);
});

test("a deactivated student's Delete panel offers the same export", async ({ page }) => {
  test.setTimeout(90_000);
  const teacher = await makeTestUser("teacher");
  const student = await makeTestUser("student", { isActive: false });
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");
  const row = page.getByRole("article", { name: new RegExp(student.username) });
  await row.getByRole("button", { name: "Delete…" }).click();
  // Hold the export's items request so the export stays running: Delete permanently is disabled meanwhile.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/rest/v1/student_items*", async (route) => {
    await held;
    await route.continue();
  });
  const del = row.getByRole("button", { name: "Delete permanently" });
  await expect(del).toBeEnabled();
  const dl = page.waitForEvent("download");
  await row.getByRole("button", { name: "Export their data first" }).click();
  await expect(row.getByRole("button", { name: "Preparing export…" })).toBeVisible();
  await expect(del).toBeDisabled();
  release();
  const download = await dl;
  expect(download.suggestedFilename()).toMatch(new RegExp(`^codeclass-${student.username}-`));
  await expect(del).toBeEnabled();
});
