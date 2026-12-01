import type { SupabaseClient } from "@supabase/supabase-js";

// File clean-up (ARCHITECTURE §10.4, Decision 6). Takes the admin client as a parameter; this module
// never imports an admin module. Absolute rule: never delete a file that a row points to.

export const BUCKETS = ["lectures", "questions", "solutions", "submissions"] as const;
const HOUR_MS = 3_600_000;
/** Nothing younger than this is ever deleted (an upload may be about to be finalized; a 60 s signed link may be in use). */
export const MIN_AGE_MS = HOUR_MS;
/** The dashboard runs clean-up automatically at most this often. */
export const AUTO_INTERVAL_MS = 6 * HOUR_MS;
export const META_KEY = "last_cleanup_at";

const PAGE = 1000;
const BATCH = 50; // keeps `.in(...)` URLs short
const LIVE_TABLES = ["lecture_files", "assignment_files", "submissions"] as const;

export function cleanupMessage(removed: number): string {
  if (removed === 0) return "Nothing to clean up.";
  return `Removed ${removed} ${removed === 1 ? "file" : "files"}.`;
}

const chunks = <T>(xs: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

/**
 * Every object_path any live row points to, across all three tables and regardless of bucket
 * (a union is the safe direction). Pages until an EMPTY page, so a server-side row cap smaller
 * than PAGE can never truncate the set. Any error aborts the whole run.
 */
async function livePaths(admin: SupabaseClient): Promise<Set<string>> {
  const set = new Set<string>();
  for (const table of LIVE_TABLES) {
    for (let from = 0; ; ) {
      const { data, error } = await admin
        .from(table)
        .select("object_path")
        .order("object_path")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`clean-up: reading ${table}: ${error.message}`);
      if (!data || data.length === 0) break;
      for (const r of data) set.add(r.object_path as string);
      from += data.length;
    }
  }
  return set;
}

/** Re-check, immediately before a delete, which of these paths a live row now points to. */
async function stillLive(admin: SupabaseClient, paths: string[]): Promise<Set<string>> {
  const set = new Set<string>();
  for (const table of LIVE_TABLES) {
    const { data, error } = await admin.from(table).select("object_path").in("object_path", paths);
    if (error) throw new Error(`clean-up: re-checking ${table}: ${error.message}`);
    for (const r of data ?? []) set.add(r.object_path as string);
  }
  return set;
}

type Replaced = { bucket: string; object_path: string; replaced_at: string };

async function replacedRows(admin: SupabaseClient): Promise<Replaced[]> {
  const out: Replaced[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await admin
      .from("replaced_files")
      .select("bucket, object_path, replaced_at")
      .order("bucket")
      .order("object_path")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`clean-up: reading replaced_files: ${error.message}`);
    if (!data || data.length === 0) break;
    out.push(...(data as Replaced[]));
    from += data.length;
  }
  return out;
}

/** Newest of created_at / updated_at; an unreadable stamp counts as brand new (never deleted). */
function stampMs(e: { created_at?: string | null; updated_at?: string | null }): number {
  const c = Date.parse(e.created_at ?? "");
  if (Number.isNaN(c)) return Number.POSITIVE_INFINITY;
  const u = Date.parse(e.updated_at ?? "");
  return Number.isNaN(u) ? c : Math.max(c, u);
}

export type StorageObject = { bucket: string; path: string; stamp: number };

/**
 * Every object in the given app buckets, from public.list_storage_objects (service_role only; one
 * round trip per 1,000 objects instead of one storage list call per folder). With studentId, only
 * submissions/{assignment}/{studentId}/... objects. Pages, in a stable order, until an EMPTY page so a
 * server-side row cap smaller than PAGE can never truncate the list. Any error throws.
 */
export async function listStorageObjects(
  admin: SupabaseClient,
  buckets: readonly string[],
  studentId?: string,
): Promise<StorageObject[]> {
  const out: StorageObject[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await admin
      .rpc("list_storage_objects", { p_buckets: [...buckets], p_student_id: studentId ?? null })
      .order("bucket_id")
      .order("name")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`listing storage: ${error.message}`);
    const rows = (data ?? []) as { bucket_id: string; name: string; created_at: string | null; updated_at: string | null }[];
    if (rows.length === 0) break;
    for (const r of rows) out.push({ bucket: r.bucket_id, path: r.name, stamp: stampMs(r) });
    from += rows.length;
  }
  return out;
}

/**
 * Removes paths from one bucket in batches. Each batch is re-checked against the live tables right
 * before the remove; anything a row now points to is dropped from the batch. Returns the count of
 * objects storage reports as removed and the paths whose remove call succeeded (removed, or already gone).
 */
