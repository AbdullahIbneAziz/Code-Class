import { test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import {
  adminAssign,
  adminSeedAssignment,
  adminSeedSubmission,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  type TestUser,
} from "../api/helpers";
import { cleanupAfterAll, expectPath, loginVia } from "../e2e/helpers";

/**
 * Screenshot harness (not a test of behaviour): visits the pages of a group and saves
 * screens-out/<group>/<page>-<project>.png. Runs against the TEST project with t_ data only.
 */
const GROUP = process.env.SCREENS_GROUP ?? "all";
const inGroup = (...groups: string[]) => GROUP === "all" || groups.includes(GROUP);

let teacher: TestUser;
let student: TestUser;
let student2: TestUser;
let homeworkId: string;
let testId: string;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  teacher = await makeTestUser("teacher", { displayName: "t_Teacher" });
  student = await makeTestUser("student", { displayName: "t_Sam" });
  const hw = await adminSeedAssignment({ title: "t_screens_homework", instructions: "Print the numbers 1 to 10." });
  trackAssignmentTitle("t_screens_homework");
  trackFolder("submissions", hw);
  trackFolder("solutions", hw);
  await adminAssign(hw, student.id);
  await adminSeedSubmission(hw, student.id);
  homeworkId = hw;
  // Past-due homework (and one upcoming) so the dashboard's status grid and legend render.
  student2 = await makeTestUser("student", { displayName: "t_Alex" });
  const h = 3_600_000;
  const due = { visible_from: new Date(Date.now() - 30 * h).toISOString(), opens_at: new Date(Date.now() - 29 * h).toISOString() };
  const pastA = await adminSeedAssignment({ ...due, due_at: new Date(Date.now() - 20 * h).toISOString(), title: "t_screens_past_a" });
  const pastB = await adminSeedAssignment({ ...due, due_at: new Date(Date.now() - 4 * h).toISOString(), title: "t_screens_past_b" });
  const upcoming = await adminSeedAssignment({ title: "t_screens_upcoming" });
  for (const [id, title] of [[pastA, "t_screens_past_a"], [pastB, "t_screens_past_b"], [upcoming, "t_screens_upcoming"]] as const) {
    trackAssignmentTitle(title);
    trackFolder("submissions", id);
    trackFolder("solutions", id);
    for (const u of [student, student2]) await adminAssign(id, u.id);
  }
  await adminSeedSubmission(pastA, student.id, { submittedAt: new Date(Date.now() - 22 * h).toISOString(), mark: 8, markedAt: new Date(Date.now() - 10 * h).toISOString() }); // on time, marked
  await adminSeedSubmission(pastA, student2.id, { submittedAt: new Date(Date.now() - 18 * h).toISOString() }); // late
  await adminSeedSubmission(pastB, student.id, { submittedAt: new Date(Date.now() - 6 * h).toISOString() }); // on time, to mark
  const day = 86_400_000;
  const t = await adminSeedAssignment({
    kind: "test",
    title: "t_screens_test",
    opens_at: new Date(Date.now() + day).toISOString(),
    due_at: new Date(Date.now() + 2 * day).toISOString(),
  });
  trackAssignmentTitle("t_screens_test");
  trackFolder("submissions", t);
  await adminAssign(t, student.id);
  testId = t;
});
cleanupAfterAll();

async function shoot(page: Page, group: string, name: string, project: string) {
  const dir = `screens-out/${group}`;
  mkdirSync(dir, { recursive: true });
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }); // hide the Next dev indicator in screenshots only
  await page.screenshot({ path: `${dir}/${name}-${project}.png`, fullPage: true });
}

const studentPages = (): [string, string][] => [
  ["student-home", "/"],
  ["lectures", "/lectures"],
  ["homework", "/homework"],
  ["homework-detail", `/homework/${homeworkId}`],
  ["tests", "/tests"],
  ["test-detail", `/tests/${testId}`],
  ["progress", "/progress"],
  ["account", "/account"],
];
const teacherPages = (): [string, string][] => [
  ["teacher-dashboard", "/teacher"],
  ["teacher-students", "/teacher/students"],
  ["teacher-lectures", "/teacher/lectures"],
  ["teacher-homework", "/teacher/homework"],
  ["teacher-homework-new", "/teacher/homework/new"],
  ["teacher-homework-detail", `/teacher/homework/${homeworkId}`],
  ["teacher-tests", "/teacher/tests"],
  ["teacher-tests-new", "/teacher/tests/new"],
  ["teacher-marking", "/teacher/marking"],
];

async function visit(page: Page, group: string, project: string, pages: [string, string][]) {
  for (const [name, url] of pages) {
    await page.goto(url);
    await shoot(page, group, name, project);
  }
}

test("login page", async ({ page }, info) => {
  test.skip(!inGroup("kit", "student", "teacher"), "not in this group");
  await page.goto("/login");
  await shoot(page, GROUP, "login", info.project.name);
});

test("teacher pages", async ({ page }, info) => {
  test.skip(!inGroup("kit", "teacher"), "not in this group");
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  const pages = GROUP === "kit" ? teacherPages().slice(0, 1) : teacherPages();
  await visit(page, GROUP === "all" ? "teacher" : GROUP, info.project.name, pages);
});

test("student pages", async ({ page }, info) => {
  test.skip(!inGroup("kit", "student"), "not in this group");
  await loginVia(page, student.username, student.password);
  await expectPath(page, "/");
  const pages = GROUP === "kit" ? studentPages().slice(0, 1) : studentPages();
  await visit(page, GROUP === "all" ? "student" : GROUP, info.project.name, pages);
});
