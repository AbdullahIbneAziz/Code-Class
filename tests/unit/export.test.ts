import { describe, expect, it } from "vitest";
import { exportFileName, itemsCsv, profileCsv, toCsv, zipPath } from "@/lib/export/build";
import { formatUkCsv } from "@/lib/time/uk";
import type { StudentItem } from "@/lib/homework/types";

const base: StudentItem = {
  assignmentId: "a1",
  studentId: "s1",
  studentName: "t_Kid",
  kind: "homework",
  title: "t_Loops",
  instructions: null,
  maxMarks: 10,
  visibleFrom: "2026-11-01T09:00:00Z",
  effectiveOpensAt: "2026-11-02T09:00:00Z",
  effectiveDueAt: "2026-11-09T21:30:00Z",
  actionState: "pending",
  isExcused: false,
  hasSubmission: false,
  isLate: false,
  isMarked: false,
  submittedAt: null,
  submissionName: null,
  submissionPath: null,
  revision: null,
  submissionId: null,
  mark: null,
  feedback: null,
  markedAt: null,
  scoreRatio: null,
  solutionUnlockedForAll: false,
  studentIsActive: true,
};

describe("export", () => {
  it("zip paths are unique and safe; CSV quotes commas, quotes and newlines", () => {
    const taken = new Set<string>();
    const a = zipPath(1, 'Intro: a/b "q"?', "work.ipynb", taken);
    const b = zipPath(1, 'Intro: a/b "q"?', "work.ipynb", taken);
    const c = zipPath(1, 'Intro: a/b "q"?', "work.ipynb", taken);
    const d = zipPath(12, "Second", "a<b>|c.py", taken);
    expect(a).toBe("files/01 Intro_ a_b _q__/work.ipynb");
    expect(b).toBe("files/01 Intro_ a_b _q__/work (2).ipynb");
    expect(c).toBe("files/01 Intro_ a_b _q__/work (3).ipynb");
    expect(d).toBe("files/12 Second/a_b__c.py");
    expect(new Set([a, b, c, d]).size).toBe(4);
    expect(a).not.toMatch(/[:*?"<>|\\]/);

    expect(toCsv(["A", "B"], [['x,"y"', "line1\nline2"], [null, 3]])).toBe(
      '\uFEFFA,B\r\n"x,""y""","line1\nline2"\r\n,3\r\n',
    );
  });

  it("zip path parts drop trailing dots and spaces and are capped at 80 characters (extension kept)", () => {
    const taken = new Set<string>();
    expect(zipPath(1, "Revision...", "notes.py", taken)).toBe("files/01 Revision/notes.py");
    expect(zipPath(2, "Ends with space ", "work. ", taken)).toBe("files/02 Ends with space/work");
    expect(zipPath(3, "...", ". .", taken)).toBe("files/03 item/file");
    const long = "x".repeat(200);
    const p = zipPath(4, long, `${"y".repeat(200)}.ipynb`, taken);
    const [, dir, file] = p.split("/");
    expect(dir).toBe(`04 ${"x".repeat(80)}`);
    expect(file).toBe(`${"y".repeat(74)}.ipynb`);
    expect(file.length).toBe(80);
    // Capping that exposes a trailing space or dot strips it too.
    const q = zipPath(5, `${"a".repeat(79)} b`, `${"c".repeat(76)}.${"d".repeat(10)}.py`, taken);
    expect(q.split("/")[1]).toBe(`05 ${"a".repeat(79)}`);
    expect(q.split("/")[2]).toBe(`${"c".repeat(76)}.py`);
    for (const part of [p, q].flatMap((x) => x.split("/"))) expect(part).not.toMatch(/[. ]$/);
  });

  it("itemsCsv maps an excused item, a late marked item and an unsubmitted item", () => {
    const excused: StudentItem = { ...base, assignmentId: "a0", title: "Ex", actionState: "excused", isExcused: true };
    const late: StudentItem = {
      ...base,
      title: "Late, one",
      actionState: "done",
      hasSubmission: true,
      isLate: true,
      isMarked: true,
      submittedAt: "2026-11-10T10:05:00Z",
      mark: 7.5,
      feedback: 'Good "job"',
      markedAt: "2026-11-11T12:00:00Z",
      kind: "test",
    };
    const open: StudentItem = { ...base, title: "Open", assignmentId: "a3" };
    const csv = itemsCsv([excused, late, open], new Map([["a1", "files/02 Late, one/w.ipynb"]]));
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe(
      "Type,Title,Show from,Start,Deadline or end,Status,Submitted at,Late,Mark,Out of,Feedback,Marked at,Excused,File",
    );
    expect(lines[1]).toBe("Homework,Ex,2026-11-01 09:00,2026-11-02 09:00,2026-11-09 21:30,Excused,,,,10,,,Yes,");
    expect(lines[2]).toBe(
      'Class test,"Late, one",2026-11-01 09:00,2026-11-02 09:00,2026-11-09 21:30,Submitted · Late · Marked 7.5/10,2026-11-10 10:05,Yes,7.5,10,"Good ""job""",2026-11-11 12:00,No,"files/02 Late, one/w.ipynb"',
    );
    expect(lines[3]).toBe("Homework,Open,2026-11-01 09:00,2026-11-02 09:00,2026-11-09 21:30,Pending,,,,10,,,No,");
    expect(profileCsv({
      username: "kid", displayName: "Kid", joinedAt: "2026-06-01T10:00:00Z", lastSeenAt: null, isActive: false,
      deactivatedAt: "2026-07-01T10:00:00Z",
    })).toBe(
      "\uFEFFUsername,Display name,Joined,Last login,Active,Deactivated on\r\nkid,Kid,2026-06-01 11:00,,No,2026-07-01 11:00\r\n",
    );
  });

  it("exportFileName uses the UK date near midnight", () => {
    // 23:30 UTC on 30 Jun is 00:30 BST on 1 Jul.
    expect(exportFileName("kid", new Date("2026-06-30T23:30:00Z"))).toBe("codeclass-kid-2026-07-01.zip");
    expect(exportFileName("kid", new Date("2026-12-01T23:30:00Z"))).toBe("codeclass-kid-2026-12-01.zip");
    expect(formatUkCsv(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01 00:30");
  });
});
