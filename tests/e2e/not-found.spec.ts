import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { makeTestUser } from "../api/helpers";
import { cleanupAfterAll, expectPath, loginVia } from "./helpers";

cleanupAfterAll();

test("a student opening a homework that does not exist gets a friendly page with a way home", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
  await page.goto(`/homework/${randomUUID()}`);
  await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expectPath(page, "/");
});

test("a teacher opening an unknown teacher page gets a friendly page with a way home", async ({ page }) => {
  const u = await makeTestUser("teacher");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/teacher");
  await page.goto("/teacher/does-not-exist");
  await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/(teacher)?$/); // the teacher's home redirect may add /teacher
});
