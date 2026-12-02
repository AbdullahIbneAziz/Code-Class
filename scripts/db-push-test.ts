import { spawnSync } from "node:child_process";
import path from "node:path";
import { loadTestEnv } from "../tests/env";

// Pushes migrations to the TEST database (.env.test.local). Refuses the live project.
loadTestEnv();
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("DATABASE_URL is not set in .env.test.local");
  process.exit(1);
}

// Run the Supabase CLI's JS with node directly: no shell, so the URL is never parsed by cmd.exe.
const cli = path.join(process.cwd(), "node_modules", "supabase", "dist", "supabase.js");
const res = spawnSync(process.execPath, [cli, "db", "push", "--db-url", dbUrl, ...process.argv.slice(2)], {
  encoding: "utf8",
  windowsHide: true,
});

// Never echo the connection string.
const mask = (s: string) => s.split(dbUrl).join("***");
process.stdout.write(mask(res.stdout ?? ""));
process.stderr.write(mask(res.stderr ?? ""));
process.exit(res.status ?? 1);
