export type TestPhase = "upcoming" | "running" | "finished";

/** upcoming before opensAt, running from opensAt until dueAt, finished from dueAt on. Pure: the caller supplies the clock. */
export function testPhase(opensAt: string, dueAt: string, nowMs: number): TestPhase {
  if (nowMs < Date.parse(opensAt)) return "upcoming";
  if (nowMs < Date.parse(dueAt)) return "running";
  return "finished";
}

/** Words for each phase, as shown on the teacher's tests pages. */
export const PHASE_LABEL: Record<TestPhase, string> = { upcoming: "Upcoming", running: "Running", finished: "Finished" };
/** Status-tag colour for each phase (see StatusTag). */
export const PHASE_KIND = { upcoming: "open", running: "mark", finished: "neutral" } as const satisfies Record<TestPhase, string>;
