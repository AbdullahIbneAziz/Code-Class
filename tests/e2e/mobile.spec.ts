import { test, expect, type Locator, type Page } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import {
  adminAssign,
  adminClient,
  adminSeedAssignment,
  adminSeedQuestion,
  adminSeedSolution,
  adminSeedSubmission,
  makeTestUser,
  trackAssignmentTitle,
  trackFolder,
  trackLecture,
  trackLectureTitle,
  trackObject,
} from "../api/helpers";
import { cleanupAfterAll, loginVia } from "./helpers";

test.use({ viewport: { width: 360, height: 740 } });
cleanupAfterAll();

// Compare against the configured viewport width, not window.innerWidth: with isMobile emulation the
// browser can widen the layout viewport to fit overflowing content, so innerWidth would follow it.
const noSidewaysScroll = (page: Page) =>
  page.evaluate((vw) => document.documentElement.scrollWidth <= vw, page.viewportSize()!.width);

/** Waits for a page-specific element first, so the check never runs against a half-loaded page. */
async function expectNoHorizontalOverflow(page: Page, ready: Locator) {
  await expect(ready).toBeVisible();
  expect(await noSidewaysScroll(page), `horizontal overflow at ${page.url()}`).toBe(true);
}

/** The page's scrollWidth can hide clipped text (an ancestor with overflow hidden), so check the element itself too. */
async function expectTextFits(page: Page, el: Locator) {
  await expect(el).toBeVisible();
  const m = await el.evaluate((n) => ({ sw: n.scrollWidth, cw: n.clientWidth }));
  expect(m.sw, `${await el.textContent()} is clipped (scrollWidth ${m.sw} > clientWidth ${m.cw})`).toBeLessThanOrEqual(m.cw);
  const box = (await el.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function expectInViewport(page: Page, el: Locator) {
  const box = (await el.boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw);
}

async function expectNavTouchable(page: Page, count: number) {
  const links = page.getByRole("navigation", { name: "Main" }).getByRole("link");
  await expect(links).toHaveCount(count);
  for (let i = 0; i < count; i++) {
    const box = await links.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  // one horizontally scrollable strip: every pill on one row, the strip itself fits the screen
  const tops = new Set<number>();
  for (let i = 0; i < count; i++) tops.add(Math.round((await links.nth(i).boundingBox())!.y));
  expect(tops.size).toBe(1);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expectInViewport(page, nav);
  expect(await nav.evaluate((n) => getComputedStyle(n).overflowX)).toBe("auto");
  expect(await noSidewaysScroll(page)).toBe(true);
}

test("teacher nav is one scrollable strip and every link is at least 44 px tall", async ({ page }) => {
  const u = await makeTestUser("teacher");
  await loginVia(page, u.username, u.password);
  await page.waitForURL("**/teacher");
  await expectNavTouchable(page, 6);
});

test("student nav is one scrollable strip", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expectNavTouchable(page, 5);
});

test("the header fits with a 60-character display name", async ({ page }) => {
  const u = await makeTestUser("student", { displayName: "N".repeat(60) });
  await loginVia(page, u.username, u.password);
  await expect(page.getByRole("link", { name: "My account" })).toBeVisible();
  await expectNoHorizontalOverflow(page, page.getByRole("button", { name: "Sign out" }));
  const vw = page.viewportSize()!.width;
  for (const el of [page.getByRole("link", { name: "My account" }), page.getByRole("button", { name: "Sign out" })]) {
    const box = (await el.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test("the dashboard and student home have no horizontal overflow", async ({ page }) => {
  const s = await makeTestUser("student");
  await loginVia(page, s.username, s.password);
  await expectNoHorizontalOverflow(page, page.getByRole("navigation", { name: "Main" }));
  await page.context().clearCookies();
  const t = await makeTestUser("teacher");
  await loginVia(page, t.username, t.password);
  await page.waitForURL("**/teacher");
  await expectNoHorizontalOverflow(page, page.getByRole("navigation", { name: "Main" }));
});

const LONG_NAME = `t_${"a".repeat(94)}.pdf`; // 100 characters, no break opportunities

async function asTeacher(page: Page) {
  const t = await makeTestUser("teacher");
  await loginVia(page, t.username, t.password);
  await page.waitForURL("**/teacher");
}

test("the teacher dashboard does not scroll sideways with 5 past-due homework in the status grid", async ({ page }) => {
  const student = await makeTestUser("student");
  const HOUR = 3_600_000;
  for (let i = 0; i < 5; i++) {
    const title = `t_mobgrid${i}_${randomBytes(3).toString("hex")}`;
    trackAssignmentTitle(title);
    const id = await adminSeedAssignment({
      title,
      visible_from: new Date(Date.now() - (30 + i) * HOUR).toISOString(),
      opens_at: new Date(Date.now() - (28 + i) * HOUR).toISOString(),
      due_at: new Date(Date.now() - (1 + i) * HOUR).toISOString(),
    });
    await adminAssign(id, student.id);
  }
  await asTeacher(page);
  const grid = page.getByRole("region", { name: "Homework status grid" });
  await expectNoHorizontalOverflow(page, grid);
  await expect(grid.getByRole("columnheader")).toHaveCount(6); // Student + 5 homework
});

test("the Students page has no horizontal overflow and each student shows as a card with its actions", async ({ page }) => {
  const s = await makeTestUser("student", { displayName: "D".repeat(60) });
  await asTeacher(page);
  await page.goto("/teacher/students");
  const row = page.getByRole("article", { name: new RegExp(s.username) });
  await expectNoHorizontalOverflow(page, row);
  for (const el of [
    row.getByRole("button", { name: "Reset password" }),
    row.getByRole("button", { name: "Rename" }),
    row.getByRole("button", { name: "Deactivate" }),
    row.getByRole("button", { name: "Export data" }),
    row.getByLabel(`Reset password for ${s.username}`),
    row.getByLabel(`Rename ${s.username}`),
  ]) {
    await expect(el).toBeVisible();
    await expectInViewport(page, el);
  }
  expect((await row.getByRole("button", { name: "Deactivate" }).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  // a card, not a table row: the header row is hidden and each value carries its label
  await expect(page.locator("thead")).toBeHidden();
  await expect(row.getByText("Last login")).toBeVisible();
});

test("a 100-character file name wraps on the homework and lectures pages", async ({ page }) => {
  const student = await makeTestUser("student", { displayName: "N".repeat(60) }); // long names show on the teacher pages too
  const title = `t_mob_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title);
  const hw = await adminSeedAssignment({ title, due_at: new Date(Date.now() - 3_600_000).toISOString() });
  trackFolder("questions", hw);
  trackFolder("solutions", hw);
  trackFolder("submissions", hw);
  await adminAssign(hw, student.id);
  await adminSeedQuestion(hw, LONG_NAME);
  await adminSeedSolution(hw, LONG_NAME);
  await adminSeedSubmission(hw, student.id, { name: LONG_NAME });

  const admin = adminClient();
  const lecTitle = `t_mob_lec_${randomBytes(3).toString("hex")}`;
  trackLectureTitle(lecTitle);
  const lec = await admin.from("lectures").insert({ title: lecTitle }).select("id").single();
  if (lec.error) throw new Error(lec.error.message);
  trackLecture(lec.data.id);
  trackFolder("lectures", lec.data.id);
  const lPath = `${lec.data.id}/${randomUUID()}.pdf`;
  trackObject("lectures", lPath);
  const up = await admin.storage.from("lectures").upload(lPath, new Blob(["%PDF-1.4 t"]), { contentType: "application/octet-stream" });
  if (up.error) throw new Error(up.error.message);
  const lf = await admin
    .from("lecture_files")
    .insert({ lecture_id: lec.data.id, original_name: LONG_NAME, object_path: lPath, size_bytes: 10 });
  if (lf.error) throw new Error(lf.error.message);

  await loginVia(page, student.username, student.password);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.goto(`/homework/${hw}`);
  await expectNoHorizontalOverflow(page, page.getByText(LONG_NAME).first());
  await page.goto("/lectures");
  await expectNoHorizontalOverflow(page, page.getByText(LONG_NAME).first());

  await page.context().clearCookies();
  await asTeacher(page);
  await page.goto(`/teacher/homework/${hw}`);
  await expectNoHorizontalOverflow(page, page.getByText(LONG_NAME).first());
  await page.goto("/teacher/lectures");
  await expectNoHorizontalOverflow(page, page.getByText(LONG_NAME).first());
});

test("a 40-character display name and an 80-character lecture file name do not widen / or /lectures", async ({ page }) => {
  const student = await makeTestUser("student", { displayName: "N".repeat(40) });
  const admin = adminClient();
  const lecTitle = `t_mob_lec_${randomBytes(3).toString("hex")}`;
  trackLectureTitle(lecTitle);
  const lec = await admin.from("lectures").insert({ title: lecTitle }).select("id").single();
  if (lec.error) throw new Error(lec.error.message);
  trackLecture(lec.data.id);
  trackFolder("lectures", lec.data.id);
  const name80 = `t_${"b".repeat(73)}.pdf`; // 80 characters, no break opportunities
  const lPath = `${lec.data.id}/${randomUUID()}.pdf`;
  trackObject("lectures", lPath);
  const up = await admin.storage.from("lectures").upload(lPath, new Blob(["%PDF-1.4 t"]), { contentType: "application/octet-stream" });
  if (up.error) throw new Error(up.error.message);
  const lf = await admin.from("lecture_files").insert({ lecture_id: lec.data.id, original_name: name80, object_path: lPath, size_bytes: 10 });
  if (lf.error) throw new Error(lf.error.message);
  await loginVia(page, student.username, student.password);
  await expectNoHorizontalOverflow(page, page.getByRole("heading", { level: 1, name: /^Hi N{40}/ }));
  await page.goto("/lectures");
  await expectNoHorizontalOverflow(page, page.getByText(name80).first());
  await expectTextFits(page, page.getByText(name80).first());
});

test("the Delete panel fits and Delete works on a phone", async ({ page }) => {
  const s = await makeTestUser("student", { isActive: false, displayName: "t_Phone Kid" });
  await asTeacher(page);
  await page.goto("/teacher/students");
  const row = page.getByRole("article", { name: new RegExp(s.username) });
  await row.getByRole("button", { name: "Delete…" }).click();
  const typed = row.getByLabel(`Type ${s.username} to confirm`);
  await expectNoHorizontalOverflow(page, typed);
  for (const el of [typed, row.getByRole("button", { name: "Delete permanently" }), row.getByRole("button", { name: "Cancel" })]) {
    await expectInViewport(page, el);
  }
  await typed.fill(s.username);
  await row.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText(`${s.username} was deleted.`)).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  expect((await adminClient().from("profiles").select("id").eq("id", s.id)).data).toEqual([]);
});

test("the BST/GMT radios fit on a phone", async ({ page }) => {
  // Next last Sunday of October whose repeated 01:30 is still in the future (computed once).
  let day = "";
  for (let y = new Date().getUTCFullYear(); !day; y++) {
    const d = new Date(Date.UTC(y, 9, 31));
    d.setUTCDate(31 - d.getUTCDay());
    if (Date.UTC(y, 9, d.getUTCDate(), 1, 30) > Date.now()) day = d.toISOString().slice(0, 10);
  }
  const title = `t_mob_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title);
  await asTeacher(page);
  await page.goto("/teacher/homework/new");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Deadline date", { exact: true }).fill(day);
  await page.getByLabel("Deadline time", { exact: true }).fill("01:30");
  await page.getByLabel("Question files").setInputFiles([{ name: "t_q.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(2048, 1) }]);
  await page.getByRole("button", { name: "Create homework" }).click();
  const bst = page.getByLabel("BST (first time)");
  const gmt = page.getByLabel("GMT (second time)");
  await expectNoHorizontalOverflow(page, bst);
  for (const radio of [bst, gmt]) {
    await expect(radio).toBeVisible();
    await expectInViewport(page, radio);
  }
  for (const name of ["BST (first time)", "GMT (second time)"]) {
    expect((await page.locator("label", { hasText: name }).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
});

// ---- full phone sweep: every main page, with long names seeded ----

/** Every element showing the seeded long title must fit the viewport (and the title must show at all). */
async function expectTitleFits(page: Page, url: string, title: string, exact = true) {
  const els = await page.getByText(title, { exact }).all(); // the marking queue shows "title, student" in one element
  expect(els.length, `${url} should show the seeded long title`).toBeGreaterThan(0);
  for (const el of els) {
    // Inside a scrolling region (the status grid) the text may sit past the edge; the region itself must fit.
    const region = el.locator("xpath=ancestor::*[@role='region' and @aria-label='Homework status grid'][1]");
    if ((await region.count()) > 0) await expectInViewport(page, region);
    else await expectTextFits(page, el);
  }
}

async function seedSweepData() {
  const student = await makeTestUser("student", { displayName: "S".repeat(60) });
  const hwTitle = `t_mobhw_${randomBytes(3).toString("hex")}_${"H".repeat(70)}`; // long, unbreakable
  const testTitle = `t_mobtest_${randomBytes(3).toString("hex")}_${"T".repeat(70)}`;
  const now = Date.now();
  trackAssignmentTitle(hwTitle);
  trackAssignmentTitle(testTitle);
  const hw = await adminSeedAssignment({ title: hwTitle });
  const test = await adminSeedAssignment({ kind: "test", title: testTitle });
  const doneTitle = `t_mobdone_${randomBytes(3).toString("hex")}_${"D".repeat(70)}`; // past due, so the dashboard lists it
  trackAssignmentTitle(doneTitle);
  const marked = await adminSeedAssignment({ title: doneTitle, due_at: new Date(now - 3_600_000).toISOString() });
  for (const id of [hw, test, marked]) {
    trackFolder("questions", id);
    trackFolder("solutions", id);
    trackFolder("submissions", id);
    await adminAssign(id, student.id);
  }
  await adminSeedQuestion(hw, LONG_NAME);
  await adminSeedQuestion(test, LONG_NAME);
  await adminSeedSubmission(hw, student.id, { name: LONG_NAME });
  await adminSeedSubmission(marked, student.id, { name: LONG_NAME, mark: 7, feedback: "x".repeat(200), markedAt: new Date(now).toISOString() });
  const lecTitle = `t_moblec_${randomBytes(3).toString("hex")}_${"L".repeat(70)}`;
  trackLectureTitle(lecTitle);
  const lec = await adminClient().from("lectures").insert({ title: lecTitle }).select("id").single();
  if (lec.error) throw new Error(lec.error.message);
  trackLecture(lec.data.id);
  return { student, hw, test, marked, hwTitle, testTitle, doneTitle, lecTitle };
}

test("every teacher page fits a phone", async ({ page }) => {
  const { hw, test: tst, hwTitle, testTitle, doneTitle, lecTitle } = await seedSweepData();
  await asTeacher(page);
  const heading = (name: string | RegExp, exact = false) => page.getByRole("heading", { level: 1, name, exact });
  const pages: [string, Locator][] = [
    ["/teacher", heading(/^(Morning|Afternoon|Evening), /)],
    ["/teacher/students", heading("Students", true)],
    ["/teacher/lectures", heading("Lectures", true)],
    ["/teacher/homework", heading("Homework", true)],
    [`/teacher/homework/${hw}`, heading("Edit homework", true)],
    ["/teacher/homework/new", heading("New homework", true)],
    ["/teacher/tests", heading("Class tests", true)],
    [`/teacher/tests/${tst}`, heading("Edit class test", true)],
    ["/teacher/tests/new", heading("New class test", true)],
    ["/teacher/marking", heading("Marking", true)],
    ["/account", heading("My account", true)],
  ];
  const longTitles: Record<string, string[]> = {
    "/teacher": [doneTitle],
    "/teacher/homework": [hwTitle, doneTitle],
    "/teacher/tests": [testTitle],
    "/teacher/lectures": [lecTitle],
    "/teacher/marking": [hwTitle],
  };
  for (const [url, ready] of pages) {
    await page.goto(url);
    await expectNoHorizontalOverflow(page, ready);
    for (const title of longTitles[url] ?? []) await expectTitleFits(page, url, title, url !== "/teacher/marking");
  }
  // The status grid scrolls inside its own box and a 60-character student name wraps inside the name column.
  await page.goto("/teacher");
  const gridBox = page.getByRole("region", { name: "Homework status grid" });
  await expect(gridBox).toBeVisible();
  await expectInViewport(page, gridBox);
  await expectTextFits(page, gridBox.getByRole("rowheader", { name: "S".repeat(60) }));
});

test("every student page fits a phone", async ({ page }) => {
  const { student, hw, test: tst, marked, hwTitle, testTitle, doneTitle, lecTitle } = await seedSweepData();
  await loginVia(page, student.username, student.password);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  const heading = (name: string | RegExp, exact = false) => page.getByRole("heading", { level: 1, name, exact });
  const pages: [string, Locator][] = [
    ["/", heading(/^Hi /)],
    ["/homework?tab=submitted", heading("Homework", true)],
    [`/homework/${hw}`, heading(/^t_mobhw_/)],
    [`/homework/${marked}`, heading(/^t_mobdone_/)],
    ["/tests", heading("Class tests", true)],
    [`/tests/${tst}`, heading(/^t_mobtest_/)],
    ["/progress", heading("My progress", true)],
    ["/lectures", heading("Lectures", true)],
    ["/account", heading("My account", true)],
  ];
  for (const [url, ready] of pages) {
    await page.goto(url);
    await expectNoHorizontalOverflow(page, ready);
    const long = ({ "/homework?tab=submitted": hwTitle, [`/homework/${hw}`]: hwTitle, "/tests": testTitle, [`/tests/${tst}`]: testTitle, [`/homework/${marked}`]: doneTitle, "/lectures": lecTitle } as Record<string, string>)[url];
    if (long) await expectTitleFits(page, url, long);
    if (url === `/homework/${marked}`) await expectTextFits(page, page.getByText("x".repeat(200), { exact: true }));
  }
});
