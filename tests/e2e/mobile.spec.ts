import { test, expect, type Page } from "@playwright/test";
import { makeTestUser } from "../api/helpers";
import { cleanupAfterAll, loginVia } from "./helpers";

test.use({ viewport: { width: 360, height: 740 } });
cleanupAfterAll();

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function expectNavTouchable(page: Page, count: number) {
  const links = page.getByRole("navigation", { name: "Main" }).getByRole("link");
  await expect(links).toHaveCount(count);
  for (let i = 0; i < count; i++) {
    const box = await links.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }
  // wrapped: not all links share one row
  const tops = new Set<number>();
  for (let i = 0; i < count; i++) tops.add(Math.round((await links.nth(i).boundingBox())!.y));
  expect(tops.size).toBeGreaterThan(1);
  expect(await noSidewaysScroll(page)).toBe(true);
}

test("teacher nav wraps and every link is at least 40 px tall", async ({ page }) => {
  const u = await makeTestUser("teacher");
  await loginVia(page, u.username, u.password);
  await page.waitForURL("**/teacher");
  await expectNavTouchable(page, 6);
});

test("student nav wraps", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expectNavTouchable(page, 5);
});

test("the header fits with a 60-character display name", async ({ page }) => {
  const u = await makeTestUser("student", { displayName: "N".repeat(60) });
  await loginVia(page, u.username, u.password);
  await expect(page.getByRole("link", { name: "My account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  const vw = page.viewportSize()!.width;
  for (const el of [page.getByRole("link", { name: "My account" }), page.getByRole("button", { name: "Sign out" })]) {
    const box = (await el.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    expect(box.height).toBeGreaterThanOrEqual(40);
  }
});

test("the dashboard and student home have no horizontal overflow", async ({ page }) => {
  const s = await makeTestUser("student");
  await loginVia(page, s.username, s.password);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  await page.context().clearCookies();
  const t = await makeTestUser("teacher");
  await loginVia(page, t.username, t.password);
  await page.waitForURL("**/teacher");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});
