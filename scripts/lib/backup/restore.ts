// `npm run restore` (Decisions 3 and 4, §14.4): restores a verified backup zip into codeclass-test.
// Order: gates (project, verifyBackup, migration history) -> reset (empty the buckets, drop the app
// schema objects, auth users and migration history) -> replay every migration (supabase db push) ->
// load data.sql (psql, one transaction, session_replication_role = replica) -> upload every file to its
// original bucket/path -> verify row counts and every file's SHA-256 against the manifest.
// Nothing destructive happens before every gate has passed. Plaintext (the extracted zip) only lives in
// a temp folder removed in `finally`. The connection goes to psql through PG* env vars, never argv.
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { BUCKETS } from "../../../src/lib/maintenance/cleanup";
import { childEnv, makeMasker, parseDbUrl, pgEnv } from "./dump";
import { localPathFor } from "./files";
import type { Manifest } from "./manifest";
import {
  buildLoadPlan,
  checkMigrations,
  checkRestoreTarget,
  countMismatches,
  MIGRATIONS_TABLE_NAME,
  parseRowCounts,
  repoMigrationVersions,
  RESET_SQL,
  rowCountQuery,
  type RestoreTargetEnv,
} from "./restore-plan";
import { resolvePsql, resolveSevenZip } from "./tools";
import { verifyBackup, type VerifyResult } from "./verify";

export const RESTORE_PREFIX = "codeclass-restore-";
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const SUPABASE_CLI = path.join(REPO_ROOT, "node_modules", "supabase", "dist", "supabase.js");
const CONCURRENCY = 4;
const OCTET = "application/octet-stream";

const execFileP = promisify(execFile);
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

type Log = (m: string) => void;
type Env = Record<string, string | undefined>;

function maskerFor(env: { databaseUrl: string; serviceRoleKey: string }, extra: (string | undefined)[] = []) {
  let dbPassword: string | undefined;
  try {
    dbPassword = parseDbUrl(env.databaseUrl).password;
  } catch {
    dbPassword = undefined;
  }
  return makeMasker([env.databaseUrl, dbPassword, env.serviceRoleKey, ...extra]);
}

function adminFor(env: RestoreTargetEnv): SupabaseClient {
  return createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Set on an error thrown after codeclass-test was changed (the project is then partly reset). */
export class PartialRestoreError extends Error {
  readonly projectChanged = true;
}

export const RECOVERY_HINT =
  "codeclass-test is now partly reset; run `npm run restore -- --reset-only --target codeclass-test` then `npm run db:push:test`.";

export type RestoreTools = { psql: string; sevenZip: string; supabaseCli: string };

/** The Supabase CLI's platform binary package (as node_modules/supabase/dist/supabase.js looks it up). */
function supabaseBinaryFound(): boolean {
  const plat = process.platform === "win32" ? "windows" : process.platform;
  const req = createRequire(SUPABASE_CLI);
  for (const suffix of [`${plat}-${os.arch()}`, `${plat}-${os.arch()}-musl`]) {
    try {
      req.resolve(`@supabase/cli-${suffix}/package.json`);
      return true;
    } catch {
      // try the next one
    }
  }
  return false;
}

/**
 * Finds every external tool the restore needs (psql, 7-Zip, the Supabase CLI) BEFORE anything is wiped,
 * so a missing tool can never stop the restore half-way. `toolEnv` overrides the env used to resolve
 * psql / 7z (tests).
 */
export function checkRestoreTools(toolEnv: NodeJS.ProcessEnv = process.env): RestoreTools {
  const psql = resolvePsql(toolEnv);
  const sevenZip = resolveSevenZip(toolEnv);
  if (!existsSync(SUPABASE_CLI) || !supabaseBinaryFound()) {
    throw new Error("The Supabase CLI was not found in node_modules (run npm install).");
  }
  return { psql, sevenZip, supabaseCli: SUPABASE_CLI };
}

/** Runs psql with the SQL on stdin (`-f -`), one transaction, stopping at the first error. */
export async function runPsql(o: {
  databaseUrl: string;
  sql: string;
  extraArgs?: string[];
  mask: (s: string) => string;
  bin?: string;
}): Promise<string> {
  const bin = o.bin ?? resolvePsql();
  const conn = parseDbUrl(o.databaseUrl);
  const args = ["-X", "-q", "-v", "ON_ERROR_STOP=1", "--single-transaction", ...(o.extraArgs ?? []), "-f", "-"];
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: pgEnv(conn, childEnv(process.env)), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => err.push(d));
    child.on("error", (e) => reject(new Error(o.mask(`psql failed: ${e.message}`))));
    child.on("close", (code) => {
      const stderr = Buffer.concat(err).toString("utf8").trim();
      if (code === 0) resolve(Buffer.concat(out).toString("utf8"));
      else reject(new Error(o.mask(`psql failed (exit ${code}): ${stderr.split(/\r?\n/).slice(0, 8).join("\n")}`)));
    });
    child.stdin.on("error", () => undefined); // the close handler reports the failure
    child.stdin.end(o.sql, "utf8");
  });
}

