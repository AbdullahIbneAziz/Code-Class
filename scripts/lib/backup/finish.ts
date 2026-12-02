// After runBackup: verify, then (only on success) mark the backup done and apply retention.
// Review Focus 1/2: a failed verification marks nothing and deletes nothing.
import fs from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeMasker } from "./dump";
import { retentionToDelete } from "./retention";
import { verifyBackup, type VerifyResult } from "./verify";

export const LAST_BACKUP_KEY = "last_backup_at";
export const KEEP_BACKUPS = 12;

/** Writes app_meta.last_backup_at (ISO) with the admin client, as clean-up writes last_cleanup_at. */
export async function markBackupDone(admin: SupabaseClient, now: Date): Promise<void> {
  const { error } = await admin.from("app_meta").upsert({ key: LAST_BACKUP_KEY, value: now.toISOString() }, { onConflict: "key" });
  if (error) throw new Error(`could not write ${LAST_BACKUP_KEY}: ${error.message}`);
}

export async function finishBackup(o: {
  zipPath: string;
  password: string;
  outDir: string;
  markBackupDone: () => Promise<void>;
  keep?: number;
  verify?: (zipPath: string, password: string, opts?: { log?: (m: string) => void }) => Promise<VerifyResult>;
  log?: (m: string) => void;
}): Promise<{ ok: true; summary: string; deleted: string[] } | { ok: false; reason: string }> {
  const mask = makeMasker([o.password]);
  const log = (m: string) => o.log?.(mask(m));
  const v = await (o.verify ?? verifyBackup)(o.zipPath, o.password, { log });
  if (!v.ok) {
    // Set the zip aside so retention (codeclass-backup-YYYY-MM-DD[-N].zip only) never counts it.
    const failed = o.zipPath.replace(/\.zip$/i, ".failed.zip");
    try {
      await fs.rename(o.zipPath, failed);
      log(`Kept the failed backup for diagnosis as ${path.basename(failed)}.`);
    } catch (e) {
      log(`Could not rename the failed backup: ${(e as Error).message}`);
    }
    return { ok: false, reason: `Verification failed, nothing was marked done and no old backups were removed: ${v.reason}` };
  }
  try {
    await o.markBackupDone();
  } catch (e) {
    return { ok: false, reason: `Verified, but the last-backup time could not be recorded (old backups kept): ${(e as Error).message}` };
  }
  const deleted: string[] = [];
  let toDelete: string[] = [];
  try {
    toDelete = retentionToDelete(await fs.readdir(o.outDir), o.keep ?? KEEP_BACKUPS);
  } catch (e) {
    log(`Backup verified and recorded, but retention was skipped (could not list the folder): ${(e as Error).message}`);
  }
  for (const name of toDelete) {
    try {
      await fs.rm(path.join(o.outDir, name), { force: true });
      deleted.push(name);
    } catch (e) {
      log(`Could not remove old backup ${name}: ${(e as Error).message}`);
    }
  }
  return { ok: true, summary: v.summary, deleted };
}
