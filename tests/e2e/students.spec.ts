import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { adminClient, cleanupTestUsers, makeTestUser } from "../api/helpers";
import { expectPath, loginVia } from "./helpers";

let createdId: string | undefined;

test.afterAll(async () => {
  test.setTimeout(120_000);
  if (createdId) await adminClient().auth.admin.deleteUser(createdId);
  await cleanupTestUsers();
});

test("teacher adds a student, sees the temp password once, and the student can log in", async ({ page, browser }) => {
  const teacher = await makeTestUser("teacher");
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");

  const username = `t_e2e_${randomBytes(3).toString("hex")}`;
  const temp = `Temp-${randomBytes(4).toString("hex")}`;
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Display name").fill("E2E Student");
  await page.getByLabel("Temporary password").fill(temp);
  await page.getByRole("button", { name: "Add student" }).click();

  await expect(page.getByTestId("temp-password")).toHaveText(temp);
  await expect(page.getByText("SHOWN ONCE")).toBeVisible();
  await expect(page.getByText("E2E Student's account is ready")).toBeVisible();
  await expect(page.getByText("You won't see this password again. E2E Student picks a new one at first login.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(page.getByRole("article", { name: new RegExp(username) })).toBeVisible();

  const { data } = await adminClient().from("profiles").select("id").eq("username", username).single();
  createdId = data!.id;

  // Shown once: gone after a reload.
  await page.reload();
  await expect(page.getByTestId("temp-password")).toHaveCount(0);

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await loginVia(p2, username, temp);
  await expectPath(p2, "/account/new-password");
  await ctx.close();

  // Deactivate needs an inline confirmation; Cancel backs out.
  const row = page.getByRole("article", { name: new RegExp(username) });
  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Cancel" }).click();
  await expect(row.getByRole("button", { name: "Deactivate" })).toBeVisible();
  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Confirm deactivate" }).click();
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();

  // Reactivating must not leave the deactivate confirmation armed.
  await row.getByRole("button", { name: "Reactivate" }).click();
  await expect(row.getByRole("button", { name: "Deactivate" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Confirm deactivate" })).toHaveCount(0);
});

test("a refused add-student keeps what was typed", async ({ page }) => {
  const teacher = await makeTestUser("teacher");
  await loginVia(page, teacher.username, teacher.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/students");
  await page.getByLabel("Username").fill("t_bad!");
  await page.getByLabel("Display name").fill("Kept Name");
  await page.getByLabel("Temporary password").fill("Kept-password-1");
  await page.getByRole("button", { name: "Add student" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Usernames must be" })).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveValue("t_bad!");
  await expect(page.getByLabel("Display name")).toHaveValue("Kept Name");
  await expect(page.getByLabel("Temporary password")).toHaveValue("Kept-password-1");
});