/** Every object path in a bucket, listed recursively with the storage API (works on a half-reset project). */
async function listBucket(admin: SupabaseClient, bucket: string): Promise<string[] | null> {
  const out: string[] = [];
  const stack = [""];
  while (stack.length) {
    const dir = stack.pop()!;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin.storage.from(bucket).list(dir, { limit: 1000, offset });
      if (error) {
        if (/bucket not found/i.test(error.message)) return null;
        throw new Error(`listing ${bucket}/${dir}: ${error.message}`);
      }
      for (const e of data ?? []) {
        const full = dir ? `${dir}/${e.name}` : e.name;
        if (e.id === null) stack.push(full);
        else out.push(full);
      }
      if ((data?.length ?? 0) < 1000) break;
    }
  }
  return out;
}

async function emptyBuckets(admin: SupabaseClient, log: Log): Promise<void> {
  for (const bucket of BUCKETS) {
    const paths = await listBucket(admin, bucket);
    if (paths === null) continue; // replay creates it
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw new Error(`removing objects from ${bucket}: ${error.message}`);
    }
    const left = await listBucket(admin, bucket);
    if (left && left.length) throw new Error(`${bucket} still has ${left.length} object(s) after emptying it.`);
    log(`Emptied bucket ${bucket} (${paths.length} object(s)).`);
  }
}

/** Replays every migration with the Supabase CLI (the same call as scripts/db-push-test.ts), no shell. */
export async function pushMigrations(env: RestoreTargetEnv, log: Log): Promise<void> {
  const mask = maskerFor(env);
  const cli = SUPABASE_CLI;
  try {
    const r = await execFileP(process.execPath, [cli, "db", "push", "--db-url", env.databaseUrl, "--yes"], {
      cwd: REPO_ROOT,
      env: childEnv(process.env),
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      encoding: "utf8",
    });
    const applied = (r.stdout + r.stderr).split(/\r?\n/).filter((l) => /Applying migration/i.test(l)).length;
    log(`Migrations replayed (${applied} applied).`);
  } catch (e) {
    const err = e as Error & { stderr?: string; stdout?: string };
    throw new Error(mask(`supabase db push failed: ${[err.stderr?.trim(), err.stdout?.trim(), err.message].filter(Boolean).join("\n").slice(0, 2000)}`));
  }
}

/** Empties codeclass-test (storage objects, app schema, auth users, migration history). Gate re-checked here. */
export async function resetTestProject(
  envIn: Env | RestoreTargetEnv,
  log: Log = () => undefined,
  deps: { toolEnv?: NodeJS.ProcessEnv; emptyBuckets?: (admin: SupabaseClient, log: Log) => Promise<void> } = {},
): Promise<void> {
  const env = asTarget(envIn);
  const mask = maskerFor(env);
  const say = (m: string) => log(mask(m));
  // Every tool is found before the first object is removed.
  const tools = checkRestoreTools(deps.toolEnv);
  try {
    say("Emptying the storage buckets...");
    await (deps.emptyBuckets ?? emptyBuckets)(adminFor(env), say);
    say("Dropping the app schema, auth users and migration history...");
    await runPsql({ databaseUrl: env.databaseUrl, sql: RESET_SQL, mask, bin: tools.psql });
    say("codeclass-test is empty.");
  } catch (e) {
    throw new PartialRestoreError(mask((e as Error).message));
  }
}

/** Accepts the CLI's env record or an already-checked target; always re-runs the project gate. */
function asTarget(e: Env | RestoreTargetEnv): RestoreTargetEnv {
  const record: Env =
    "databaseUrl" in e && typeof e.databaseUrl === "string"
      ? { NEXT_PUBLIC_SUPABASE_URL: e.supabaseUrl as string, DATABASE_URL: e.databaseUrl, SUPABASE_SERVICE_ROLE_KEY: e.serviceRoleKey as string }
      : (e as Env);
  const t = checkRestoreTarget(record);
  if (!t.ok) throw new Error(t.error);
  return t.value;
}

async function pool<T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const item = items[next++];
      try {
        await fn(item);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  const bad = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (bad) throw bad.reason;
}

export type RestoreSummary = {
  tables: number;
  rows: number;
  authUsers: number;
  files: number;
  bytes: number;
  migrationsNotInBackup: string[];
  rowCounts: Record<string, number>;
};

export type RestoreSteps = {
  /** Finds psql, 7-Zip and the Supabase CLI; throws when one is missing. Runs before anything else. */
  preflight: () => RestoreTools;
  verify: (zipPath: string, password: string) => Promise<VerifyResult>;
  reset: (env: RestoreTargetEnv, log: Log) => Promise<void>;
  push: (env: RestoreTargetEnv, log: Log) => Promise<void>;
};

const defaultSteps: RestoreSteps = {
  preflight: () => checkRestoreTools(),
  verify: (z, p) => verifyBackup(z, p),
  reset: (env, log) => resetTestProject(env, log),
  push: (env, log) => pushMigrations(env, log),
};

/**
 * Restores `zipPath` into codeclass-test. The caller has already asked for confirmation; this function
 * re-checks the project gate, and refuses before touching anything when the zip fails verifyBackup or its
 * migration history is ahead of the code.
 */
