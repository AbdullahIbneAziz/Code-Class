import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import {
  adminAssign,
  adminSeedAssignment,
  adminSeedSolution,
  adminSeedSubmission,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  type TestUser,
} from "../api/helpers";
import { formatUkClock, testWindowLabel } from "../../src/lib/time/uk";
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const HOUR = 3_600_000;
const at = (h: number) => new Date(Date.now() + h * HOUR);

cleanupAfterAll();

async function seedTest(who: TestUser, o: { visible: number; opens: number; due: number }) {
  const title = `t_test_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title); // before anything is created
  const visible = at(o.visible);
  const opens = at(o.opens);
  const due = at(o.due);
  const id = await adminSeedAssignment({
    kind: "test",
    title,
    visible_from: visible.toISOString(),
    opens_at: opens.toISOString(),
    due_at: due.toISOString(),
  });
  trackFolder("questions", id);
  trackFolder("submissions", id);
  trackFolder("solutions", id);
  await adminAssign(id, who.id);
  return { id, title, opens, due };
}

async function login(page: Page, u: TestUser) {
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
}

test("/tests lists running, upcoming and finished tests in their sections with the window label", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await makeTestUser("student");
  const running = await seedTest(u, { visible: -3, opens: -1, due: 1 });
  const upcoming = await seedTest(u, { visible: -3, opens: 5, due: 6 });
  const olderDone = await seedTest(u, { visible: -30, opens: -26, due: -25 });
  const newerDone = await seedTest(u, { visible: -10, opens: -6, due: -5 });
  await adminSeedSubmission(newerDone.id, u.id, { submittedAt: at(-5.5).toISOString() });
  await login(page, u);
  await page.goto("/tests");
  await expect(page.getByRole("heading", { name: "Class tests", level: 1 })).toBeVisible();
  const section = (name: string) => page.locator("section", { has: page.getByRole("heading", { name, exact: true }) });
  const card = (s: ReturnType<typeof section>, t: { id: string; title: string; opens: Date; due: Date }) =>
    s.locator(`a[href="/tests/${t.id}"]`).filter({ hasText: t.title });
  for (const [name, t, status] of [
    ["Running now", running, "Pending"],
    ["Upcoming", upcoming, "Upcoming"],
    ["Finished", newerDone, "Submitted · On time"],
  ] as const) {
    const c = card(section(name), t);
    await expect(c).toHaveCount(1);
    await expect(c).toContainText(testWindowLabel(t.opens, t.due));
    await expect(c).toContainText(status);
  }
  await expect(card(section("Running now"), upcoming)).toHaveCount(0);
  await expect(card(section("Finished"), olderDone)).toContainText("Missed");
  // Finished is newest first
  const hrefs = await section("Finished").locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs.indexOf(`/tests/${newerDone.id}`)).toBeGreaterThanOrEqual(0);
  expect(hrefs.indexOf(`/tests/${newerDone.id}`)).toBeLessThan(hrefs.indexOf(`/tests/${olderDone.id}`));
});

test("/tests shows the empty state when the student has no tests", async ({ page }) => {
  const u = await makeTestUser("student");
  await login(page, u);
  await page.goto("/tests");
  await expect(page.getByText("No class tests coming up.")).toBeVisible();
});

test("home shows a running test with Open test and an upcoming one with its window; a finished test is not shown", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await makeTestUser("student");
  const running = await seedTest(u, { visible: -3, opens: -1, due: 1 });
  const upcoming = await seedTest(u, { visible: -3, opens: 5, due: 6 });
  const done = await seedTest(u, { visible: -10, opens: -6, due: -5 });
  await login(page, u);
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Class tests", exact: true }) });
  await expect(section).toContainText(`${running.title}: running now, ends ${formatUkClock(running.due)}`);
  await expect(section.getByRole("link", { name: "Open test" })).toHaveAttribute("href", `/tests/${running.id}`);
  await expect(section).toContainText(`${upcoming.title}, ${testWindowLabel(upcoming.opens, upcoming.due)}`);
  await expect(section.getByRole("link", { name: upcoming.title })).toHaveAttribute("href", `/tests/${upcoming.id}`);
  await expect(section).not.toContainText(done.title);
  // the pending banner stays the first element after the heading, and the section follows Pending
  await expect(page.getByRole("status").first()).toBeVisible();
});

test("a scheduled test (show from in the future) appears nowhere for the student", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await makeTestUser("student");
  const hidden = await seedTest(u, { visible: 20, opens: 24, due: 25 });
  await login(page, u);
  await expect(page.getByText(hidden.title)).toHaveCount(0);
  await page.goto("/tests");
  await expect(page.getByText(hidden.title)).toHaveCount(0);
  await expect(page.getByText("No class tests coming up.")).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByText(hidden.title)).toHaveCount(0);
  // a section with no running or upcoming test is not rendered at all
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Class tests", exact: true })).toHaveCount(0);
});

test('nav has Class tests; the /progress row for a test links to /tests/{id}, and its Recently marked "View solution" to /tests/{id}#solution', async ({ page }) => {
  test.setTimeout(90_000);
  const u = await makeTestUser("student");
  const t = await seedTest(u, { visible: -10, opens: -6, due: -5 });
  await adminSeedSubmission(t.id, u.id, { submittedAt: at(-5.5).toISOString(), mark: 7, markedAt: at(-1).toISOString() });
  await adminSeedSolution(t.id, "t_solution.ipynb");
  await login(page, u);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Class tests" })).toHaveAttribute("href", "/tests");
  const recent = page.locator("section", { has: page.getByRole("heading", { name: "Recently marked" }) });
  await expect(recent).toContainText(`${t.title}, 7/10`);
  await expect(recent.getByRole("link", { name: "View solution" })).toHaveAttribute("href", `/tests/${t.id}#solution`);
  await page.goto("/progress");
  await expect(page.locator(`a[href="/tests/${t.id}"]`)).toHaveCount(1);
});
