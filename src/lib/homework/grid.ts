import { itemKind } from "@/components/ItemStatus";
import type { StatusKind } from "@/components/ui/StatusTag";
import { markText } from "@/lib/marking/format";
import { itemLabel } from "./status";
import type { HomeworkStatus, StudentItem } from "./types";

export type GridKind = Extract<StatusKind, "ok" | "late" | "mark" | "open" | "excused" | "danger" | "neutral">;
export type GridCell = { label: string; text: string; kind: GridKind };
export type Grid = {
  columns: { id: string; title: string; dueAt: string }[];
  rows: { studentId: string; name: string; inactive: boolean; cells: GridCell[] }[];
};

/** Same colours as the student side, except a submission waiting for the teacher is "mark" (yellow). */
export function gridKind(s: StudentItem): GridKind {
  const k = itemKind(s);
  if (k === "info") return s.hasSubmission ? "mark" : "open";
  if (k === "neutral") return "open";
  if (k === "mark" || k === "ok" || k === "late" || k === "open" || k === "excused" || k === "danger") return k;
  return "open";
}

function cellText(s: StudentItem, kind: GridKind): string {
  const score = s.isMarked && s.mark !== null ? markText(s.mark, s.maxMarks) : null;
  switch (kind) {
    case "ok":
      return score ?? "OK";
    case "late":
      return score ? `LATE ${score}` : "LATE";
    case "mark":
      return "MARK";
    case "excused":
      return "EXC";
    case "danger":
      return s.kind === "test" ? "MISSED" : "OVERDUE";
    default:
      return "·";
  }
}

/** Re-shapes the status list into columns (oldest due first) and one row per student (by name). */
export function toGrid(homework: HomeworkStatus[]): Grid {
  const sorted = [...homework].sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  const people = new Map<string, { name: string; inactive: boolean }>();
  for (const h of sorted)
    for (const s of h.students) {
      const p = people.get(s.studentId);
      people.set(s.studentId, { name: s.studentName, inactive: (p?.inactive ?? false) || !s.studentIsActive });
    }
  const rows = [...people.entries()]
    .map(([studentId, p]) => ({
      studentId,
      name: p.name,
      inactive: p.inactive,
      cells: sorted.map((h): GridCell => {
        const s = h.students.find((x) => x.studentId === studentId);
        if (!s) return { label: "Not assigned", text: "–", kind: "neutral" };
        const kind = gridKind(s);
        return { label: itemLabel(s), text: cellText(s, kind), kind };
      }),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.studentId.localeCompare(b.studentId));
  return { columns: sorted.map((h) => ({ id: h.id, title: h.title, dueAt: h.dueAt })), rows };
}
