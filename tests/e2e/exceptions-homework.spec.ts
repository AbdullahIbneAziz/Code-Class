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
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const HOUR = 3_600_000;
let teacher: TestUser;

test.beforeAll(async () => {
  teacher = await makeTestUser("teacher");
});
cleanupAfterAll();

const hex = () => randomBytes(3).toString("hex");

/** Wall-clock date and time in the UK for an instant, built with Intl (not the app's formatters). */
function ukParts(d: Date): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** A whole-minute instant `ms` from now. */
const minuteInstant = (ms: number) => new Date(Math.floor((Date.now() + ms) / 60_000) * 60_000);

/** Last Sunday of October (the clock-change night) whose repeated 01:30 is still in the future. */
function ambiguousDate(): string {
  for (let y = new Date().getUTCFullYear(); ; y++) {
    const d = new Date(Date.UTC(y, 9, 31));
    d.setUTCDate(31 - d.getUTCDay());
    if (Date.UTC(y, 9, d.getUTCDate(), 1, 30) > Date.now()) return d.toISOString().slice(0, 10);
  }
}

async function seed(
  partial: Parameters<typeof adminSeedAssignment>[0],
  students: { name: string; user: TestUser }[],
) {
  const title = `t_hw_${hex()}`;
  trackAssignmentTitle(title);
  const id = await adminSeedAssignment({ ...partial, title });
  trackFolder("submissions", id);
  for (const s of students) await adminAssign(id, s.user.id);
  return { id, title };
}

async function student(): Promise<{ name: string; user: TestUser }> {
  const name = `t_name_${hex()}`;
  return { name, user: await makeTestUser("student", { displayName: name }) };
}

async function openHomework(page: Page, id: string) {
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto(`/teacher/homework/${id}`);
  await expect(page.getByRole("heading", { name: "Student status" })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });

/** Opens the row's Exception… details and waits until the form can submit. */
async function openForm(page: Page, name: string) {
  const li = row(page, name);
  await li.locator("summary").click();
  await expect(li.getByRole("button", { name: "Save exception" })).toBeEnabled({ timeout: 20_000 });
  return li;
}

async function typeDeadline(li: ReturnType<typeof row>, parts: { date: string; time: string }) {
  await li.getByLabel("Personal deadline date").fill(parts.date);
  await li.getByLabel("Personal deadline time").fill(parts.time);
}

const dbRow = async (assignmentId: string, studentId: string) => {
  const { data, error } = await adminClient()
    .from("assignment_students")
    .select("due_at_override, opens_at_override, excused")
    .eq("assignment_id", assignmentId)
    .eq("student_id", studentId)
    .single();
  if (error) throw new Error(error.message);
  return data;
};

/** The student's own progress row, read as admin (zeros when the view has no row). */
async function progress(studentId: string) {
  const { data, error } = await adminClient()
    .from("student_progress")
    .select("pending, missed, hw_avg_pct")
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return { pending: data?.pending ?? 0, missed: data?.missed ?? 0, hwAvg: data?.hw_avg_pct === null || !data ? null : Number(data.hw_avg_pct) };
}

/** A second, marked homework (8/10 = 80%) so the student's average is a real number. */
async function seedMarkedHomework(user: TestUser) {
  const other = await seed({}, [{ name: "", user }]);
  await adminSeedSubmission(other.id, user.id, { mark: 8, markedAt: new Date().toISOString() });
}

test("extending a late student's deadline makes their submission on time", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const b = await student();
  const due = new Date(Date.now() - HOUR).toISOString();
  const hw = await seed({ due_at: due }, [a, b]);
  await adminSeedSubmission(hw.id, a.user.id, { submittedAt: new Date(Date.now() - 30 * 60_000).toISOString() });
  await openHomework(page, hw.id);
  await expect(row(page, a.name)).toContainText(`${a.name}: Submitted · Late`);
  const personal = minuteInstant(24 * HOUR);
  const li = await openForm(page, a.name);
  await typeDeadline(li, ukParts(personal));
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("Exception saved.")).toBeVisible({ timeout: 20_000 });
  await expect(li).toContainText("Exception: deadline", { timeout: 20_000 });
  await expect(li).toContainText(`${a.name}: Submitted · On time`, { timeout: 20_000 });
  expect(new Date((await dbRow(hw.id, a.user.id)).due_at_override!).toISOString()).toBe(personal.toISOString());
  await expect(row(page, b.name)).toContainText(`${b.name}: Missed`);
  await expect(row(page, b.name)).not.toContainText("Exception: deadline");
  expect((await dbRow(hw.id, b.user.id)).due_at_override).toBeNull();
});

