// The CLI's gate (Decision 3, Ruling G1): `npm run backup` only ever backs up the live project, and
// needs BACKUP_DIR and BACKUP_PASSWORD. Pure; error messages never contain the values.
import { LIVE_PROJECT_REF } from "../../../tests/env";
import { projectRefFromUrl } from "./manifest";

export type BackupEnv = { supabaseUrl: string; serviceRoleKey: string; databaseUrl: string };

type Env = Record<string, string | undefined>;

export type CliConfig = { env: BackupEnv & { projectRef: string }; outDir: string; password: string };

export function backupCliConfig(e: Env): { ok: true; config: CliConfig } | { ok: false; error: string } {
  const url = e.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const db = e.DATABASE_URL ?? "";
  const key = e.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !db || !key) {
    return { ok: false, error: "NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL must be set in .env.local." };
  }
  if (!url.includes(LIVE_PROJECT_REF) || !db.includes(LIVE_PROJECT_REF)) {
    return { ok: false, error: "Refusing: npm run backup only backs up the live project, and .env.local does not point at it (both the URL and DATABASE_URL must)." };
  }
  if (!e.BACKUP_DIR?.trim()) return { ok: false, error: "BACKUP_DIR is not set in .env.local (the Google Drive-synced backup folder)." };
  if (!e.BACKUP_PASSWORD) return { ok: false, error: "BACKUP_PASSWORD is not set in .env.local (the zip password)." };
  let projectRef: string;
  try {
    projectRef = projectRefFromUrl(url);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  return {
    ok: true,
    config: {
      env: { supabaseUrl: url, serviceRoleKey: key, databaseUrl: db, projectRef },
      outDir: e.BACKUP_DIR.trim(),
      password: e.BACKUP_PASSWORD,
    },
  };
}
