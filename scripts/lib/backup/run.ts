// One backup run (Decision 1): data.sql + files/ + manifest.json + migrations/ + project-settings.md,
// zipped with AES-256 into outDir as codeclass-backup-YYYY-MM-DD.zip (UK date; -2, -3 on a second run).
// Plaintext is only ever in a temp staging folder, deleted in `finally` even when the run fails.
// The target is whatever `env` says: the live-only gate lives in scripts/backup.ts (Ruling G1).
// Verification, "Last backup" and retention are in verify.ts / finish.ts (Task 3).
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import type { BackupEnv } from "./config";
import { childEnv, makeMasker, parseDbUrl, runPgDump } from "./dump";
import { downloadAllFiles } from "./files";
import { buildManifest, countCopyRows, projectRefFromUrl, type Manifest } from "./manifest";
import { freeBackupName } from "./retention";
import { resolvePgDump, resolveSevenZip } from "./tools";
import { zipFolder } from "./zip";

export type { BackupEnv } from "./config";

export const STAGING_PREFIX = "codeclass-backup-staging-";
const STALE_STAGING_MS = 6 * 3_600_000;
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

const execFileP = promisify(execFile);
const exec = async (bin: string, args: string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string }) => {
  const r = await execFileP(bin, args, { ...opts, env: opts.env ?? childEnv(process.env), windowsHide: true, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });
  return { stdout: r.stdout, stderr: r.stderr };
};

const STALE_PREFIXES = [STAGING_PREFIX, "codeclass-backup-verify-", "codeclass-restore-"];

/** Removes staging/verify/restore temp folders a killed run left behind. Only those older than 6 h go, so a
 * running job (its folder is created after this sweep and is minutes old) is never touched. */
async function removeStaleStaging(log: (m: string) => void): Promise<void> {
  const tmp = os.tmpdir();
  for (const name of await fs.readdir(tmp).catch(() => [] as string[])) {
    if (!STALE_PREFIXES.some((p) => name.startsWith(p))) continue;
    const full = path.join(tmp, name);
    const st = await fs.stat(full).catch(() => null);
    if (st && Date.now() - st.mtimeMs > STALE_STAGING_MS) {
      await fs.rm(full, { recursive: true, force: true });
      log(`Removed a leftover temp folder from an interrupted run.`);
    }
  }
}

async function copyDir(from: string, to: string, filter: (name: string) => boolean): Promise<void> {
  await fs.mkdir(to, { recursive: true });
  for (const name of await fs.readdir(from)) if (filter(name)) await fs.copyFile(path.join(from, name), path.join(to, name));
}

/**
 * Copies the zip into outDir under a free name: first as <name>.partial, then renamed, so a half-copied
 * zip never carries a backup name (retention and verification only look at codeclass-backup-*.zip).
 */
async function placeZip(zip: string, outDir: string, now: Date): Promise<string> {
  const exists = (p: string) => fs.stat(p).then(() => true, () => false);
  const dest = path.join(outDir, freeBackupName(now, await fs.readdir(outDir)));
  const partial = `${dest}.partial`;
  try {
    await fs.copyFile(zip, partial);
    if (await exists(dest)) throw new Error(`${path.basename(dest)} appeared while copying; run the backup again.`);
    await fs.rename(partial, dest);
    return dest;
  } finally {
    await fs.rm(partial, { force: true });
  }
}

export async function runBackup(opts: {
  env: BackupEnv;
  now: Date;
  outDir: string;
  password: string;
  log?: (msg: string) => void;
}): Promise<{ zipPath: string; manifest: Manifest }> {
  const { env, now, outDir, password } = opts;
  if (!password) throw new Error("A zip password is required.");
  const dbPassword = (() => {
    try {
      return parseDbUrl(env.databaseUrl).password;
    } catch {
      return undefined;
    }
  })();
  const mask = makeMasker([env.databaseUrl, dbPassword, env.serviceRoleKey, password]);
  const log = (m: string) => opts.log?.(mask(m));

  const projectRef = projectRefFromUrl(env.supabaseUrl);
  if (!env.databaseUrl.includes(projectRef)) {
    throw new Error("DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL point at different projects.");
  }
  const outStat = await fs.stat(outDir).catch(() => null);
  if (!outStat?.isDirectory()) throw new Error("The backup folder does not exist (check BACKUP_DIR).");

  const pgDump = resolvePgDump();
  const sevenZip = resolveSevenZip();
  await removeStaleStaging(log);

  const temp = await fs.mkdtemp(path.join(os.tmpdir(), STAGING_PREFIX));
  try {
    const staging = path.join(temp, "content");
    await fs.mkdir(staging);

    log("Dumping the database (pg_dump)...");
    const dataFile = path.join(staging, "data.sql");
    await runPgDump({ bin: pgDump, databaseUrl: env.databaseUrl, outFile: dataFile, exec, log, extraSecrets: [env.serviceRoleKey, password] });
    const sql = await fs.readFile(dataFile, "utf8");
    const rowCounts = countCopyRows(sql);
    if (!("auth.users" in rowCounts)) throw new Error("data.sql has no auth.users section.");
    if (!Object.keys(rowCounts).some((t) => t.startsWith("public."))) throw new Error("data.sql has no public tables.");

    log("Downloading stored files...");
    const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { files, skipped } = await downloadAllFiles(admin, staging, log);

    await copyDir(path.join(REPO_ROOT, "supabase", "migrations"), path.join(staging, "migrations"), (n) => n.endsWith(".sql"));
    await fs.copyFile(path.join(REPO_ROOT, "supabase", "project-settings.md"), path.join(staging, "project-settings.md"));

    const manifest = buildManifest({ createdAt: now, projectRef, rowCounts, files, skipped });
    await fs.writeFile(path.join(staging, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    log("Encrypting (7-Zip, AES-256)...");
    const zip = path.join(temp, "backup.zip");
    await zipFolder({ bin: sevenZip, srcDir: staging, zipPath: zip, password, exec: (b, a, o) => exec(b, a, o) });

    const zipPath = await placeZip(zip, outDir, now);
    log(`Saved ${path.basename(zipPath)}: ${Object.keys(rowCounts).length} tables, ${files.length} files${skipped.length ? `, ${skipped.length} skipped` : ""}.`);
    return { zipPath, manifest };
  } catch (e) {
    throw new Error(mask((e as Error).message));
  } finally {
    try {
      await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
    } catch (e) {
      // Never replace the run's own error (or hide a success) because plaintext could not be removed.
      log(`Could not remove the staging folder ${temp}: ${(e as Error).message}`);
    }
  }
}
