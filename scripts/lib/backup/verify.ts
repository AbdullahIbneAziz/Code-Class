// Verification before anything is marked done (Decision 2, ARCHITECTURE §14.2): the zip opens with the
// password (7z t, then 7z x into a temp folder); data.sql is non-empty and has a COPY block for every
// table in the manifest with the same row count; every manifest file is present with matching size and
// SHA-256. Objects the manifest lists as `skipped` are acceptable but reported in the summary.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { childEnv, makeMasker } from "./dump";
import { localPathFor } from "./files";
import { countCopyRows, type Manifest } from "./manifest";
import { resolveSevenZip } from "./tools";

const execFileP = promisify(execFile);
export const VERIFY_PREFIX = "codeclass-backup-verify-";

export type VerifyResult = { ok: true; summary: string } | { ok: false; reason: string };

export type VerifyOptions = {
  /** 7z executable; resolved from PATH / the install folder when omitted. */
  sevenZip?: string;
  log?: (msg: string) => void;
};

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const MAX_LISTED = 5;

function checkShape(m: unknown): m is Manifest {
  const x = m as Partial<Manifest> | null;
  return (
    !!x &&
    typeof x === "object" &&
    typeof x.projectRef === "string" &&
    !!x.rowCounts &&
    typeof x.rowCounts === "object" &&
    Array.isArray(x.files) &&
    x.files.every((f) => f && typeof f.bucket === "string" && typeof f.path === "string" && typeof f.bytes === "number" && typeof f.sha256 === "string") &&
    (x.skipped === undefined || Array.isArray(x.skipped))
  );
}

export async function verifyBackup(zipPath: string, password: string, opts: VerifyOptions = {}): Promise<VerifyResult> {
  const mask = makeMasker([password]);
  let tmp = "";
  try {
    const bin = opts.sevenZip ?? resolveSevenZip();
    const exec = (b: string, a: string[]) =>
      execFileP(b, a, { env: childEnv(process.env), windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (!(await fs.stat(zipPath).then((s) => s.isFile(), () => false))) return { ok: false, reason: "The backup zip does not exist." };

    try {
      await exec(bin, ["t", `-p${password}`, "-y", "-bso0", "-bsp0", zipPath]);
    } catch {
      return { ok: false, reason: "The zip would not open with the password (wrong password, or the zip is corrupt)." };
    }
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), VERIFY_PREFIX));
    try {
      await exec(bin, ["x", `-p${password}`, "-y", "-bso0", "-bsp0", `-o${tmp}`, zipPath]);
    } catch {
      return { ok: false, reason: "The zip would not extract with the password (wrong password, or the zip is corrupt)." };
    }

    const sqlBuf = await fs.readFile(path.join(tmp, "data.sql")).catch(() => null);
    if (!sqlBuf) return { ok: false, reason: "data.sql is missing from the backup." };
    if (sqlBuf.length === 0 || sqlBuf.toString("utf8").trim() === "") return { ok: false, reason: "data.sql is empty." };

    const manifestText = await fs.readFile(path.join(tmp, "manifest.json"), "utf8").catch(() => null);
    if (manifestText === null) return { ok: false, reason: "manifest.json is missing from the backup." };
    let manifest: unknown;
    try {
      manifest = JSON.parse(manifestText);
    } catch {
      return { ok: false, reason: "manifest.json is not valid JSON." };
    }
    if (!checkShape(manifest)) return { ok: false, reason: "manifest.json is not in the expected format." };

    const actual = countCopyRows(sqlBuf.toString("utf8"));
    const tables = Object.keys(manifest.rowCounts);
    if (!tables.includes("auth.users") || !tables.some((t) => t.startsWith("public."))) {
      return { ok: false, reason: "The manifest lists no auth.users or no public tables." };
    }
    const missingTables = tables.filter((t) => !(t in actual));
    if (missingTables.length) return { ok: false, reason: `data.sql has no COPY section for: ${missingTables.slice(0, MAX_LISTED).join(", ")}.` };
    const badCounts = tables.filter((t) => actual[t] !== manifest.rowCounts[t]);
    if (badCounts.length) {
      const t = badCounts[0];
      return {
        ok: false,
        reason: `Row count mismatch for ${t}: data.sql has ${actual[t]}, the manifest says ${manifest.rowCounts[t]}${badCounts.length > 1 ? ` (and ${badCounts.length - 1} more)` : ""}.`,
      };
    }

    const problems: string[] = [];
    for (const f of manifest.files) {
      let bytes: Buffer;
      try {
        bytes = await fs.readFile(localPathFor(tmp, f.bucket, f.path));
      } catch {
        problems.push(`missing file ${f.bucket}/${f.path}`);
        continue;
      }
      if (bytes.length !== f.bytes) problems.push(`size mismatch for ${f.bucket}/${f.path} (${bytes.length} bytes, expected ${f.bytes})`);
      else if (sha256(bytes) !== f.sha256) problems.push(`checksum mismatch for ${f.bucket}/${f.path}`);
    }
    if (problems.length) {
      const more = problems.length > MAX_LISTED ? ` (and ${problems.length - MAX_LISTED} more)` : "";
      return { ok: false, reason: `${problems.length} file problem(s): ${problems.slice(0, MAX_LISTED).join("; ")}${more}.` };
    }

    const skipped = manifest.skipped ?? [];
    let summary = `Verified: ${tables.length} tables, ${manifest.files.length} files.`;
    if (skipped.length) {
      const names = skipped.slice(0, MAX_LISTED).map((s) => `${s.bucket}/${s.path}`).join(", ");
      summary += ` ${skipped.length} object(s) were skipped because they were deleted during the backup: ${names}${skipped.length > MAX_LISTED ? ", ..." : ""}.`;
    }
    return { ok: true, summary };
  } catch (e) {
    return { ok: false, reason: mask(`Verification could not run: ${(e as Error).message}`) };
  } finally {
    if (tmp) {
      await fs.rm(tmp, { recursive: true, force: true, maxRetries: 3 }).catch((e: Error) => {
        // The extracted backup is plaintext: say so, but never change the verdict.
        opts.log?.(mask(`Could not remove the verification folder ${tmp}: ${e.message}`));
      });
    }
  }
}
