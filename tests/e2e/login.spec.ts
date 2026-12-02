import { test, expect } from "@playwright/test";
import { cleanupTestUsers, makeTestUser } from "../api/helpers";
import { expectPath, loginVia } from "./helpers";

const GENERIC = "Username or password is incorrect";

test.afterAll(async () => {
  test.setTimeout(120_000);
  await cleanupTestUsers();
});

test("student logs in with username and lands on home showing the greeting", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
  await expect(page.getByRole("heading", { name: /^Hi Test student/ })).toBeVisible();
});

test("username with capitals and spaces works", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, ` ${u.username.toUpperCase()} `, u.password);
  await expectPath(page, "/");
  await expect(page.getByRole("heading", { name: /^Hi Test student/ })).toBeVisible();
});

test("wrong password shows the generic message", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, "definitely-wrong");
  const alert = page.getByRole("alert").filter({ hasText: GENERIC });
  await expect(alert).toBeVisible();
  await expect(alert).toHaveCSS("background-color", "rgb(252, 227, 232)");
  await expectPath(page, "/login");
});

test("unknown username shows the same generic message", async ({ page }) => {
  await loginVia(page, "t_nobody_zzz", "whatever-pass");
  await expect(page.getByText(GENERIC, { exact: true })).toBeVisible();
});

test("page has no sign-up or forgot-password link", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByText("Message your teacher on WhatsApp.", { exact: false })).toBeVisible();
  await expect(page.getByText("There's no sign-up. Accounts are made by your teacher.")).toBeVisible();
  await expect(page.getByText(/sign up/i)).toHaveCount(0);
});

test("login page carries security headers", async ({ page }) => {
  const res = await page.goto("/login");
  const h = res!.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toBe("frame-ancestors 'none'");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("teacher header marks Dashboard as the current page and keeps account and sign out", async ({ page }) => {
  const u = await makeTestUser("teacher");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/teacher");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Students" })).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByText("TEACHER", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "My account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto("/teacher/students");
  await expect(nav.getByRole("link", { name: "Students" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Dashboard", exact: true })).not.toHaveAttribute("aria-current", "page");
});

test("student header marks Homework as the current page and keeps account and sign out", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto("/homework");
  await expect(nav.getByRole("link", { name: "Homework", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Home", exact: true })).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "My account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("the account page header has Back and Sign out", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("sign out returns to /login and / redirects to /login again", async ({ page }) => {
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expectPath(page, "/login");
  await page.goto("/");
  await expectPath(page, "/login");
});

test("pages have their own tab title", async ({ page }) => {
  await page.goto("/login");
  await expect(page).toHaveTitle("Log in · CodeClass");
  const u = await makeTestUser("student");
  await loginVia(page, u.username, u.password);
  await expectPath(page, "/");
  await expect(page).toHaveTitle("Home · CodeClass");
});
