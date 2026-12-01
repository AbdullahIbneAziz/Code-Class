/** A deactivated student becomes due for deletion 12 calendar months (UTC) after deactivation. */
export function retentionDueAt(deactivatedAt: string): Date {
  const d = new Date(deactivatedAt);
  d.setUTCMonth(d.getUTCMonth() + 12);
  return d;
}

export function isDueForDeletion(deactivatedAt: string | null, nowMs: number): boolean {
  if (!deactivatedAt) return false;
  const due = retentionDueAt(deactivatedAt).getTime();
  return !Number.isNaN(due) && due <= nowMs;
}
