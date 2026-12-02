/** `npm run screens -- <kit|student|teacher|all>`: screenshots of the pages in a group (test project only). */
import { spawnSync } from "node:child_process";

const group = process.argv[2] ?? "all";
if (!["kit", "student", "teacher", "all"].includes(group)) {
  console.error("Usage: npm run screens -- <kit|student|teacher|all>");
  process.exit(1);
}
const r = spawnSync("npx", ["playwright", "test", "-c", "playwright.screens.config.ts"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, SCREENS_GROUP: group },
});
process.exit(r.status ?? 1);
