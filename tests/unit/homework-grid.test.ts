import { describe, expect, it } from "vitest";
import { toGrid } from "@/lib/homework/grid";
import type { HomeworkStatus, StudentItem } from "@/lib/homework/types";

const item = (o: Partial<StudentItem>): StudentItem =>
  ({
    assignmentId: "a1",
    studentId: "s1",
    studentName: "t_name_a",
    maxMarks: 10,
    actionState: "pending",
    isExcused: false,
    hasSubmission: false,
    isLate: false,
    isMarked: false,
    mark: null,
    studentIsActive: true,
    ...o,
  }) as StudentItem;
const hw = (id: string, dueAt: string, students: StudentItem[]): HomeworkStatus => ({
  id,
  title: `t_${id}`,
  dueAt,
  solutionUploaded: false,
  solutionUnlockedForAll: false,
  students,
});
const done = { actionState: "done", hasSubmission: true } as const;

describe("toGrid", () => {
  it("orders columns oldest to newest and rows by name", () => {
    const g = toGrid([
      hw("new", "2026-03-02T00:00:00Z", [item({ studentId: "s2", studentName: "t_b" }), item({ studentId: "s1", studentName: "t_a" })]),
      hw("old", "2026-03-01T00:00:00Z", [item({ studentId: "s2", studentName: "t_b" }), item({ studentId: "s1", studentName: "t_a" })]),
    ]);
    expect(g.columns.map((c) => c.id)).toEqual(["old", "new"]);
    expect(g.rows.map((r) => r.name)).toEqual(["t_a", "t_b"]);
  });
  it("maps statuses to kinds and short text", () => {
    const g = toGrid([
      hw("h", "2026-03-01T00:00:00Z", [
        item({ studentId: "1", studentName: "a1", ...done, isMarked: true, mark: 7 }),
        item({ studentId: "2", studentName: "a2", ...done, isLate: true }),
        item({ studentId: "3", studentName: "a3", ...done, isLate: true, isMarked: true, mark: 5 }),
        item({ studentId: "4", studentName: "a4", ...done }),
        item({ studentId: "5", studentName: "a5" }),
        item({ studentId: "6", studentName: "a6", actionState: "excused", isExcused: true }),
        item({ studentId: "7", studentName: "a7", actionState: "missed" }),
      ]),
    ]);
    const c = g.rows.map((r) => r.cells[0]);
    expect(c.map((x) => x.kind)).toEqual(["ok", "late", "late", "mark", "open", "excused", "danger"]);
    expect(c.map((x) => x.text)).toEqual(["7/10", "LATE", "LATE 5/10", "MARK", "·", "EXC", "OVERDUE"]);
    expect(c[0].label).toContain("Marked 7/10");
  });
  it("flags inactive students and fills gaps", () => {
    const g = toGrid([
      hw("h1", "2026-03-01T00:00:00Z", [item({ studentId: "s1", studentName: "t_a", studentIsActive: false })]),
      hw("h2", "2026-03-02T00:00:00Z", [item({ studentId: "s2", studentName: "t_b" })]),
    ]);
    expect(g.rows[0].inactive).toBe(true);
    expect(g.rows[1].inactive).toBe(false);
    expect(g.rows[0].cells[1]).toEqual({ label: "Not assigned", text: "–", kind: "neutral" });
  });
});
