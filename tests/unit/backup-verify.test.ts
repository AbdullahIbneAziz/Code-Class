import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { finishBackup } from "../../scripts/lib/backup/finish";
import { childEnv } from "../../scripts/lib/backup/dump";
import { isObjectNotFound } from "../../scripts/lib/backup/files";
import type { Manifest } from "../../scripts/lib/backup/manifest";
import { resolveSevenZip } from "../../scripts/lib/backup/tools";
import { verifyBackup } from "../../scripts/lib/backup/verify";

const run = promisify(execFile);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const PASSWORD = "t_fixture-password-123";
const SQL = [
  "COPY auth.users (id) FROM stdin;",
  "1",
  "\\.",
  "COPY public.profiles (id) FROM stdin;",
  "1",
  "2",
  "\\.",
  "COPY public.app_meta (key) FROM stdin;",
  "\\.",
  "",
].join("\n");
const FILE = { bucket: "submissions", path: "u1/s1/work.ipynb", body: '{"cells":[]}' };

function goodManifest(): Manifest {
  return {
    format: 1,
    createdAt: "2026-12-06T15:00:00.000Z",
    projectRef: "abcdefghijklmnopqrst",
    rowCounts: { "auth.users": 1, "public.profiles": 2, "public.app_meta": 0 },
    files: [{ bucket: FILE.bucket, path: FILE.path, bytes: Buffer.byteLength(FILE.body), sha256: sha(FILE.body) }],
    skipped: [],
  };
}

type Spec = {
  sql?: string | null;
  manifest?: Manifest | string | null;
  fileBody?: string | null;
};

let scratch = "";
let counter = 0;

/** Builds a fixture zip with 7-Zip (AES-256) from a spec; defaults make a good backup. */
async function makeZip(spec: Spec = {}, password = PASSWORD): Promise<string> {
  const dir = path.join(scratch, `fixture ${++counter}`);
  const content = path.join(dir, "content");
  await fs.mkdir(path.join(content, "files", FILE.bucket, ...path.dirname(FILE.path).split("/")), { recursive: true });
  const sql = spec.sql === undefined ? SQL : spec.sql;
  if (sql !== null) await fs.writeFile(path.join(content, "data.sql"), sql);
  const m = spec.manifest === undefined ? goodManifest() : spec.manifest;
  if (m !== null) await fs.writeFile(path.join(content, "manifest.json"), typeof m === "string" ? m : JSON.stringify(m));
  const body = spec.fileBody === undefined ? FILE.body : spec.fileBody;
  if (body !== null) await fs.writeFile(path.join(content, "files", FILE.bucket, ...FILE.path.split("/")), body);
  const zip = path.join(dir, "codeclass-backup-2026-12-06.zip");
  await run(resolveSevenZip(), ["a", "-tzip", "-mem=AES256", `-p${password}`, "-y", "-bso0", "-bsp0", zip, "*"], { cwd: content, windowsHide: true });
  return zip;
}

// These tests build real AES zips with 7-Zip. The teacher's Windows PC always has it, so a missing 7-Zip there still
// fails loudly; a Linux build machine (Netlify runs `npm test` before building) has no 7-Zip, so they are skipped there.
const hasSevenZip = (() => {
  try {
    resolveSevenZip();
    return true;
  } catch {
    return false;
  }
})();
const needsSevenZip = process.platform !== "win32" && !hasSevenZip;

beforeAll(async () => {
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), "codeclass verify test "));
});
afterAll(async () => {
  if (scratch) await fs.rm(scratch, { recursive: true, force: true });
});

const fails = async (zip: string, pw = PASSWORD) => {
  const r = await verifyBackup(zip, pw);
  expect(r.ok).toBe(false);
  return r.ok ? "" : r.reason;
};

