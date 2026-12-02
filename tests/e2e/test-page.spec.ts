import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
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
  type TestUser,
} from "../api/helpers";
import { formatUkWithZone } from "../../src/lib/time/uk";
import { expectPath, loginVia, cleanupAfterAll } from "./helpers";

const HOUR = 3_600_000;
const LABEL = "Choose your notebook (.ipynb or .py)";
const at = (h: number) => new Date(Date.now() + h * HOUR);
let student: TestUser;

test.beforeAll(async () => {
  student = await makeTestUser("student", { displayName: "t_student_testpage" });
});
cleanupAfterAll();

async function seed(o: { visible: number; opens: number; due: number; question?: boolean; instructions?: string }) {
  const title = `t_test_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(title); // before anything is created
  const id = await adminSeedAssignment({
    kind: "test",
    title,
    max_marks: 5,
    visible_from: at(o.visible).toISOString(),
    opens_at: at(o.opens).toISOString(),
    due_at: at(o.due).toISOString(),
    ...(o.instructions ? { instructions: o.instructions } : {}),
  });
  trackFolder("questions", id);
  trackFolder("submissions", id);
  trackFolder("solutions", id);
  await adminAssign(id, student.id);
  const q = o.question === false ? null : await adminSeedQuestion(id, "t_paper.pdf");
  return { id, title, q };
}

async function login(page: Page) {
  await loginVia(page, student.username, student.password);
  await expectPath(page, "/");
}

const nb = (name: string, text = "{}") => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
const status = (page: Page, s: string) => page.locator("main p", { hasText: new RegExp(`^${s}$`) }).first();

async function submissions(id: string) {
  const { data } = await adminClient().from("submissions").select("*").eq("assignment_id", id).eq("student_id", student.id);
  return data ?? [];
}

test("before the start: window shown, no questions, no upload form, and a direct signed URL for the question is refused", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const t = await seed({ visible: -2, opens: 2, due: 3 });
  await login(page);
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByRole("heading", { name: t.title })).toBeVisible();
  const { data: row } = await adminClient().from("assignments").select("opens_at, due_at").eq("id", t.id).single();
  const starts = formatUkWithZone(new Date(row!.opens_at));
  const ends = formatUkWithZone(new Date(row!.due_at));
  // The window lines carry a <time>; the countdown's "Starts in …" line does not.
  const line = (re: RegExp) => page.locator("main p", { hasText: re, has: page.locator("time") });
  await expect(line(/^Starts /)).toHaveText(`Starts ${starts} UK time`);
  await expect(line(/^Ends /)).toHaveText(`Ends ${ends} UK time`);
  await expect(status(page, "Upcoming")).toBeVisible();
  await expect(page.getByText("The questions will appear here when the test starts.")).toBeVisible();
  await expect(page.getByText("t_paper.pdf")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  await expect(page.getByLabel(LABEL)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Upload" })).toHaveCount(0);
  await expect(page.getByText("Uploads open when the test starts.")).toBeVisible();
  const signed = await student.client.storage.from("questions").createSignedUrl(t.q!.objectPath, 60);
  expect(signed.error).not.toBeNull();
});

test("running: the question downloads with its original name; upload t_answer.ipynb shows progress then Submitted · On time; replace with t_answer2.py works", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const t = await seed({ visible: -2, opens: -1, due: 1 });
  await login(page);
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();
  const [qDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("region", { name: "Questions" }).getByRole("button", { name: "Download" }).click(),
  ]);
  expect(qDownload.suggestedFilename()).toBe("t_paper.pdf");
  await expect(page.getByText("You can replace your file until the test ends.")).toHaveCount(0);
  await page.getByLabel(LABEL).setInputFiles(nb("t_answer.ipynb", '{"a":1}'));
  const upload = page.getByRole("button", { name: "Upload" });
  await expect(upload).toBeEnabled({ timeout: 20_000 });
  await upload.click();
  await expect(status(page, "Submitted · On time")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("You can replace your file until the test ends.")).toBeVisible();
  let rows = await submissions(t.id);
  expect(rows).toHaveLength(1);
  expect(rows[0].original_name).toBe("t_answer.ipynb");
  await page.getByLabel(LABEL).setInputFiles(nb("t_answer2.py", "print(2)"));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect.poll(async () => (await submissions(t.id))[0]?.revision, { timeout: 30_000 }).toBe(2);
  rows = await submissions(t.id);
  expect(rows).toHaveLength(1);
  expect(rows[0].original_name).toBe("t_answer2.py");
  await expect(status(page, "Submitted · On time")).toBeVisible();
});

test("an upload after the end time from an open page is refused and the page shows the closed state", async ({ page }) => {
  test.setTimeout(120_000);
  const t = await seed({ visible: -3, opens: -1, due: 1 });
  await login(page);
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload" })).toBeEnabled({ timeout: 20_000 }); // hydrated
  const { error } = await adminClient()
    .from("assignments")
    .update({ due_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", t.id);
  expect(error).toBeNull();
  await page.getByLabel(LABEL).setInputFiles(nb("t_late.ipynb", "late"));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.locator("main [role=alert]")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("This test has closed.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Upload" })).toHaveCount(0);
  expect(await submissions(t.id)).toHaveLength(0);
});

test('finished without a submission: "This test has closed.", status Missed, no form', async ({ page }) => {
  test.setTimeout(90_000);
  const t = await seed({ visible: -5, opens: -3, due: -1 });
  await login(page);
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByRole("heading", { name: t.title })).toBeVisible();
  await expect(page.getByText("This test has closed.")).toBeVisible();
  await expect(status(page, "Missed")).toBeVisible();
  await expect(page.getByLabel(LABEL)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Upload" })).toHaveCount(0);
});

test("finished and marked: Your mark 4/5 with feedback; solution downloads when submitted; the notice when not submitted", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const done = await seed({ visible: -6, opens: -4, due: -2 });
  await adminSeedSubmission(done.id, student.id, {
    submittedAt: at(-3).toISOString(),
    mark: 4,
    markedAt: at(-1).toISOString(),
    feedback: "Well done.",
  });
  await adminSeedSolution(done.id, "t_solution.ipynb");
  const missed = await seed({ visible: -6, opens: -4, due: -2, question: false });
  await adminSeedSolution(missed.id, "t_solution.ipynb");
  await login(page);
  await page.goto(`/tests/${done.id}`);
  await expect(page.locator("#your-mark")).toContainText("4/5");
  await expect(page.locator("#your-mark")).toContainText("Well done.");
  const [sol] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#solution").getByRole("button", { name: "Download solution" }).click(),
  ]);
  expect(sol.suggestedFilename()).toBe("t_solution.ipynb");
  await page.goto(`/tests/${missed.id}`);
  await expect(page.locator("#solution")).toContainText("Your teacher hasn't shared the solution with everyone yet.");
  await expect(page.getByRole("button", { name: "Download solution" })).toHaveCount(0);
});

test("excused: You've been excused from this test. It doesn't count.", async ({ page }) => {
  test.setTimeout(90_000);
  const t = await seed({ visible: -2, opens: -1, due: 1 });
  const { error } = await adminClient()
    .from("assignment_students")
    .update({ excused: true })
    .eq("assignment_id", t.id)
    .eq("student_id", student.id);
  expect(error).toBeNull();
  await login(page);
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByText("You've been excused from this test. It doesn't count.")).toBeVisible();
  await expect(page.getByLabel(LABEL)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Upload" })).toHaveCount(0);
});

test("excused while the test is running: no countdown and no upload warnings, only the excused copy", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  const t = await seed({ visible: -2, opens: -1, due: 5 / 60 }); // 5 minutes left: a clock would warn
  const { error } = await adminClient()
    .from("assignment_students")
    .update({ excused: true })
    .eq("assignment_id", t.id)
    .eq("student_id", student.id);
  expect(error).toBeNull();
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByText("You've been excused from this test. It doesn't count.")).toBeVisible();
  await expect(status(page, "Excused")).toBeVisible();
  await expect(page.getByTestId("test-clock")).toHaveCount(0);
  await expect(page.getByText(/Upload now\./)).toHaveCount(0);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0); // Next's route announcer lives outside main
});

test("instructions are not in the page or its source before the start, and are shown once the test is running", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const secret = `t_instr_${randomBytes(4).toString("hex")}`;
  const upcoming = await seed({ visible: -2, opens: 2, due: 3, instructions: secret });
  const running = await seed({ visible: -2, opens: -1, due: 1, instructions: secret });
  await login(page);
  await page.goto(`/tests/${upcoming.id}`);
  await expect(status(page, "Upcoming")).toBeVisible();
  expect(await page.content()).not.toContain(secret); // includes the inline RSC payload scripts
  const raw = await page.request.get(`/tests/${upcoming.id}`); // what view-source shows (same cookies)
  expect(raw.ok()).toBe(true);
  expect(await raw.text()).not.toContain(secret);
  await page.goto(`/tests/${running.id}`);
  await expect(page.getByText(secret)).toBeVisible();
  expect(await page.content()).toContain(secret);
});

test("a student whose own window starts later sees the test as upcoming with no questions", async ({ page }) => {
  test.setTimeout(90_000);
  const t = await seed({ visible: -2, opens: -1, due: 1 }); // running for the class
  const { error } = await adminClient()
    .from("assignment_students")
    .update({ opens_at_override: at(1).toISOString(), due_at_override: at(2).toISOString() })
    .eq("assignment_id", t.id)
    .eq("student_id", student.id);
  expect(error).toBeNull();
  await login(page);
  await page.goto(`/tests/${t.id}`);
  await expect(page.getByRole("heading", { name: t.title })).toBeVisible();
  await expect(status(page, "Upcoming")).toBeVisible();
  await expect(page.getByText("The questions will appear here when the test starts.")).toBeVisible();
  await expect(page.getByText("t_paper.pdf")).toHaveCount(0);
  await expect(page.getByLabel(LABEL)).toHaveCount(0);
  const signed = await student.client.storage.from("questions").createSignedUrl(t.q!.objectPath, 60);
  expect(signed.error).not.toBeNull();
});

test("/tests/{homework id} and an unassigned test are 404", async ({ page }) => {
  test.setTimeout(90_000);
  const hwTitle = `t_hw_${randomBytes(3).toString("hex")}`;
  trackAssignmentTitle(hwTitle);
  const hwId = await adminSeedAssignment({ title: hwTitle });
  await adminAssign(hwId, student.id);
  const other = await makeTestUser("student");
  const t = await seed({ visible: -2, opens: -1, due: 1 });
  await adminClient().from("assignment_students").delete().eq("assignment_id", t.id).eq("student_id", student.id);
  await adminAssign(t.id, other.id);
  await login(page);
  for (const [id, title] of [
    [hwId, hwTitle],
    [t.id, t.title],
  ]) {
    await page.goto(`/tests/${id}`);
    await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
    await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
  }
});
