// Downloads every object in the four buckets (Decision 1, Ruling G2) to files/<bucket>/<path>,
// recording size and SHA-256 of the bytes actually written.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKETS, listStorageObjects } from "../../../src/lib/maintenance/cleanup";
import type { ManifestFile, SkippedObject } from "./manifest";

const CONCURRENCY = 4;

/** files/<bucket>/<segments> under root; refuses any path that could escape it. */
export function localPathFor(root: string, bucket: string, objectPath: string): string {
  const segments = objectPath.split("/");
  const bad = (s: string) => s === "" || s === "." || s === ".." || /[\\:*?"<>|\x00-\x1f]/.test(s);
  if (bad(bucket) || segments.some(bad)) throw new Error(`Unsafe storage path: ${bucket}/${objectPath}`);
  return path.join(root, "files", bucket, ...segments);
}

/** Only "this object does not exist" counts (not "Bucket not found" or any other failure). */
export function isObjectNotFound(error: { message?: string; status?: number | string; statusCode?: number | string } | null): boolean {
  if (!error) return false;
  const message = (error.message ?? "").trim();
  if (/^object not found$/i.test(message)) return true;
  const status = Number(error.status ?? error.statusCode);
  return status === 404 && !/bucket/i.test(message);
}

/**
 * Downloads every listed object. An object deleted between the listing and its download (clean-up of an
 * old orphan, a replaced file) is skipped and reported through `log`; any other error fails the backup.
 * All workers finish before this returns, so nothing writes into the staging folder after a failure.
 */
export async function downloadAllFiles(admin: SupabaseClient, root: string, log?: (msg: string) => void,
): Promise<{ files: ManifestFile[]; skipped: SkippedObject[] }> {
  const objects = await listStorageObjects(admin, BUCKETS);
  const out: ManifestFile[] = [];
  const skipped: SkippedObject[] = [];
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < objects.length) {
      const o = objects[next++];
      try {
        const dest = localPathFor(root, o.bucket, o.path);
        const { data, error } = await admin.storage.from(o.bucket).download(o.path);
        if (isObjectNotFound(error)) {
          skipped.push({ bucket: o.bucket, path: o.path, reason: "deleted while the backup ran" });
          log?.(`Skipped ${o.bucket}/${o.path}: deleted while the backup ran.`);
          continue;
        }
        if (error || !data) throw new Error(`downloading ${o.bucket}/${o.path}: ${error?.message ?? "no data"}`);
        const bytes = Buffer.from(await data.arrayBuffer());
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.writeFile(dest, bytes);
        out.push({ bucket: o.bucket, path: o.path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: Math.min(CONCURRENCY, objects.length) }, worker));
  const firstError = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (firstError) throw firstError.reason;
  return { files: out, skipped };
}
