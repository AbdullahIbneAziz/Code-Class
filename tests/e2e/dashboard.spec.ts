import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  adminSeedSolution,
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
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();

async function seed(partial: Parameters<typeof adminSeedAssignment>[0] = {}, student?: { id: string; name: string }) {
  const title = `t_hw_${hex()}`;
  trackAssignmentTitle(title);
  const id = await adminSeedAssignment({ ...partial, title });
  trackFolder("submissions", id);
  trackFolder("solutions", id);
  const name = student?.name ?? `t_name_${hex()}`;
  const s = student ? { id: student.id } : await makeTestUser("student", { displayName: name });
  await adminAssign(id, s.id);
  return { id, title, name, studentId: s.id };
}

async function openDashboard(page: Page) {
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await expect(page.getByRole("heading", { level: 1, name: /^(Morning|Afternoon|Evening), / })).toBeVisible();
}

const queueSection = (page: Page) =>
  page.locator("section", { has: page.getByRole("heading", { name: /^Needs marking \(\d+\)$/ }) });
const glanceSection = (page: Page) =>
  page.locator("section", { has: page.getByRole("heading", { name: "Students at a glance" }) });
const countOf = async (page: Page) => {
  const t = await page.getByRole("heading", { name: /^Needs marking \(\d+\)$/ }).textContent();
  return Number(/\((\d+)\)/.exec(t ?? "")![1]);
};

test("Needs marking shows the seeded row and N equals the rows listed", async ({ page }) => {
  const s = await seed();
  await adminSeedSubmission(s.id, s.studentId);
  await openDashboard(page);
  await expect(queueSection(page).getByRole("listitem", { name: `${s.title}, ${s.name}` })).toBeVisible();
  expect(await queueSection(page).locator("ul > li").count()).toBe(await countOf(page));
  await expect(page.getByRole("link", { name: "Open marking queue" })).toHaveAttribute("href", "/teacher/marking");
  await expect(page.getByText("More coming soon.")).toHaveCount(0);
});

test("marking from the dashboard removes the row and lowers N by one", async ({ page }) => {
  const s = await seed();
  const sub = await adminSeedSubmission(s.id, s.studentId);
  await openDashboard(page);
  const r = queueSection(page).getByRole("listitem", { name: `${s.title}, ${s.name}` });
  await expect(r.getByRole("button", { name: "Save" })).toBeEnabled({ timeout: 20_000 });
  const before = await countOf(page);
  await r.getByLabel(`Mark for ${s.name} out of 10`).fill("7");
  await r.getByRole("button", { name: "Save" }).click();
  await expect(r).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(() => countOf(page).catch(() => 0), { timeout: 20_000 }).toBe(before - 1);
  const { data } = await adminClient().from("submissions").select("mark").eq("id", sub.id).single();
  expect(Number(data?.mark)).toBe(7);
});

test("students at a glance shows the view's numbers", async ({ page, browser }) => {
  const name = `t_name_${hex()}`;
  const student = await makeTestUser("student", { displayName: name });
  const who = { id: student.id, name };
  const a = await seed({ visible_from: ago(6), opens_at: ago(5), due_at: ago(2) }, who);
  await adminSeedSubmission(a.id, student.id, { submittedAt: ago(1), mark: 8, markedAt: ago(0.5) });
  await seed({ visible_from: ago(6), opens_at: ago(5), due_at: ago(1) }, who);
  const c = await seed({}, who);
  await adminSeedSubmission(c.id, student.id);

  const other = await browser.newContext();
  const sp = await other.newPage();
  await loginVia(sp, student.username, student.password);
  await expect.poll(() => new URL(sp.url()).pathname, { timeout: 20_000 }).not.toBe("/login");
  await sp.goto("/");
  await other.close();

  await openDashboard(page);
  const row = glanceSection(page).getByRole("row", { name: new RegExp(name) });
  await expect(row).toBeVisible();
  const cells = row.getByRole("cell");
  await expect(cells.nth(0)).toHaveText("2");
  await expect(cells.nth(1)).toHaveText("1");
  await expect(cells.nth(2)).toHaveText("1");
  await expect(cells.nth(3)).toHaveText("40%");
  await expect(cells.nth(4)).toHaveText("—");
  await expect(cells.nth(5)).toHaveText(/^Today/);
});

test("a new student with no items shows zeros and dashes", async ({ page }) => {
  const name = `t_name_${hex()}`;
  await makeTestUser("student", { displayName: name });
  await openDashboard(page);
  const row = glanceSection(page).getByRole("row", { name: new RegExp(name) });
  await expect(row).toBeVisible();
  const cells = row.getByRole("cell");
  const texts = await cells.allTextContents();
  expect(texts).toEqual(["0", "0", "0", "—", "—", "Never"]);
  for (const h of ["Student", "Submitted", "Late", "Not handed in", "HW avg", "Test avg", "Last login"]) {
    await expect(glanceSection(page).getByRole("columnheader", { name: h, exact: true })).toBeVisible();
  }
});