describe.skipIf(needsSevenZip)("verifyBackup", () => {
  it("passes a good backup", async () => {
    const r = await verifyBackup(await makeZip(), PASSWORD);
    expect(r).toEqual({ ok: true, summary: "Verified: 3 tables, 1 files." });
  });

  it("passes a backup with skipped objects and reports them in the summary", async () => {
    const m = { ...goodManifest(), skipped: [{ bucket: "lectures", path: "x/y.pdf", reason: "deleted while the backup ran" }] };
    const r = await verifyBackup(await makeZip({ manifest: m }), PASSWORD);
    expect(r.ok).toBe(true);
    expect(r.ok && r.summary).toContain("1 object(s) were skipped");
    expect(r.ok && r.summary).toContain("lectures/x/y.pdf");
  });

  it("a zip that won't open with the password fails verification", async () => {
    const zip = await makeZip();
    expect(await fails(zip, "not-the-password")).toMatch(/would not open with the password/);
    const corrupt = path.join(scratch, "corrupt.zip");
    const bytes = await fs.readFile(zip);
    await fs.writeFile(corrupt, bytes.subarray(0, Math.floor(bytes.length / 2)));
    expect(await fails(corrupt)).toMatch(/would not open|would not extract/);
    const garbage = path.join(scratch, "garbage.zip");
    await fs.writeFile(garbage, "this is not a zip");
    expect(await fails(garbage)).toMatch(/would not open/);
    expect(await fails(path.join(scratch, "missing.zip"))).toMatch(/does not exist/);
  });

  it("never puts the password in a failure reason", async () => {
    const reason = await fails(await makeZip(), "wrong-secret-pw");
    expect(reason).not.toContain("wrong-secret-pw");
  });

  it("rejects a missing file, a size mismatch and a checksum mismatch", async () => {
    expect(await fails(await makeZip({ fileBody: null }))).toMatch(/missing file submissions\/u1\/s1\/work\.ipynb/);
    expect(await fails(await makeZip({ fileBody: '{"cells":[1]}' }))).toMatch(/size mismatch/);
    expect(await fails(await makeZip({ fileBody: '{"cells":{}}' }))).toMatch(/checksum mismatch/);
  });

  it("rejects an empty or missing data.sql", async () => {
    expect(await fails(await makeZip({ sql: "" }))).toMatch(/data\.sql is empty/);
    expect(await fails(await makeZip({ sql: "  \n" }))).toMatch(/data\.sql is empty/);
    expect(await fails(await makeZip({ sql: null }))).toMatch(/data\.sql is missing/);
  });

  it("rejects a data.sql with a missing table section or a wrong row count", async () => {
    const noProfiles = SQL.replace(/COPY public\.profiles[\s\S]*?\\\.\n/, "");
    expect(await fails(await makeZip({ sql: noProfiles }))).toMatch(/no COPY section for: public\.profiles/);
    const fewerRows = SQL.replace("1\n2\n", "1\n");
    expect(await fails(await makeZip({ sql: fewerRows }))).toMatch(/Row count mismatch for public\.profiles: data\.sql has 1, the manifest says 2/);
  });

  it("rejects a missing, unreadable or incomplete manifest", async () => {
    expect(await fails(await makeZip({ manifest: null }))).toMatch(/manifest\.json is missing/);
    expect(await fails(await makeZip({ manifest: "{nope" }))).toMatch(/not valid JSON/);
    expect(await fails(await makeZip({ manifest: "{}" }))).toMatch(/not in the expected format/);
    const noAuth = { ...goodManifest(), rowCounts: { "public.profiles": 2 } };
    expect(await fails(await makeZip({ manifest: noAuth }))).toMatch(/no auth\.users/);
  });

  it("removes its temp folder", async () => {
    const before = (await fs.readdir(os.tmpdir())).filter((n) => n.startsWith("codeclass-backup-verify-"));
    await verifyBackup(await makeZip(), PASSWORD);
    await verifyBackup(await makeZip({ fileBody: null }), PASSWORD);
    const after = (await fs.readdir(os.tmpdir())).filter((n) => n.startsWith("codeclass-backup-verify-"));
    expect(after).toEqual(before);
  });
});

