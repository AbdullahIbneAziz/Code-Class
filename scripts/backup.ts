// npm run backup: encrypted backup of the LIVE project into BACKUP_DIR (Decisions 1 and 3).
// Refuses unless .env.local points at the live project ref. Never prints the URL, keys or passwords.
import { config } from "dotenv";
import { existsSync } from "node:fs";
import { backupCliConfig } from "./lib/backup/config";
import { runBackup } from "./lib/backup/run";

async function main() {
  if (!existsSync(".env.local")) {
    console.error(".env.local not found (run from the project folder).");
    process.exit(1);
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
}

main().catch((e) => {
  // runBackup masks its messages; anything else is reduced to its message text.
  console.error(`Backup FAILED: ${e instanceof Error ? e.message : "unknown error"}`);
  process.exit(1);
});