test("homework status lists the seeded homework with each student's status and the solution state, and Unlock works there", async ({
  page,
}) => {
  const s = await seed({ visible_from: ago(3), opens_at: ago(2), due_at: ago(1) });
  await adminSeedSolution(s.id, "t_sol.ipynb");
  await openDashboard(page);
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Homework status" }) });
  const item = section.getByRole("listitem").filter({ has: page.getByRole("link", { name: s.title }) });
  await expect(item).toBeVisible();
  await expect(item.getByRole("link", { name: s.title })).toHaveAttribute("href", `/teacher/homework/${s.id}`);
  await expect(section.getByRole("cell", { name: `${s.name}, ${s.title}: Overdue` })).toContainText("OVERDUE");
  await expect(item).toContainText("Solution: uploaded");
  const unlock = item.getByRole("button", { name: "Unlock solution for everyone" });
  await expect(unlock).toBeEnabled({ timeout: 20_000 });
  await unlock.click();
  await item.getByRole("button", { name: "Confirm unlock" }).click();
  await expect(item.getByText(/^Unlocked for everyone/)).toBeVisible({ timeout: 20_000 });
  const { data } = await adminClient().from("assignments").select("solution_unlocked_for_all").eq("id", s.id).single();
  expect(data?.solution_unlocked_for_all).toBe(true);
});

test("the status grid shows a marked, a late and a to-mark cell in words", async ({ page }) => {
  const name = `t_name_${hex()}`;
  const student = await makeTestUser("student", { displayName: name });
  const who = { id: student.id, name };
  const due = { visible_from: ago(6), opens_at: ago(5), due_at: ago(2) };
  const marked = await seed(due, who);
  await adminSeedSubmission(marked.id, student.id, { submittedAt: ago(3), mark: 8, markedAt: ago(0.5) });
  const late = await seed(due, who);
  await adminSeedSubmission(late.id, student.id, { submittedAt: ago(1) });
  const toMark = await seed(due, who);
  await adminSeedSubmission(toMark.id, student.id, { submittedAt: ago(3) });

  await openDashboard(page);
  const grid = page.getByRole("region", { name: "Homework status grid" });
  const cellOf = (hw: { title: string }) => grid.getByRole("cell", { name: new RegExp(`^${name}, ${hw.title}: `) });
  await expect(cellOf(marked)).toContainText("8/10");
  await expect(cellOf(marked)).toHaveAccessibleName(/Marked 8[/]10/);
  await expect(cellOf(late)).toContainText("LATE");
  await expect(cellOf(late)).toHaveAccessibleName(/Submitted · Late/);
  await expect(cellOf(toMark)).toContainText("MARK");
});

// Static skip: writes app_meta.last_backup_at, so it must never run against the live project (BASE_URL set).
// The guards in beforeAll/afterAll are belt and braces (afterAll would otherwise delete the real value).
(process.env.BASE_URL ? test.describe.skip : test.describe)("Last backup", () => {
  test.describe.configure({ mode: "serial" });
  const DAY = 24 * HOUR;
  const t0 = Date.now();
  let previous: unknown = null;
  let had = false;

  test.beforeAll(async () => {
    if (process.env.BASE_URL) return;
    const { data } = await adminClient().from("app_meta").select("value").eq("key", "last_backup_at").maybeSingle();
    had = data !== null;
    previous = data?.value ?? null;
  });
  test.afterAll(async () => {
    if (process.env.BASE_URL) return;
    const db = adminClient();
    if (had) await db.from("app_meta").upsert({ key: "last_backup_at", value: previous });
    else await db.from("app_meta").delete().eq("key", "last_backup_at");
  });

  const setBackup = async (value: string | null) => {
    const db = adminClient();
    const r =
      value === null
        ? await db.from("app_meta").delete().eq("key", "last_backup_at")
        : await db.from("app_meta").upsert({ key: "last_backup_at", value });
    expect(r.error).toBeNull();
  };

  test("never: red and overdue", async ({ page }) => {
    await setBackup(null);
    await openDashboard(page);
    const el = page.getByTestId("last-backup");
    await expect(el).toHaveText("Last backup: never — overdue");
    await expect(el).toHaveAttribute("data-level", "red");
  });

  test("9 days ago: amber and overdue", async ({ page }) => {
    await setBackup(new Date(t0 - 9 * DAY).toISOString());
    await openDashboard(page);
    const el = page.getByTestId("last-backup");
    await expect(el).toHaveText("Last backup: 9 days ago — overdue");
    await expect(el).toHaveAttribute("data-level", "amber");
  });

  test("1 day ago: fine, not overdue", async ({ page }) => {
    await setBackup(new Date(t0 - DAY).toISOString());
    await openDashboard(page);
    const el = page.getByTestId("last-backup");
    await expect(el).toHaveText("Last backup: 1 day ago");
    await expect(el).toHaveAttribute("data-level", "ok");
  });
});
