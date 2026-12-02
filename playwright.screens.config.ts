import { defineConfig } from "@playwright/test";
import { loadTestEnv } from "./tests/env";

// Screenshots always use the TEST project (.env.test.local), never the live site: a stray BASE_URL is dropped
// so loadTestEnv() cannot switch to .env.local.
delete process.env.BASE_URL;
loadTestEnv();

// Own port: not the developer's `npm run dev` (3000) and not the e2e server (3100).
const PORT = 3200;

export default defineConfig({
  workers: 1,
  testDir: "./tests/screens",
  outputDir: "./test-results/screens",
  reporter: [["list"]],
  timeout: 240_000,
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: "light", use: { viewport: { width: 1280, height: 900 }, colorScheme: "light" } },
    { name: "dark", use: { viewport: { width: 1280, height: 900 }, colorScheme: "dark" } },
    { name: "phone", use: { viewport: { width: 360, height: 740 }, colorScheme: "light", isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      NEXT_PUBLIC_LOGIN_EMAIL_DOMAIN: process.env.NEXT_PUBLIC_LOGIN_EMAIL_DOMAIN ?? "",
    },
    timeout: 120_000,
  },
});
