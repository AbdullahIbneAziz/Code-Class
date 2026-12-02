import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  type TestUser,
} from "../api/helpers";
import { formatUkWithZone } from "../../src/lib/time/uk";
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const HOUR = 3_600_000;
let teacher: TestUser;
let studentA: TestUser;
let studentB: TestUser;

test.beforeAll(async () => {
  teacher = await makeTestUser("teacher");
  studentA = await makeTestUser("student");
  studentB = await makeTestUser("student");
});
cleanupAfterAll();

const title = () => {
  const t = `t_test_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(t); // registered before anything creates it
  return t;
};

/** UK offset in ms (BST +1h, GMT 0) at an instant, from Intl, independent of the app's own helpers. */
function ukOffsetMs(at: number): number {
  const part = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", timeZoneName: "short" })
    .formatToParts(new Date(at))
    .find((p) => p.type === "timeZoneName")!.value;
  return part === "BST" ? HOUR : 0;
}
/** Tomorrow (UK) at hh:00 UK: the date string and the UTC instant. */
function tomorrowAt(hour: number): { date: string; time: string; instant: number } {
  const d = new Date(Date.now() + 24 * HOUR);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
  const guess = Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
  return { date, time: `${String(hour).padStart(2, "0")}:00`, instant: guess - ukOffsetMs(guess) };
}

async function asTeacher(page: import("@playwright/test").Page) {
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
}

async function onlyTestStudents(page: import("@playwright/test").Page) {
  const boxes = page.locator('input[name="studentIds"]');
  const n = await boxes.count();
  for (let i = 0; i < n; i++) {
    const v = await boxes.nth(i).getAttribute("value");
    if (v !== studentA.id && v !== studentB.id) await boxes.nth(i).uncheck();
  }
}

async function seedTest(t: string, opens: number, due: number, visibleFrom?: number): Promise<string> {
  const id = await adminSeedAssignment({
    kind: "test",
    title: t,
    visible_from: new Date(visibleFrom ?? Math.min(opens, Date.now()) - HOUR).toISOString(),
    opens_at: new Date(opens).toISOString(),
    due_at: new Date(due).toISOString(),
  });
  trackFolder("questions", id);
  return id;
}

test("teacher creates a class test with a question file", async ({ page }) => {
  test.setTimeout(90_000);
  const t = title();
  const start = tomorrowAt(16);
  const end = tomorrowAt(17);
  await asTeacher(page);
  await page.goto("/teacher/tests/new");
  await expect(page.getByRole("heading", { name: "New class test", level: 1 })).toBeVisible();
  await page.getByLabel("Title", { exact: true }).fill(t);
  await page.getByLabel("Start date").fill(start.date);
  await page.getByLabel("Start time").fill(start.time);
  await page.getByLabel("End date").fill(end.date);
  await page.getByLabel("End time").fill(end.time);
  await expect(page.getByLabel(studentA.username)).toBeChecked();
  await expect(page.getByLabel(studentB.username)).toBeChecked();
  await onlyTestStudents(page);
  await page.getByLabel("Question files").setInputFiles([
    { name: "t_q.ipynb", mimeType: "application/json", buffer: Buffer.from('{"cells":[],"metadata":{},"nbformat":4,"nbformat_minor":5}') },
  ]);
  await page.getByRole("button", { name: "Create class test" }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 45_000 }).toMatch(/^\/teacher\/tests\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split("/").pop()!;
  trackFolder("questions", id);
  const a = adminClient();
  const { data: row } = await a.from("assignments").select("kind, opens_at, due_at, visible_from").eq("id", id).single();
  expect(row!.kind).toBe("test");
  expect(new Date(row!.opens_at).getTime()).toBe(start.instant);
  expect(new Date(row!.due_at).getTime()).toBe(end.instant);
  // The DB clock may run a little ahead of this machine: allow 10 s of skew.
  expect(new Date(row!.visible_from).getTime()).toBeLessThanOrEqual(Date.now() + 10_000);
  expect(new Date(row!.visible_from).getTime()).toBeLessThan(start.instant);
  const { data: rows } = await a.from("assignment_students").select("student_id").eq("assignment_id", id);
  expect(rows).toHaveLength(2);
  const { data: files } = await a.from("assignment_files").select("purpose").eq("assignment_id", id);
  expect(files).toEqual([{ purpose: "question" }]);
});

test("end before start is refused with the test copy and the typed title stays", async ({ page }) => {
  const t = title();
  const start = tomorrowAt(17);
  const end = tomorrowAt(16);
  await asTeacher(page);
  await page.goto("/teacher/tests/new");
  await page.getByLabel("Title", { exact: true }).fill(t);
  await page.getByLabel("Start date").fill(start.date);
  await page.getByLabel("Start time").fill(start.time);
  await page.getByLabel("End date").fill(end.date);
  await page.getByLabel("End time").fill(end.time);
  await onlyTestStudents(page);
  await page.getByRole("button", { name: "Create class test" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The end time must be after the start time." })).toBeVisible();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(t);
  const { data } = await adminClient().from("assignments").select("id").eq("title", t);
  expect(data).toHaveLength(0);
});

test("an empty class-test list shows the friendly line with its create button", async ({ page }) => {
  const { count } = await adminClient().from("assignments").select("id", { count: "exact", head: true }).eq("kind", "test");
  test.skip((count ?? 0) > 0, "other class tests exist in the test database");
  await asTeacher(page);
  await page.goto("/teacher/tests");
  await expect(page.getByText("No class tests yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "New class test", exact: true })).toHaveCount(1);
});

test("the list shows Upcoming, Running and Finished tests with their times and submitted counts", async ({ page }) => {
  const now = Date.now();
  const up = title();
  const run = title();
  const fin = title();
  const upId = await seedTest(up, now + 2 * HOUR, now + 3 * HOUR);
  const runId = await seedTest(run, now - HOUR, now + HOUR);
  const finId = await seedTest(fin, now - 3 * HOUR, now - 2 * HOUR);
  for (const id of [upId, runId, finId]) await adminAssign(id, studentA.id);
  const { error } = await adminClient().from("submissions").insert({
    assignment_id: runId,
    student_id: studentA.id,
    original_name: "t_work.py",
    object_path: `${runId}/${studentA.id}/t_none.py`,
    size_bytes: 10,
    submitted_at: new Date(now - 10 * 60_000).toISOString(),
  });
  if (error) throw new Error(error.message);
  await asTeacher(page);
  await page.goto("/teacher/tests");
  await expect(page.getByRole("heading", { name: "Class tests", level: 1 })).toBeVisible();
  const card = (t: string) => page.getByRole("listitem").filter({ hasText: t });
  await expect(card(up)).toContainText("Upcoming");
  await expect(card(run)).toContainText("Running");
  await expect(card(fin)).toContainText("Finished");
  const windows: [string, number, number][] = [
    [up, now + 2 * HOUR, now + 3 * HOUR],
    [run, now - HOUR, now + HOUR],
    [fin, now - 3 * HOUR, now - 2 * HOUR],
  ];
  for (const [t, opens, due] of windows) {
    // The exact seeded instants, formatted by the same helper <UkTime> uses (so a wrong column would show).
    await expect(card(t)).toContainText(`Starts ${formatUkWithZone(new Date(opens))}`);
    await expect(card(t)).toContainText(`Ends ${formatUkWithZone(new Date(due))}`);
    await expect(card(t).getByRole("link", { name: t })).toHaveAttribute("href", /^\/teacher\/tests\/[0-9a-f-]{36}$/);
  }
  await expect(card(run).getByText(/^TEST · [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/)).toBeVisible();
  await expect(card(run)).toContainText("1/1 submitted");
  await expect(card(up)).toContainText("0/1 submitted");
});

test("a scheduled test shows the Scheduled badge", async ({ page }) => {
  const now = Date.now();
  const t = title();
  const shows = now + 2 * HOUR;
  await seedTest(t, now + 5 * HOUR, now + 6 * HOUR, shows);
  await asTeacher(page);
  await page.goto("/teacher/tests");
  const row = page.getByRole("listitem").filter({ hasText: t });
  await expect(row).toContainText("Scheduled");
  await expect(row).toContainText(`Shows from ${formatUkWithZone(new Date(shows))}`);
  await expect(row).toContainText(`Starts ${formatUkWithZone(new Date(now + 5 * HOUR))}`);
});

test("nav has Tests, and the dashboard links to New class test", async ({ page }) => {
  await asTeacher(page);
  await page.getByRole("link", { name: "Tests", exact: true }).click();
  await expectPath(page, "/teacher/tests");
  await page.goto("/teacher");
  await page.getByRole("link", { name: "New class test", exact: true }).click();
  await expectPath(page, "/teacher/tests/new");
});

test("a student visiting /teacher/tests is sent to /", async ({ page }) => {
  await loginVia(page, studentA.username, studentA.password);
  await expectPath(page, "/");
  await page.goto("/teacher/tests");
  await expectPath(page, "/");
});
