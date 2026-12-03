import { markText } from "@/lib/marking/format";
import { dueLabel } from "@/lib/time/uk";
import type { StudentItem } from "./types";

/** Derived from the DB's action_state / is_late only, never from the app clock. */
export function statusLabel(
  item: Omit<StudentItem, "instructions">,
): "Scheduled" | "Upcoming" | "Pending" | "Overdue" | "Missed" | "Submitted · On time" | "Submitted · Late" | "Excused" {
  switch (item.actionState) {
    case "hidden":
      return "Scheduled";
    case "upcoming":
      return "Upcoming";
    case "excused":
      return "Excused";
    case "done":
      return item.isLate ? "Submitted · Late" : "Submitted · On time";
    case "missed":
      // Homework can still be handed in (it counts as late); a test cannot.
      return item.kind === "test" ? "Missed" : "Overdue";
    default:
      return "Pending";
  }
}

/** Request-time clock check for display only; the database enforces the real deadline. */
export function hasPassed(iso: string): boolean {
  return new Date(iso).getTime() <= Date.now();
}

/** The status, plus the mark once marked. */
export function itemLabel(item: StudentItem): string {
  const base = statusLabel(item);
  return item.isMarked && item.mark !== null ? `${base} · Marked ${markText(item.mark, item.maxMarks)}` : base;
}

/** Which tab a homework item belongs to; not-yet-open items (hidden/upcoming) belong to none. */
export function homeworkTab(item: StudentItem): "pending" | "submitted" | "marked" | "excused" | null {
  if (item.actionState === "hidden" || item.actionState === "upcoming") return null;
  if (item.isMarked) return "marked";
  if (item.actionState === "done") return "submitted";
  // Excused with nothing handed in is not "Submitted": it gets its own (muted) tab, shown only when there is one.
  if (item.actionState === "excused") return item.hasSubmission ? "submitted" : "excused";
  return "pending";
}

/** The due line on a card: an overdue homework says it can still be handed in. */
export function dueLine(item: Pick<StudentItem, "actionState" | "kind" | "effectiveDueAt">, now: Date): string {
  const due = dueLabel(new Date(item.effectiveDueAt), now);
  if (item.actionState === "missed" && item.kind !== "test") {
    return `Overdue, ${due}. You can still hand it in; it will count as late.`;
  }
  return due;
}

/** The sentence shown in place of the solution download; null when the solution is available. */
export function solutionNotice(i: {
  available: boolean;
  hasSubmission: boolean;
  isExcused: boolean;
  unlockedForAll: boolean;
  deadlinePassed: boolean;
  kind?: "homework" | "test";
}): string | null {
  if (i.available) return null;
  if (i.kind === "test") {
    if (!i.deadlinePassed) return "The solution will be available after the test ends.";
    if (!i.hasSubmission && !i.isExcused && !i.unlockedForAll) {
      return "Your teacher hasn't shared the solution with everyone yet.";
    }
    return "No solution has been shared yet.";
  }
  if (!i.hasSubmission && !i.isExcused && !i.unlockedForAll) return "Submit your homework to unlock the solution.";
  if (!i.deadlinePassed) return "The solution will be available after your deadline.";
  return "No solution has been shared yet.";
}
