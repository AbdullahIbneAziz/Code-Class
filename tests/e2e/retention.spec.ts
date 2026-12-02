import { test, expect } from "@playwright/test";
import { adminClient, makeTestUser } from "../api/helpers";
import { cleanupAfterAll, expectPath, loginVia } from "./helpers";

cleanupAfterAll();

const admin = adminClient();
const MONTH_MS = 31 * 24 * 3_600_000;

async function profileOf(id: string) {
  const { data } = await admin.from("profiles").select("is_active, deactivated_at").eq("id", id).single();
  return data!;
}

test("the teacher deactivates, sees the date, and deletes with a typed username", async ({ page }) => {
  const teacher = await makeTestUser("teacher");
  const student = await makeTestUser("student", { displayName: "t_Delete Kid" });
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");

  const row = page.getByRole("article", { name: new RegExp(student.username) });
  // Active rows have no Delete button.
  await expect(row.getByRole("button", { name: "Delete…" })).toHaveCount(0);
  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Confirm deactivate" }).click();
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();
  await expect(row.locator("time")).toHaveCount(1); // Deactivated on
  expect((await profileOf(student.id)).deactivated_at).not.toBeNull();
  await expect(row.getByText("Due for deletion")).toHaveCount(0);

  await row.getByRole("button", { name: "Delete…" }).click();
  await expect(
    row.getByText(
      "This permanently erases t_Delete Kid's login, work, marks, feedback and files. It can't be undone. Weekly backups keep a copy for up to 3 months.",
    ),
  ).toBeVisible();

  // Wrong username keeps the panel open and deletes nothing.
  await row.getByLabel(`Type ${student.username} to confirm`).fill("someone_else");
  await row.getByRole("button", { name: "Delete permanently" }).click();
  await expect(row.getByRole("alert")).toHaveText("The username doesn't match.");
  await expect(row.getByRole("button", { name: "Delete permanently" })).toBeVisible();
  expect((await admin.from("profiles").select("id").eq("id", student.id)).data).toHaveLength(1);

  await row.getByLabel(`Type ${student.username} to confirm`).fill(student.username);
  await row.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText(`${student.username} was deleted.`)).toBeVisible();
  await expect(page.getByRole("article", { name: new RegExp(student.username) })).toHaveCount(0);
  expect((await admin.from("profiles").select("id").eq("id", student.id)).data).toEqual([]);
});

test("a student deactivated 12+ months ago is flagged and counted on the dashboard", async ({ page }) => {
  const teacher = await makeTestUser("teacher");
  const student = await makeTestUser("student", { isActive: false });
  const recent = await makeTestUser("student", { isActive: false });
  const nowMs = new Date().getTime();
  const { error } = await admin
    .from("profiles")
    .update({ deactivated_at: new Date(nowMs - 13 * MONTH_MS).toISOString() })
    .eq("id", student.id);
  expect(error).toBeNull();
  const { error: e2 } = await admin
    .from("profiles")
    .update({ deactivated_at: new Date(nowMs - 1 * MONTH_MS).toISOString() })
    .eq("id", recent.id);
  expect(e2).toBeNull();

  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await expect(page.getByTestId("due-notice")).toHaveText(/\d+ students? due for deletion\. See Students\./);

  await page.goto("/teacher/students");
  await expect(page.getByRole("article", { name: new RegExp(student.username) }).getByText("Due for deletion")).toBeVisible();
  await expect(page.getByRole("article", { name: new RegExp(recent.username) }).getByText("Due for deletion")).toHaveCount(0);
});

test("reactivating clears the date and re-deactivating restarts the 12 months", async ({ page }) => {
  const teacher = await makeTestUser("teacher");
  const student = await makeTestUser("student");
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");
  const row = page.getByRole("article", { name: new RegExp(student.username) });

  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Confirm deactivate" }).click();
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();
  const { error } = await admin
    .from("profiles")
    .update({ deactivated_at: new Date(new Date().getTime() - 13 * MONTH_MS).toISOString() })
    .eq("id", student.id);
  expect(error).toBeNull();
  await page.reload();
  await expect(row.getByText("Due for deletion")).toBeVisible();

  await row.getByRole("button", { name: "Reactivate" }).click();
  await expect(row.getByRole("button", { name: "Deactivate" })).toBeVisible();
  await expect(row.getByText("Due for deletion")).toHaveCount(0);
  expect((await profileOf(student.id)).deactivated_at).toBeNull();

  const before = new Date().getTime();
  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Confirm deactivate" }).click();
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();
  const p = await profileOf(student.id);
  expect(new Date(p.deactivated_at!).getTime()).toBeGreaterThanOrEqual(before - 1000);
  await page.reload();
  await expect(row.getByText("Due for deletion")).toHaveCount(0);
});