describe.skipIf(needsSevenZip)("finishBackup", () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `codeclass-backup-2026-01-${String(i + 1).padStart(2, "0")}.zip`);

  async function outDirWith(old: string[]): Promise<string> {
    const out = await fs.mkdtemp(path.join(scratch, "out "));
    for (const f of old) await fs.writeFile(path.join(out, f), "x");
    await fs.writeFile(path.join(out, "notes.txt"), "keep me");
    return out;
  }

  it("a broken backup is rejected and nothing is marked done", async () => {
    const out = await outDirWith(names(14));
    const broken = await makeZip({ fileBody: null });
    const dest = path.join(out, "codeclass-backup-2026-12-06.zip");
    await fs.copyFile(broken, dest);
    const mark = vi.fn(async () => undefined);
    const r = await finishBackup({ zipPath: dest, password: PASSWORD, outDir: out, markBackupDone: mark });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/nothing was marked done.*missing file/);
    expect(mark).not.toHaveBeenCalled();
    expect((await fs.readdir(out)).length).toBe(14 + 2); // nothing deleted
  });

  it("an empty data.sql, or the wrong password, also marks nothing and deletes nothing", async () => {
    for (const [zip, pw] of [[await makeZip({ sql: "" }), PASSWORD], [await makeZip(), "wrong"]] as const) {
      const out = await outDirWith(names(13));
      const dest = path.join(out, "codeclass-backup-2026-12-06.zip");
      await fs.copyFile(zip, dest);
      const mark = vi.fn(async () => undefined);
      const r = await finishBackup({ zipPath: dest, password: pw, outDir: out, markBackupDone: mark });
      expect(r.ok).toBe(false);
      expect(mark).not.toHaveBeenCalled();
      expect((await fs.readdir(out)).length).toBe(13 + 2);
    }
  });

  it("a good backup is marked done once, then only zips beyond the newest 12 are deleted", async () => {
    const out = await outDirWith(names(13));
    const dest = path.join(out, "codeclass-backup-2026-12-06.zip");
    await fs.copyFile(await makeZip(), dest);
    const order: string[] = [];
    const mark = vi.fn(async () => {
      order.push((await fs.readdir(out)).length === 13 + 2 ? "marked-before-delete" : "marked-after-delete");
    });
    const r = await finishBackup({ zipPath: dest, password: PASSWORD, outDir: out, markBackupDone: mark });
    expect(r.ok && [...r.deleted].sort()).toEqual(["codeclass-backup-2026-01-01.zip", "codeclass-backup-2026-01-02.zip"]);
    expect(mark).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["marked-before-delete"]);
    const left = await fs.readdir(out);
    expect(left).toContain("notes.txt");
    expect(left).toContain("codeclass-backup-2026-12-06.zip");
    expect(left.filter((n) => n.endsWith(".zip")).length).toBe(12);
  });

  it("a failed zip is set aside, so a later success deletes only good zips beyond 12", async () => {
    const out = await outDirWith(names(13));
    const bad = path.join(out, "codeclass-backup-2026-12-06.zip");
    await fs.copyFile(await makeZip({ fileBody: null }), bad);
    const r1 = await finishBackup({ zipPath: bad, password: PASSWORD, outDir: out, markBackupDone: async () => undefined });
    expect(r1.ok).toBe(false);
    const after = await fs.readdir(out);
    expect(after).toContain("codeclass-backup-2026-12-06.failed.zip");
    expect(after).not.toContain("codeclass-backup-2026-12-06.zip");
    expect(after.length).toBe(13 + 2);

    const good = path.join(out, "codeclass-backup-2026-12-13.zip");
    await fs.copyFile(await makeZip(), good);
    const r2 = await finishBackup({ zipPath: good, password: PASSWORD, outDir: out, markBackupDone: async () => undefined });
    expect(r2.ok && [...r2.deleted].sort()).toEqual(["codeclass-backup-2026-01-01.zip", "codeclass-backup-2026-01-02.zip"]);
    const left = await fs.readdir(out);
    expect(left).toContain("codeclass-backup-2026-12-06.failed.zip");
    expect(left).toContain("codeclass-backup-2026-12-13.zip");
  });

  it("a folder that cannot be listed after marking still reports success, with retention skipped", async () => {
    const out = await outDirWith([]);
    const dest = path.join(out, "codeclass-backup-2026-12-06.zip");
    await fs.copyFile(await makeZip(), dest);
    const logs: string[] = [];
    const r = await finishBackup({
      zipPath: dest,
      password: PASSWORD,
      outDir: path.join(out, "does-not-exist"),
      markBackupDone: async () => undefined,
      log: (m) => logs.push(m),
    });
    expect(r.ok && r.deleted).toEqual([]);
    expect(logs.join(" ")).toMatch(/retention was skipped/);
  });

  it("if marking fails, old backups are kept", async () => {
    const out = await outDirWith(names(14));
    const dest = path.join(out, "codeclass-backup-2026-12-06.zip");
    await fs.copyFile(await makeZip(), dest);
    const r = await finishBackup({
      zipPath: dest,
      password: PASSWORD,
      outDir: out,
      markBackupDone: async () => {
        throw new Error("db down");
      },
    });
    expect(r.ok).toBe(false);
    expect((await fs.readdir(out)).length).toBe(14 + 2);
  });
});

describe("Ruling G3 helpers", () => {
  it("only an object-not-found error counts as a vanished object", () => {
    expect(isObjectNotFound({ message: "Object not found" })).toBe(true);
    expect(isObjectNotFound({ message: "whatever", status: 404 })).toBe(true);
    expect(isObjectNotFound({ message: "Bucket not found", status: 404 })).toBe(false);
    expect(isObjectNotFound({ message: "Bucket not found" })).toBe(false);
    expect(isObjectNotFound({ message: "Object not found in the bucket cache" })).toBe(false);
    expect(isObjectNotFound({ message: "fetch failed" })).toBe(false);
    expect(isObjectNotFound(null)).toBe(false);
  });

  it("child processes never receive the password, the service key or DATABASE_URL", () => {
    const e = childEnv({
      BACKUP_PASSWORD: "a",
      SUPABASE_SERVICE_ROLE_KEY: "b",
      DATABASE_URL: "c",
      Database_Url: "d",
      PATH: "p",
      PGHOST: "h",
    });
    expect(e).toEqual({ PATH: "p", PGHOST: "h" });
  });
});