export async function runRestore(o: {
  env: Env | RestoreTargetEnv;
  zipPath: string;
  password: string;
  log?: Log;
  steps?: Partial<RestoreSteps>;
}): Promise<RestoreSummary> {
  const env = asTarget(o.env);
  const steps = { ...defaultSteps, ...o.steps };
  const mask = maskerFor(env, [o.password]);
  const log = (m: string) => o.log?.(mask(m));
  if (!o.password) throw new Error("The zip password is required.");

  let tools: RestoreTools;
  try {
    tools = steps.preflight();
  } catch (e) {
    throw new Error(mask(`Refusing, nothing was changed: ${(e as Error).message}`));
  }

  const v = await steps.verify(o.zipPath, o.password);
  if (!v.ok) throw new Error(mask(`Refusing: the backup failed verification, nothing was changed: ${v.reason}`));
  log(v.summary);

  let temp = "";
  let changed = false;
  try {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), RESTORE_PREFIX));
    const dir = path.join(temp, "content");
    try {
      await execFileP(tools.sevenZip, ["x", `-p${o.password}`, "-y", "-bso0", "-bsp0", `-o${dir}`, o.zipPath], {
        env: childEnv(process.env),
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch {
      throw new Error("The zip would not extract with the password.");
    }
    const manifest = JSON.parse(await fs.readFile(path.join(dir, "manifest.json"), "utf8")) as Manifest;
    const plan = buildLoadPlan(await fs.readFile(path.join(dir, "data.sql"), "utf8"));
    const mig = checkMigrations(plan.migrationVersions, repoMigrationVersions(await fs.readdir(MIGRATIONS_DIR)));
    if (!mig.ok) throw new Error(`Refusing, nothing was changed: ${mig.error}`);
    if (mig.value.notInBackup.length) log(`Note: ${mig.value.notInBackup.length} migration(s) are newer than the backup; the data is loaded into the current schema.`);
    // Every file must be readable before anything is wiped.
    for (const f of manifest.files) await fs.access(localPathFor(dir, f.bucket, f.path));

    log(`Restoring the backup of ${manifest.projectRef} taken ${manifest.createdAt} into codeclass-test.`);
    changed = true;
    await steps.reset(env, log);
    log("Replaying all migrations...");
    await steps.push(env, log);

    log("Loading data.sql...");
    await runPsql({ databaseUrl: env.databaseUrl, sql: plan.sql, mask, bin: tools.psql });

    log(`Uploading ${manifest.files.length} file(s)...`);
    const admin = adminFor(env);
    await pool(manifest.files, async (f) => {
      const bytes = await fs.readFile(localPathFor(dir, f.bucket, f.path));
      const { error } = await admin.storage.from(f.bucket).upload(f.path, bytes, { contentType: OCTET, upsert: false });
      if (error) throw new Error(`uploading ${f.bucket}/${f.path}: ${error.message}`);
    });

    log("Checking row counts and files against the manifest...");
    const tables = Object.keys(manifest.rowCounts).filter((t) => t !== MIGRATIONS_TABLE_NAME);
    const actual = parseRowCounts(await runPsql({ databaseUrl: env.databaseUrl, sql: rowCountQuery(tables), extraArgs: ["-A", "-t"], mask, bin: tools.psql }));
    const mismatches = countMismatches(manifest.rowCounts, actual);
    if (mismatches.length) throw new Error(`Row counts differ after the restore: ${mismatches.slice(0, 5).join("; ")}.`);

    const problems: string[] = [];
    await pool(manifest.files, async (f) => {
      const { data, error } = await admin.storage.from(f.bucket).download(f.path);
      if (error || !data) {
        problems.push(`${f.bucket}/${f.path}: ${error?.message ?? "no data"}`);
        return;
      }
      const b = new Uint8Array(await data.arrayBuffer());
      if (b.length !== f.bytes || sha256(b) !== f.sha256) problems.push(`${f.bucket}/${f.path}: content differs`);
    });
    if (problems.length) throw new Error(`${problems.length} file(s) differ after the restore: ${problems.slice(0, 5).join("; ")}.`);

    const summary: RestoreSummary = {
      tables: tables.length,
      rows: tables.reduce((n, t) => n + (actual[t] ?? 0), 0),
      authUsers: actual["auth.users"] ?? 0,
      files: manifest.files.length,
      bytes: manifest.files.reduce((n, f) => n + f.bytes, 0),
      migrationsNotInBackup: mig.value.notInBackup,
      rowCounts: actual,
    };
    log(`Restore verified: ${summary.tables} tables, ${summary.rows} rows (${summary.authUsers} auth users), ${summary.files} files (${summary.bytes} bytes), every SHA-256 matches.`);
    return summary;
  } catch (e) {
    const msg = mask((e as Error).message);
    throw changed ? new PartialRestoreError(msg) : new Error(msg);
  } finally {
    if (temp) {
      await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 }).catch((e: Error) => {
        log(`Could not remove the restore folder ${temp} (it holds the decrypted backup; delete it by hand): ${e.message}`);
      });
    }
  }
}
