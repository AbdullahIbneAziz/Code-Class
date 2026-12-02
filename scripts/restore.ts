// npm run restore -- --zip <backup.zip> --target codeclass-test [--yes]
// npm run restore -- --reset-only --target codeclass-test [--yes]   (then: npm run db:push:test)
//
// WIPES the codeclass-test project and restores a backup into it (Decisions 3 and 4, §14.4). The target
// always comes from .env.test.local (never .env.local). Gates, in order: the project is not the live ref
// and is codeclass-test; --target codeclass-test; typed RESTORE (or --yes); the zip passes verifyBackup and
// its migrations are known to this code. The zip password is BACKUP_PASSWORD from the environment, or
// else only that one key read from .env.local. Never prints URLs, keys or passwords.
import { parse } from "dotenv";
import { backupPasswordProblem } from "./lib/backup/env-password";
import { existsSync, readFileSync } from "node:fs";
import readline from "node:readline/promises";
import { CONFIRM_WORD, parseRestoreArgs, restoreGate } from "./lib/backup/restore-plan";
import { PartialRestoreError, RECOVERY_HINT, resetTestProject, runRestore } from "./lib/backup/restore";

const ENV_FILE = ".env.test.local";

async function ask(question: string): Promise<string | null> {
  if (!process.stdin.isTTY) return null;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

function zipPassword(): string | undefined {
  if (process.env.BACKUP_PASSWORD) return process.env.BACKUP_PASSWORD;
  if (!existsSync(".env.local")) return undefined;
  const text = readFileSync(".env.local", "utf8");
  const problem = backupPasswordProblem(text);
  if (problem) throw new Error(problem);
  return parse(text).BACKUP_PASSWORD || undefined; // only this key; nothing else is loaded
}

async function main() {
  const parsed = parseRestoreArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error);
    process.exit(1);
  }
  const args = parsed.value;
  if (!existsSync(ENV_FILE)) {
    console.error(`${ENV_FILE} not found (run from the project folder).`);
    process.exit(1);
  }
  const fileEnv = parse(readFileSync(ENV_FILE));
  // The project gate runs on the file's values before anything else is loaded or asked.
  const preflight = restoreGate({ args: { ...args, yes: true }, env: fileEnv, answer: null });
  if (!preflight.ok) {
    console.error(preflight.error);
    process.exit(1);
  }
  const what = args.resetOnly ? "DELETE every user, row and file in codeclass-test" : "DELETE everything in codeclass-test and replace it with the backup";
  const answer = args.yes ? null : await ask(`This will ${what}. Type ${CONFIRM_WORD} to continue: `);
  const gate = restoreGate({ args, env: fileEnv, answer });
  if (!gate.ok) {
    console.error(gate.error);
    process.exit(1);
  }
  const log = (m: string) => console.log(m);

  if (args.resetOnly) {
    await resetTestProject(gate.value, log);
    console.log("Reset done. Now run: npm run db:push:test");
    return;
  }
  const password = zipPassword();
  if (!password) {
    console.error("BACKUP_PASSWORD is not set (environment or .env.local).");
    process.exit(1);
  }
  const s = await runRestore({ env: gate.value, zipPath: args.zip!, password, log });
  console.log(`Restore complete: ${s.tables} tables, ${s.rows} rows, ${s.authUsers} auth users, ${s.files} files.`);
}

main().catch((e) => {
  console.error(`Restore FAILED: ${e instanceof Error ? e.message : "unknown error"}`);
  if (e instanceof PartialRestoreError) console.error(RECOVERY_HINT);
  process.exit(1);
});
