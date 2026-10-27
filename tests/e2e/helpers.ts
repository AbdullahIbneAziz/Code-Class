import { expect, test, type Page } from "@playwright/test";
import { cleanupTestUsers } from "../api/helpers";

export async function loginVia(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

export async function expectPath(page: Page, path: string) {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe(path);
}

/** Registers the shared afterAll cleanup with a 120 s budget (the remote test project is slow). */
export function cleanupAfterAll(): void {
  test.afterAll(async () => {
    test.setTimeout(120_000);
    await cleanupTestUsers();
  });
}
