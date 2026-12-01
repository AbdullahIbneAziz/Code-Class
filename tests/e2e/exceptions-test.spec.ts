import { test, expect, type Browser, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  adminSeedQuestion,
  adminSeedSubmission,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  type TestUser,
} from "../api/helpers";
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const HOUR = 3_600_000;
const LABEL = "Choose your notebook (.ipynb or .py)";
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

async function student(): Promise<{ name: string; user: TestUser }> {
  const name = `t_name_${hex()}`;
  return { name, user: await makeTestUser("student", { displayName: name }) };
}

async function seed(o: { visible: number; opens: number; due: number }, students: { user: TestUser }[]) {
  const title = `t_test_${hex()}`;
  trackAssignmentTitle(title); // before anything is created
  const id = await adminSeedAssignment({
    kind: "test",
    title,
    max_marks: 10,
    visible_from: new Date(Date.now() + o.visible * HOUR).toISOString(),
    opens_at: new Date(Date.now() + o.opens * HOUR).toISOString(),
    due_at: new Date(Date.now() + o.due * HOUR).toISOString(),
  });
  trackFolder("questions", id);
  trackFolder("submissions", id);
  trackFolder("solutions", id);
  for (const s of students) await adminAssign(id, s.user.id);
  await adminSeedQuestion(id, "t_paper.pdf");
  return { id, title };
}

async function openTest(page: Page, id: string) {
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto(`/teacher/tests/${id}`);
  await expect(page.getByRole("heading", { name: "Student status" })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });

async function openForm(page: Page, name: string) {
  const li = row(page, name);
  await li.locator("summary").click();
  await expect(li.getByRole("button", { name: "Save exception" })).toBeEnabled({ timeout: 20_000 });
  return li;
}

type Parts = { date: string; time: string };
async function typeWindow(li: ReturnType<typeof row>, start: Parts | null, end: Parts | null) {
  if (start) {
    await li.getByLabel("Personal start date", { exact: true }).fill(start.date);
    await li.getByLabel("Personal start time", { exact: true }).fill(start.time);
  }
  if (end) {
    await li.getByLabel("Personal end date", { exact: true }).fill(end.date);
    await li.getByLabel("Personal end time", { exact: true }).fill(end.time);
  }
}

async function studentSession(browser: Browser, u: TestUser) {
  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await loginVia(sp, u.username, u.password);
  await expectPath(sp, "/");
  return { ctx, sp };
}

const nb = (name: string, text = "{}") => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
const status = (page: Page, s: string) => page.locator("main p", { hasText: new RegExp(`^${s}$`) }).first();

test("pretend sick day: a missed test is moved to a new window for one student", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const a = await student();
  const b = await student();
  const sa = await studentSession(browser, a.user); // log in before any time-critical window
  const sb = await studentSession(browser, b.user);
  const t = await seed({ visible: -3, opens: -2, due: -1 }, [a, b]);
  // Warm the student route and prove the baseline: the class test is closed for A before the exception.
  await sa.sp.goto(`/tests/${t.id}`);
  await expect(sa.sp.getByText("This test has closed.")).toBeVisible({ timeout: 60_000 });
  await openTest(page, t.id);
  await expect(row(page, a.name)).toContainText(`${a.name}: Missed`);

  const start = minuteInstant(2 * 60_000); // 1-2 minutes ahead; the student route is already warm
  const end = minuteInstant(HOUR);
  const li = await openForm(page, a.name);
  await typeWindow(li, ukParts(start), ukParts(end));
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("Exception saved.")).toBeVisible({ timeout: 20_000 });
  await expect(li).toContainText("Exception: starts", { timeout: 20_000 });
  await expect(li).toContainText("· ends");
  const { data: d } = await adminClient()
    .from("assignment_students")
    .select("opens_at_override, due_at_override")
    .eq("assignment_id", t.id)
    .eq("student_id", a.user.id)
    .single();
  expect(new Date(d!.opens_at_override!).toISOString()).toBe(start.toISOString());
  expect(new Date(d!.due_at_override!).toISOString()).toBe(end.toISOString());

  await sa.sp.goto(`/tests/${t.id}`);
  await expect(status(sa.sp, "Upcoming")).toBeVisible();
  await expect(sa.sp.getByLabel(LABEL)).toHaveCount(0);
  // After the personal start the page shows the running test on a reload.
  await expect
    .poll(
      async () => {
        await sa.sp.reload();
        return await sa.sp.getByLabel(LABEL).count();
      },
      { timeout: 170_000, intervals: [5_000] },
    )
    .toBe(1);
  await expect(sa.sp.getByRole("region", { name: "Questions" }).getByRole("button", { name: "Download" })).toBeVisible();
  await expect(sa.sp.getByText(/Ends in|left|remaining/i).first()).toBeVisible();
  const upload = sa.sp.getByRole("button", { name: "Upload" });
  await sa.sp.getByLabel(LABEL).setInputFiles(nb("t_answer.ipynb", '{"a":1}'));
  await expect(upload).toBeEnabled({ timeout: 20_000 });
  await upload.click();
  await expect(status(sa.sp, "Submitted · On time")).toBeVisible({ timeout: 30_000 });

  await sb.sp.goto(`/tests/${t.id}`);
  await expect(sb.sp.getByText("This test has closed.")).toBeVisible();
  await expect(sb.sp.getByLabel(LABEL)).toHaveCount(0);
  await sa.ctx.close();
  await sb.ctx.close();
});

