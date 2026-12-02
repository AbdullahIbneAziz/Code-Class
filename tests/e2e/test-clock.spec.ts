import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import {
  adminAssign,
  adminSeedAssignment,
  adminSeedQuestion,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  type TestUser,
} from "../api/helpers";
import { formatUkClock } from "../../src/lib/time/uk";
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const MIN = 60_000;
const SEC = 1000;
const LABEL = "Choose your notebook (.ipynb or .py)";
let student: TestUser;

test.beforeAll(async () => {
  student = await makeTestUser("student", { displayName: "t_student_testclock" });
});
cleanupAfterAll();

/** Offsets are in ms from now; the window is computed at seed time. */
async function seed(o: { opens: number; due: number }) {
  const title = `t_clock_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title); // before anything is created
  const now = Date.now();
  const due = new Date(now + o.due);
  const id = await adminSeedAssignment({
    kind: "test",
    title,
    max_marks: 5,
    visible_from: new Date(now - 2 * 60 * MIN).toISOString(),
    opens_at: new Date(now + o.opens).toISOString(),
    due_at: due.toISOString(),
  });
  trackFolder("questions", id);
  trackFolder("submissions", id);
  trackFolder("solutions", id);
  await adminAssign(id, student.id);
  await adminSeedQuestion(id, "t_paper.pdf");
  return { id, title, due };
}

async function login(page: Page) {
  await loginVia(page, student.username, student.password);
  await expectPath(page, "/");
}

async function open(page: Page, id: string) {
  await login(page);
  await page.goto(`/tests/${id}`);
}

const clock = (page: Page) => page.getByTestId("test-clock");
const alert = (page: Page) => page.locator("main [role=alert]");

test("running with 20 minutes left shows Time left 19: or 20: and no warning", async ({ page }) => {
  test.setTimeout(90_000);
  const t = await seed({ opens: -60 * MIN, due: 20 * MIN + 30 * SEC });
  await open(page, t.id);
  await expect(clock(page)).toHaveText(/^Time left: (19|20):\d\d$/);
  await expect(alert(page)).toHaveCount(0);
});

test("with 9 minutes left the 10-minute warning shows the UK end clock", async ({ page }) => {
  test.setTimeout(90_000);
  const t = await seed({ opens: -60 * MIN, due: 9 * MIN });
  await open(page, t.id);
  await expect(clock(page)).toHaveText(/^Time left: (8|9):\d\d$/);
  await expect(alert(page)).toHaveText(
    `Less than 10 minutes left. Upload now. Uploads that finish after ${formatUkClock(t.due)} will not be accepted.`,
  );
  // Review Focus 4: the warning is visible and styled as a warning (sun-soft fill, coral outline).
  await expect(alert(page)).toBeVisible();
  const styled = await alert(page).evaluate((el) => {
    const probe = (prop: "backgroundColor" | "borderTopColor", v: string) => {
      const d = document.createElement("div");
      d.style[prop] = `var(${v})`;
      document.body.appendChild(d);
      const c = getComputedStyle(d)[prop];
      d.remove();
      return c;
    };
    const cs = getComputedStyle(el);
    return {
      border: [cs.borderTopColor, probe("borderTopColor", "--cc-late")],
      bg: [cs.backgroundColor, probe("backgroundColor", "--cc-sun-soft")],
      width: cs.borderTopWidth,
    };
  });
  expect(styled.border[0]).toBe(styled.border[1]);
  expect(styled.bg[0]).toBe(styled.bg[1]);
  expect(styled.width).toBe("2px");
});

test("with 4 minutes left the 5-minute warning shows; with 50 seconds left the 1-minute warning shows", async ({ page }) => {
  test.setTimeout(120_000);
  const a = await seed({ opens: -60 * MIN, due: 4 * MIN });
  await open(page, a.id);
  await expect(clock(page)).toHaveText(/^Time left: (3|4):\d\d$/);
  await expect(alert(page)).toHaveText(
    `Less than 5 minutes left. Upload now. Uploads that finish after ${formatUkClock(a.due)} will not be accepted.`,
  );
  const b = await seed({ opens: -60 * MIN, due: 55 * SEC });
  await page.goto(`/tests/${b.id}`);
  await expect(clock(page)).toHaveText(/^Time left: 0:\d\d$/);
  await expect(alert(page)).toHaveText(
    `Less than 1 minute left. Upload now. Uploads that finish after ${formatUkClock(b.due)} will not be accepted.`,
  );
});

test("the page closes by itself at the end time", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page); // before seeding: a slow login must not eat the short window
  const t = await seed({ opens: -60 * MIN, due: 20 * SEC });
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByLabel(LABEL)).toBeVisible();
  await expect(clock(page)).toHaveText(/^Time left: /);
  await expect(page.getByText(/This test has (ended|closed)\./).first()).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("This test has closed.")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByLabel(LABEL)).toHaveCount(0);
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});

test("the questions appear by themselves at the start time", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page); // before seeding: a slow login must not eat the short window
  const t = await seed({ opens: 15 * SEC, due: 60 * MIN });
  await page.goto(`/tests/${t.id}`);
  await expect(clock(page)).toHaveText(/^Starts in 0:\d\d$/);
  await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("t_paper.pdf")).toBeVisible();
  await expect(clock(page)).toHaveText(/^Time left: (59|60):\d\d$/);
});

test("countdown follows the server clock when the computer clock is 30 minutes fast", async ({ page }) => {
  test.setTimeout(90_000);
  const t = await seed({ opens: -60 * MIN, due: 20 * MIN + 30 * SEC });
  await loginVia(page, student.username, student.password);
  await expectPath(page, "/");
  await page.clock.install({ time: Date.now() + 30 * MIN });
  await page.goto(`/tests/${t.id}`);
  await expect(clock(page)).toHaveText(/^Time left: (19|20):\d\d$/);
  await expect(page.getByLabel(LABEL)).toBeVisible();
  await expect(page.getByText("This test has closed.")).toHaveCount(0);
  await page.waitForTimeout(3000); // it keeps ticking and stays open
  await expect(clock(page)).toHaveText(/^Time left: (19|20):\d\d$/);
  await expect(page.getByLabel(LABEL)).toBeVisible();
});

/** Seconds shown by "Time left: m:ss" or "Time left: h:mm:ss". */
async function secondsLeft(page: Page): Promise<number> {
  const text = (await clock(page).filter({ visible: true }).textContent()) ?? "";
  const m = text.match(/^Time left: (?:(\d+):)?(\d+):(\d\d)$/);
  if (!m) throw new Error(`unexpected clock text: ${text}`);
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

const lecturesLink = (page: Page) => page.getByRole("link", { name: "Lectures" }).filter({ visible: true }).first();

test("Back after 10 s away shows 10 s less, not the time from when the page was first loaded (Q3)", async ({ page }) => {
  test.setTimeout(120_000);
  const t = await seed({ opens: -60 * MIN, due: 20 * MIN });
  await open(page, t.id);
  await expect(clock(page)).toHaveText(/^Time left: /);
  await page.waitForTimeout(1500); // ticking
  const before = await secondsLeft(page);
  await lecturesLink(page).click();
  await expectPath(page, "/lectures");
  await page.waitForTimeout(10_000);
  await page.goBack();
  await expectPath(page, `/tests/${t.id}`);
  await expect(clock(page).filter({ visible: true })).toHaveText(/^Time left: /);
  const after = await secondsLeft(page); // right on restore, before the next tick
  await page.waitForTimeout(2500);
  const later = await secondsLeft(page); // and once it is ticking again
  const drop = { after: before - after, later: before - later };
  expect(drop.after >= 9 && drop.after <= 17, JSON.stringify(drop)).toBe(true);
  expect(drop.later >= 11 && drop.later <= 20, JSON.stringify(drop)).toBe(true);
});

test("Back to a waiting test after its start shows the questions (Q3)", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page); // before seeding: a slow login must not eat the short window
  const t = await seed({ opens: 8 * SEC, due: 60 * MIN });
  const opensAt = Date.now() + 8 * SEC;
  await page.goto(`/tests/${t.id}`);
  await expect(clock(page)).toHaveText(/^Starts in 0:\d\d$/);
  await lecturesLink(page).click();
  await expectPath(page, "/lectures");
  // Away about 10 s and until past the start: the restored page still holds the "upcoming" payload.
  await page.waitForTimeout(Math.max(10_000, opensAt + 2 * SEC - Date.now()));
  await page.goBack();
  await expectPath(page, `/tests/${t.id}`);
  await expect(clock(page).filter({ visible: true })).toHaveText(/^Time left: (59|60):\d\d$/, { timeout: 2_000 });
  await expect(page.getByText("t_paper.pdf").filter({ visible: true })).toBeVisible({ timeout: 5_000 });
});
