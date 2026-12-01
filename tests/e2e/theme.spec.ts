import { test, expect } from "@playwright/test";

test("the page declares color-scheme light dark", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /width=device-width/);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /initial-scale=1/);
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light dark");
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(scheme).toBe("light dark");
});