test("a student whose personal window starts earlier sees the test running while the class is upcoming", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const a = await student();
  const b = await student();
  const sa = await studentSession(browser, a.user);
  const sb = await studentSession(browser, b.user);
  const t = await seed({ visible: -3, opens: 2, due: 3 }, [a, b]);
  await openTest(page, t.id);
  const li = await openForm(page, a.name);
  await typeWindow(li, ukParts(minuteInstant(-5 * 60_000)), ukParts(minuteInstant(HOUR)));
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("Exception saved.")).toBeVisible({ timeout: 20_000 });

  await sa.sp.goto(`/tests/${t.id}`);
  await expect(sa.sp.getByRole("heading", { name: "Your work" })).toBeVisible();
  await expect(sa.sp.getByRole("region", { name: "Questions" }).getByRole("button", { name: "Download" })).toBeVisible();
  await expect(sa.sp.getByLabel(LABEL)).toBeVisible();

  await sb.sp.goto(`/tests/${t.id}`);
  await expect(status(sb.sp, "Upcoming")).toBeVisible();
  await expect(sb.sp.getByText("t_paper.pdf")).toHaveCount(0);
  await expect(sb.sp.getByLabel(LABEL)).toHaveCount(0);
  await sa.ctx.close();
  await sb.ctx.close();
});

test("the teacher can't mark a student whose personal end hasn't passed", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const b = await student();
  const t = await seed({ visible: -5, opens: -3, due: -1 }, [a, b]);
  await adminSeedSubmission(t.id, a.user.id, { submittedAt: new Date(Date.now() - 2 * HOUR).toISOString() });
  await adminSeedSubmission(t.id, b.user.id, { submittedAt: new Date(Date.now() - 2 * HOUR).toISOString() });
  const end = minuteInstant(HOUR);
  await openTest(page, t.id);
  const li = await openForm(page, a.name);
  await typeWindow(li, null, ukParts(end));
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByText("Exception saved.")).toBeVisible({ timeout: 20_000 });
  await expect(row(page, a.name)).toContainText("Mark after the test ends.", { timeout: 20_000 });
  await expect(row(page, a.name).getByLabel(`Mark for ${a.name} out of 10`)).toHaveCount(0);
  await expect(row(page, b.name).getByLabel(`Mark for ${b.name} out of 10`)).toBeVisible();
});

test("a personal start before the show-from time is refused", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await student();
  const t = await seed({ visible: 2, opens: 3, due: 4 }, [a]);
  await openTest(page, t.id);
  const typedStart = ukParts(minuteInstant(HOUR));
  const typedEnd = ukParts(minuteInstant(2 * HOUR));
  const li = await openForm(page, a.name);
  await typeWindow(li, typedStart, typedEnd);
  await li.getByRole("button", { name: "Save exception" }).click();
  await expect(li.getByRole("alert")).toHaveText("The 'show from' time can't be after the start time.", { timeout: 20_000 });
  await expect(li.getByLabel("Personal start date", { exact: true })).toHaveValue(typedStart.date);
  await expect(li.getByLabel("Personal start time", { exact: true })).toHaveValue(typedStart.time);
  await expect(li.getByLabel("Personal end time", { exact: true })).toHaveValue(typedEnd.time);
  const { data } = await adminClient()
    .from("assignment_students")
    .select("opens_at_override")
    .eq("assignment_id", t.id)
    .eq("student_id", a.user.id)
    .single();
  expect(data!.opens_at_override).toBeNull();
});
