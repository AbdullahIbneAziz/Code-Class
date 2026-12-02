import { describe, expect, it } from "vitest";
import { itemKind } from "@/components/ItemStatus";

const base = { isExcused: false, actionState: "pending", hasSubmission: false, isLate: false, isMarked: false } as const;
const kind = (o: Partial<Parameters<typeof itemKind>[0]>) => itemKind({ ...base, ...o } as Parameters<typeof itemKind>[0]);

describe("itemKind", () => {
  it("maps every state to one tag colour", () => {
    expect(kind({})).toBe("open");
    expect(kind({ actionState: "upcoming" })).toBe("open");
    expect(kind({ actionState: "hidden" })).toBe("neutral");
    expect(kind({ isExcused: true, actionState: "excused" })).toBe("excused");
    expect(kind({ actionState: "missed" })).toBe("danger");
    expect(kind({ actionState: "done", hasSubmission: true })).toBe("info");
    expect(kind({ actionState: "done", hasSubmission: true, isMarked: true })).toBe("ok");
  });
  it("any late submission is late, marked or not", () => {
    expect(kind({ actionState: "done", hasSubmission: true, isLate: true })).toBe("late");
    expect(kind({ actionState: "done", hasSubmission: true, isLate: true, isMarked: true })).toBe("late");
  });
});
