// Backup zip names and the keep-newest-N rule (ARCHITECTURE §14.3, Decision 1).

const PREFIX = "codeclass-backup-";
const NAME_RE = /^codeclass-backup-(\d{4}-\d{2}-\d{2})(?:-(\d+))?\.zip$/i;

const ukDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD of this instant in the UK. */
export function ukDateString(now: Date): string {
  const p: Record<string, string> = {};
  for (const x of ukDate.formatToParts(now)) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}`;
}

/** `codeclass-backup-YYYY-MM-DD.zip` (UK date). */
export function backupFileName(now: Date): string {
  return `${PREFIX}${ukDateString(now)}.zip`;
}

/** The first free name for today among `existing` (`…-2.zip`, `…-3.zip` for later runs the same day). */
export function freeBackupName(now: Date, existing: readonly string[]): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  const base = `${PREFIX}${ukDateString(now)}`;
  if (!taken.has(`${base}.zip`)) return `${base}.zip`;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}.zip`)) return `${base}-${n}.zip`;
}

/** Backup zips beyond the newest `keep` (newest = later date, then higher same-day suffix). Other files are ignored. */
export function retentionToDelete(files: readonly string[], keep: number): string[] {
  const backups = files
    .map((name) => ({ name, m: NAME_RE.exec(name) }))
    .filter((x): x is { name: string; m: RegExpExecArray } => x.m !== null)
    .map(({ name, m }) => ({ name, date: m[1], n: m[2] ? Number(m[2]) : 1 }))
    .sort((a, b) => (a.date === b.date ? b.n - a.n : a.date < b.date ? 1 : -1));
  return backups.slice(keep).map((b) => b.name);
}
