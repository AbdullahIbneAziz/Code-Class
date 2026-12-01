export function str(fd: FormData, k: string): string {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
}

export function maxMarks(fd: FormData): number {
  const n = Number(str(fd, "maxMarks"));
  return Number.isFinite(n) ? n : 0;
}
