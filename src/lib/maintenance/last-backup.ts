import { ukDayNumber } from "@/lib/time/uk";

export type BackupLevel = "ok" | "amber" | "red";

const AMBER_AFTER_DAYS = 8;
const RED_AFTER_DAYS = 14;

/**
 * "Last backup: N days ago" by UK calendar day (same day counting as the rest of the app).
 * Missing or unparseable → "never" (red). A timestamp in the future counts as today.
 */
export function lastBackupView(iso: string | null, nowMs: number): { text: string; level: BackupLevel } {
  const at = iso === null ? NaN : new Date(iso).getTime();
  if (Number.isNaN(at)) return { text: "Last backup: never — overdue", level: "red" };
  const days = Math.max(0, ukDayNumber(new Date(nowMs)) - ukDayNumber(new Date(at)));
  const age = days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
  if (days >= RED_AFTER_DAYS) return { text: `Last backup: ${age} — overdue`, level: "red" };
  if (days >= AMBER_AFTER_DAYS) return { text: `Last backup: ${age} — overdue`, level: "amber" };
  return { text: `Last backup: ${age}`, level: "ok" };
}
