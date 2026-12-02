// npm run backup: encrypted backup of the LIVE project into BACKUP_DIR (Decisions 1 and 3).
// Refuses unless .env.local points at the live project ref. Never prints the URL, keys or passwords.
import { config } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { backupPasswordProblem } from "./lib/backup/env-password";
import { backupCliConfig } from "./lib/backup/config";
import { createClient } from "@supabase/supabase-js";
import { finishBackup, markBackupDone } from "./lib/backup/finish";
import { runBackup } from "./lib/backup/run";

async function main() {
  if (!existsSync(".env.local")) {
    console.error(".env.local not found (run from the project folder).");
    process.exit(1);
  }
  if (!process.env.BACKUP_PASSWORD) {
    const problem = backupPasswordProblem(readFileSync(".env.local", "utf8"));
    if (problem) {
      console.error(problem);
      process.exit(1);
    }
  }
  config({ path: ".env.local", quiet: true });
  const r = backupCliConfig(process.env);
  if (!r.ok) {
    console.error(r.error);
    process.exit(1);
  }
  const { env, outDir, password } = r.config;
  const started = new Date();
  console.log(`Backup of project ${env.projectRef} started ${started.toISOString()}`);
  const { zipPath } = await runBackup({ env, now: started, outDir, password, log: (m) => console.log(m) });
  console.log(`Backup written: ${zipPath}`);
  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const done = await finishBackup({
    zipPath,
    password,
    outDir,
    markBackupDone: () => markBackupDone(admin, new Date()),
    log: (m) => console.log(m),
  });
  if (!done.ok) {
    console.error(`Backup FAILED: ${done.reason}`);
    process.exit(1);
  }
  console.log(done.summary);
  console.log(`Last backup recorded. Removed ${done.deleted.length} old backup(s).`);
}

main().catch((e) => {
  // runBackup masks its messages; anything else is reduced to its message text.
  console.error(`Backup FAILED: ${e instanceof Error ? e.message : "unknown error"}`);
  process.exit(1);
});
