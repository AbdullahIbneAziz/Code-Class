export type TestPhase = "upcoming" | "running" | "finished";

/** upcoming before opensAt, running from opensAt until dueAt, finished from dueAt on. Pure: the caller supplies the clock. */
export function testPhase(opensAt: string, dueAt: string, nowMs: number): TestPhase {
  if (nowMs < Date.parse(opensAt)) return "upcoming";
  if (nowMs < Date.parse(dueAt)) return "running";
  return "finished";
}