test("excusing removes the homework from the student's pending list and averages", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const a = await student();
  const hw = await seed({}, [a]);
  await seedMarkedHomework(a.user);
  expect(await progress(a.user.id)).toEqual({ pending: 1, missed: 0, hwAvg: 80 });
  const studentCtx = await browser.newContext();
  const sp = await studentCtx.newPage();
  await loginVia(sp, a.user.username, a.user.password);
  await expectPath(sp, "/");
  await expect(sp.getByText(hw.title).first()).toBeVisible();

  await openHomework(page, hw.id);
  const li = await openForm(page, a.name);
  await li.getByLabel("Excused (doesn't count)").check();
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("Exception saved.")).toBeVisible({ timeout: 20_000 });
  await expect(li).toContainText(`${a.name}: Excused`, { timeout: 20_000 });
  expect((await dbRow(hw.id, a.user.id)).excused).toBe(true);
  // Excused: no longer pending, and the average is still only the marked item.
  expect(await progress(a.user.id)).toEqual({ pending: 0, missed: 0, hwAvg: 80 });

  await sp.goto("/");
  await expect(sp.getByText(hw.title)).toHaveCount(0);
  await sp.goto(`/homework/${hw.id}`);
  await expect(sp.getByText("You've been excused from this homework. It doesn't count.")).toBeVisible();
  await studentCtx.close();
});

test("clearing an exception after the class deadline shows the student as Missed again", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const hw = await seed({ due_at: new Date(Date.now() - HOUR).toISOString() }, [a]);
  await seedMarkedHomework(a.user);
  await openHomework(page, hw.id);
  await expect(row(page, a.name)).toContainText(`${a.name}: Missed`);
  // Missed counts as 0%: (80 + 0) / 2.
  expect(await progress(a.user.id)).toEqual({ pending: 0, missed: 1, hwAvg: 40 });
  const personal = minuteInstant(24 * HOUR);
  const li = await openForm(page, a.name);
  await typeDeadline(li, ukParts(personal));
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li).toContainText(`${a.name}: Pending`, { timeout: 20_000 });
  expect(new Date((await dbRow(hw.id, a.user.id)).due_at_override!).toISOString()).toBe(personal.toISOString());
  expect(await progress(a.user.id)).toEqual({ pending: 1, missed: 0, hwAvg: 80 });
  await li.getByRole("button", { name: "Clear exception" }).click();
  await expect(li.getByText("Exception cleared.")).toBeVisible({ timeout: 20_000 });
  await expect(li).toContainText(`${a.name}: Missed`, { timeout: 20_000 });
  await expect(li).not.toContainText("Exception: deadline");
  const d = await dbRow(hw.id, a.user.id);
  expect(d.due_at_override).toBeNull();
  expect(d.excused).toBe(false);
  expect(await progress(a.user.id)).toEqual({ pending: 0, missed: 1, hwAvg: 40 });
});

test("a refused exception keeps the typed values", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const hw = await seed(
    {
      visible_from: new Date(Date.now() + 2 * HOUR).toISOString(),
      opens_at: new Date(Date.now() + 3 * HOUR).toISOString(),
      due_at: new Date(Date.now() + 24 * HOUR).toISOString(),
    },
    [a],
  );
  await openHomework(page, hw.id);
  const typed = ukParts(minuteInstant(HOUR));
  const li = await openForm(page, a.name);
  await typeDeadline(li, typed);
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByRole("alert")).toHaveText("The deadline must be after the 'show from' time.", { timeout: 20_000 });
  await expect(li.getByLabel("Personal deadline date")).toHaveValue(typed.date);
  await expect(li.getByLabel("Personal deadline time")).toHaveValue(typed.time);
  expect((await dbRow(hw.id, a.user.id)).due_at_override).toBeNull();
});

test("a personal deadline in the repeated hour asks for BST or GMT and saves the chosen time", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const hw = await seed({}, [a]);
  const day = ambiguousDate();
  await openHomework(page, hw.id);
  const li = await openForm(page, a.name);
  await typeDeadline(li, { date: day, time: "01:30" });
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("BST (first time) or GMT (second time)?", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(li.getByLabel("Personal deadline date")).toHaveValue(day);
  expect((await dbRow(hw.id, a.user.id)).due_at_override).toBeNull();
  await li.getByLabel("GMT (second time)").check();
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("Exception saved.")).toBeVisible({ timeout: 20_000 });
  expect(new Date((await dbRow(hw.id, a.user.id)).due_at_override!).toISOString()).toBe(`${day}T01:30:00.000Z`);
});

test("excusing a homework that already counts as missed moves the student's average", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const hw = await seed({ due_at: new Date(Date.now() - HOUR).toISOString() }, [a]);
  await seedMarkedHomework(a.user);
  // Missed counts as 0%: (80 + 0) / 2.
  expect(await progress(a.user.id)).toEqual({ pending: 0, missed: 1, hwAvg: 40 });
  await openHomework(page, hw.id);
  const li = await openForm(page, a.name);
  await li.getByLabel("Excused (doesn't count)").check();
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li).toContainText(`${a.name}: Excused`, { timeout: 20_000 });
  // The excused item leaves the average and the missed count.
  expect(await progress(a.user.id)).toEqual({ pending: 0, missed: 0, hwAvg: 80 });
});
