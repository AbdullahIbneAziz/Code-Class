import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  adminSeedSubmission,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  type TestUser,
} from "../api/helpers";
import { formatUkWithZone, toUkInputParts } from "../../src/lib/time/uk";
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const HOUR = 3_600_000;
const MINUTE = 60_000;
let teacher: TestUser;

test.beforeAll(async () => {
  teacher = await makeTestUser("teacher");
});
cleanupAfterAll();

/** Whole minutes, so the form's HH:MM inputs round-trip the seeded instants exactly. */
const minute = (ms: number) => Math.floor(ms / MINUTE) * MINUTE;

/** A seeded test (cleanup registered before the insert). Times are relative to now. */
async function seedTest(o: { opens: number; due: number; maxMarks?: number; visibleFrom?: number; instructions?: string }) {
  const title = `t_test_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title);
  const opens = minute(o.opens);
  const due = minute(o.due);
  const id = await adminSeedAssignment({
    kind: "test",
    title,
    max_marks: o.maxMarks ?? 10,
    visible_from: new Date(minute(o.visibleFrom ?? Math.min(opens, Date.now()) - HOUR)).toISOString(),
    opens_at: new Date(opens).toISOString(),
    due_at: new Date(due).toISOString(),
    ...(o.instructions ? { instructions: o.instructions } : {}),
  });
  trackFolder("questions", id);
  trackFolder("submissions", id);
  return { id, title, opens, due };
}

async function seedStudent(testId: string) {
  const name = `t_name_${randomBytes(3).toString("hex")}`;
  const student = await makeTestUser("student", { displayName: name });
  await adminAssign(testId, student.id);
  return { student, name };
}

async function openTest(page: Page, id: string) {
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto(`/teacher/tests/${id}`);
  await expect(page.getByRole("heading", { name: "Edit class test", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled({ timeout: 20_000 }); // hydrated
}

async function setField(page: Page, label: "Show from" | "Start" | "End", ms: number) {
  const p = toUkInputParts(new Date(ms));
  await page.getByLabel(`${label} date`, { exact: true }).fill(p.date);
  await page.getByLabel(`${label} time`, { exact: true }).fill(p.time);
}

const dbRow = async (id: string) => {
  const { data, error } = await adminClient().from("assignments").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
};

test("before the start every time is editable; moving start and end later saves", async ({ page }) => {
  test.setTimeout(90_000);
  const now = Date.now();
  const instructions = "t_teacher_sees_these_before_the_start";
  const t = await seedTest({ opens: now + 3 * HOUR, due: now + 4 * HOUR, visibleFrom: now + HOUR, instructions });
  const shows = minute(now + HOUR);
  await openTest(page, t.id);
  await expect(page.getByLabel("Instructions")).toHaveValue(instructions); // read through assignment_instructions()
  for (const label of ["Show from", "Start", "End"]) {
    await expect(page.getByLabel(`${label} date`, { exact: true })).toBeEnabled();
    await expect(page.getByLabel(`${label} time`, { exact: true })).toBeEnabled();
  }
  await expect(page.getByText(/^Locked:/)).toHaveCount(0);
  await setField(page, "Show from", shows + HOUR);
  await setField(page, "Start", t.opens + HOUR);
  await setField(page, "End", t.due + HOUR);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect
    .poll(async () => new Date((await dbRow(t.id)).opens_at).getTime(), { timeout: 20_000 })
    .toBe(t.opens + HOUR);
  const row = await dbRow(t.id);
  expect(new Date(row.due_at).getTime()).toBe(t.due + HOUR);
  expect(new Date(row.visible_from).getTime()).toBe(shows + HOUR);
  expect(row.instructions).toBe(instructions); // saving the form keeps them
});

test("running test: only End is editable; extending works and shortening is refused", async ({ page }) => {
  test.setTimeout(90_000);
  const now = Date.now();
  const t = await seedTest({ opens: now - HOUR, due: now + 2 * HOUR });
  await openTest(page, t.id);
  for (const label of ["Show from", "Start"]) {
    await expect(page.getByLabel(`${label} date`, { exact: true })).toBeDisabled();
    await expect(page.getByLabel(`${label} time`, { exact: true })).toBeDisabled();
  }
  await expect(page.getByText("Locked: the test has started.")).toHaveCount(2);
  await expect(page.getByLabel("End date", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("End time", { exact: true })).toBeEnabled();
  await expect(page.getByText("You can only extend the end time while the test is running.")).toBeVisible();

  // Shortening is refused, and the typed title stays.
  const typed = `${t.title}_typed`;
  await page.getByLabel("Title", { exact: true }).fill(typed);
  await setField(page, "End", t.due - HOUR);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Only the end time can be extended while the test is running." }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(typed);
  const refused = await dbRow(t.id);
  expect(new Date(refused.due_at).getTime()).toBe(t.due);
  expect(refused.title).toBe(t.title);

  // Extending by an hour saves.
  await setField(page, "End", t.due + HOUR);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect
    .poll(async () => new Date((await dbRow(t.id)).due_at).getTime(), { timeout: 20_000 })
    .toBe(t.due + HOUR);
  expect(new Date((await dbRow(t.id)).opens_at).getTime()).toBe(t.opens);

  await page.goto(`/teacher/tests/${t.id}`);
  const line = page.locator("p", { hasText: "Starts" }).first();
  await expect(line).toContainText(`Starts ${formatUkWithZone(new Date(t.opens))}`);
  await expect(line).toContainText(`Ends ${formatUkWithZone(new Date(t.due + HOUR))}`);
  await expect(line).toContainText("Running");
});

test('finished test: all three time fields are disabled with "Locked: the test has finished."', async ({ page }) => {
  const now = Date.now();
  const t = await seedTest({ opens: now - 3 * HOUR, due: now - HOUR });
  await openTest(page, t.id);
  for (const label of ["Show from", "Start", "End"]) {
    await expect(page.getByLabel(`${label} date`, { exact: true })).toBeDisabled();
    await expect(page.getByLabel(`${label} time`, { exact: true })).toBeDisabled();
  }
  await expect(page.getByText("Locked: the test has finished.")).toHaveCount(3);
  await expect(page.locator("p", { hasText: "Starts" }).first()).toContainText("Finished");
});

test('a running test\'s submission shows "Mark after the test ends." and no Save; after the end it can be marked 4/5', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const now = Date.now();
  const running = await seedTest({ opens: now - HOUR, due: now + HOUR, maxMarks: 5 });
  const ended = await seedTest({ opens: now - 3 * HOUR, due: now - HOUR, maxMarks: 5 });
  const a = await seedStudent(running.id);
  const b = await seedStudent(ended.id);
  await adminSeedSubmission(running.id, a.student.id);
  const sub = await adminSeedSubmission(ended.id, b.student.id);

  await openTest(page, running.id);
  const rowA = page.getByRole("listitem", { name: a.name });
  await expect(rowA).toContainText("Mark after the test ends.");
  await expect(rowA.getByRole("button", { name: "Save" })).toHaveCount(0);
  await expect(rowA.getByLabel(`Mark for ${a.name} out of 5`)).toHaveCount(0);

  await page.goto(`/teacher/tests/${ended.id}`);
  const rowB = page.getByRole("listitem", { name: b.name });
  await expect(rowB).not.toContainText("Mark after the test ends.");
  await expect(rowB.getByRole("button", { name: "Save" })).toBeEnabled({ timeout: 20_000 });
  await rowB.getByLabel(`Mark for ${b.name} out of 5`).fill("4");
  await rowB.getByRole("button", { name: "Save" }).click();
  await expect
    .poll(
      async () => {
        const { data } = await adminClient().from("submissions").select("mark").eq("id", sub.id).single();
        return Number(data!.mark);
      },
      { timeout: 20_000 },
    )
    .toBe(4);
  await expect(rowB).toContainText("Marked", { timeout: 20_000 });
});

test("deleting a test with no submissions goes to /teacher/tests; with a submission it is refused with the test copy", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const now = Date.now();
  const empty = await seedTest({ opens: now + 2 * HOUR, due: now + 3 * HOUR });
  const used = await seedTest({ opens: now - HOUR, due: now + HOUR });
  const s = await seedStudent(used.id);
  await adminSeedSubmission(used.id, s.student.id);

  await openTest(page, used.id);
  await page.getByRole("button", { name: "Delete test" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "This test can't be deleted because someone has submitted." }),
  ).toBeVisible({ timeout: 20_000 });
  expect((await dbRow(used.id)).id).toBe(used.id);

  await page.goto(`/teacher/tests/${empty.id}`);
  await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled({ timeout: 20_000 });
  await page.getByRole("button", { name: "Delete test" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expectPath(page, "/teacher/tests");
  const { data } = await adminClient().from("assignments").select("id").eq("id", empty.id);
  expect(data).toHaveLength(0);
});

test("/teacher/tests/{homework id} is a 404", async ({ page }) => {
  const title = `t_hw_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title);
  const hwId = await adminSeedAssignment({ title });
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto(`/teacher/tests/${hwId}`);
  // notFound() after streaming starts keeps status 200, so assert the 404 page itself.
  await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Edit class test" })).toHaveCount(0);
});
