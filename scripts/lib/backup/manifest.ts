// manifest.json (Decision 1): backup time, source project, row counts per table, and every file.

export type ManifestFile = { bucket: string; path: string; bytes: number; sha256: string };

export type SkippedObject = { bucket: string; path: string; reason: string };

export type Manifest = {
  format: 1;
  createdAt: string;
  projectRef: string;
  /** "schema.table" -> rows in data.sql's COPY block (0 for an empty table). */
  rowCounts: Record<string, number>;
  files: ManifestFile[];
  /** Objects listed but deleted before they could be downloaded (clean-up between listing and download). */
  skipped: SkippedObject[];
};

export function buildManifest(o: {
  createdAt: Date;
  projectRef: string;
  rowCounts: Record<string, number>;
  files: readonly ManifestFile[];
  skipped?: readonly SkippedObject[];
}): Manifest {
  const files = [...o.files].sort((a, b) =>
    a.bucket === b.bucket ? (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) : a.bucket < b.bucket ? -1 : 1,
  );
  return { format: 1, createdAt: o.createdAt.toISOString(), projectRef: o.projectRef, rowCounts: { ...o.rowCounts }, files, skipped: [...(o.skipped ?? [])] };
}

const unquote = (s: string) => s.replace(/^"(.*)"$/, "$1").replace(/""/g, '"');

/** Rows per table in a pg_dump COPY-format file. COPY text escapes newlines in values, so one row = one line. */
export function countCopyRows(sql: string): Record<string, number> {
  const out: Record<string, number> = {};
  let current: string | null = null;
  for (const line of sql.split(/\r?\n/)) {
    if (current === null) {
      const m = /^COPY ((?:"[^"]+"|[^ ."]+))\.((?:"[^"]+"|[^ ("]+)) .*FROM stdin;$/.exec(line);
      if (m) {
        current = `${unquote(m[1])}.${unquote(m[2])}`;
        out[current] = 0;
      }
    } else if (line === "\\.") {
      current = null;
    } else {
      out[current]++;
    }
  }
  return out;
}

/** "abcdefghijklmnopqrst" from https://abcdefghijklmnopqrst.supabase.co */
export function projectRefFromUrl(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // fall through
  }
  const m = /^([a-z0-9]{20})\.supabase\.co$/i.exec(host);
  if (!m) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not a Supabase project URL.");
  return m[1];
}