async function removeBatches(
  admin: SupabaseClient,
  bucket: string,
  paths: string[],
  errors: string[],
): Promise<{ removed: number; done: string[] }> {
  let removed = 0;
  const done: string[] = [];
  for (const batch of chunks(paths, BATCH)) {
    const nowLive = await stillLive(admin, batch);
    const safe = batch.filter((p) => !nowLive.has(p));
    if (safe.length === 0) continue;
    const { data, error } = await admin.storage.from(bucket).remove(safe);
    if (error) {
      errors.push(`remove ${bucket}: ${error.message}`);
      continue;
    }
    removed += data?.length ?? 0;
    done.push(...safe);
  }
  return { removed, done };
}

/**
 * One clean-up run over the whole project (there is no test-only mode).
 * Order: (1) snapshot every live path; (2) replaced files older than 1 h: objects, then their rows;
 * (3) per bucket, objects no row points to, not in replaced_files, older than 1 h.
 * Each delete batch is re-checked against the live tables immediately before it is sent.
 * Records app_meta.last_cleanup_at = nowMs BEFORE the work (a claim), so a slow, timed-out or partly
 * failing run is not restarted on every dashboard visit; failures still throw (and are logged).
 */
export async function runCleanup(admin: SupabaseClient, nowMs: number): Promise<{ removed: number }> {
  const { error } = await admin
    .from("app_meta")
    .upsert({ key: META_KEY, value: new Date(nowMs).toISOString() }, { onConflict: "key" });
  if (error) throw new Error(`clean-up: writing ${META_KEY}: ${error.message}`);
  return sweep(admin, nowMs);
}

async function sweep(admin: SupabaseClient, nowMs: number): Promise<{ removed: number }> {
  const live = await livePaths(admin);
  const replaced = await replacedRows(admin);
  const isOld = (stamp: number) => nowMs - stamp > MIN_AGE_MS;
  const errors: string[] = [];
  let removed = 0;

  // (a) Replaced files older than 1 hour. Rows go only after their object's remove succeeded.
  for (const bucket of BUCKETS) {
    const due = replaced
      .filter((r) => r.bucket === bucket && !live.has(r.object_path))
      .filter((r) => {
        const t = Date.parse(r.replaced_at);
        return !Number.isNaN(t) && isOld(t);
      })
      .map((r) => r.object_path);
    const res = await removeBatches(admin, bucket, due, errors);
    removed += res.removed;
    for (const batch of chunks(res.done, BATCH)) {
      const { error } = await admin.from("replaced_files").delete().eq("bucket", bucket).in("object_path", batch);
      if (error) errors.push(`replaced_files ${bucket}: ${error.message}`);
    }
  }

  // (b) Orphans: no live row, not listed in replaced_files (at any age), older than 1 hour.
  const listedReplaced = new Set(replaced.map((r) => `${r.bucket}/${r.object_path}`));
  let objects: StorageObject[];
  try {
    objects = await listStorageObjects(admin, BUCKETS);
  } catch (e) {
    throw new Error(`clean-up: ${(e as Error).message}`);
  }
  for (const bucket of BUCKETS) {
    const due = objects
      .filter((o) => o.bucket === bucket)
      .filter((o) => !live.has(o.path) && !listedReplaced.has(`${bucket}/${o.path}`) && isOld(o.stamp))
      .map((o) => o.path);
    removed += (await removeBatches(admin, bucket, due, errors)).removed;
  }

  if (errors.length) throw new Error(`clean-up: ${errors.join("; ")}`);
  return { removed };
}

/**
 * Runs clean-up only if the last run started 6+ hours ago, or never (or unreadable).
 * The run is claimed first with a compare-and-set on last_cleanup_at: only the caller whose write
 * changed the value it read goes on, so two dashboard loads at once start at most one run.
 */
export async function cleanUpIfDue(
  admin: SupabaseClient,
  nowMs: number,
): Promise<{ ran: false } | { ran: true; removed: number }> {
  const { data, error } = await admin.from("app_meta").select("value").eq("key", META_KEY).maybeSingle();
  if (error) throw new Error(`clean-up: reading ${META_KEY}: ${error.message}`);
  const last = Date.parse((data?.value as string | null | undefined) ?? "");
  if (!Number.isNaN(last) && nowMs - last < AUTO_INTERVAL_MS) return { ran: false };
  const value = new Date(nowMs).toISOString();
  if (!data) {
    const ins = await admin.from("app_meta").insert({ key: META_KEY, value });
    if (ins.error?.code === "23505") return { ran: false }; // another caller claimed it first
    if (ins.error) throw new Error(`clean-up: claiming ${META_KEY}: ${ins.error.message}`);
  } else {
    const old = data.value as string | null;
    const q = admin.from("app_meta").update({ value }).eq("key", META_KEY);
    const upd = await (old === null ? q.is("value", null) : q.eq("value", old)).select("key");
    if (upd.error) throw new Error(`clean-up: claiming ${META_KEY}: ${upd.error.message}`);
    if ((upd.data ?? []).length !== 1) return { ran: false };
  }
  const r = await sweep(admin, nowMs);
  return { ran: true, removed: r.removed };
}
