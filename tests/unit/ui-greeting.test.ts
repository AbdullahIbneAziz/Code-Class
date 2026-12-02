import { describe, expect, it } from "vitest";
import { partOfDay } from "@/lib/ui/greeting";

describe("partOfDay", () => {
  it("uses the local hour in the given zone", () => {
    expect(partOfDay(new Date("2026-12-02T03:00:00Z"), "Asia/Dhaka")).toBe("Morning");
    expect(partOfDay(new Date("2026-12-02T08:00:00Z"), "Asia/Dhaka")).toBe("Afternoon");
    expect(partOfDay(new Date("2026-12-02T14:00:00Z"), "Asia/Dhaka")).toBe("Evening");
  });
  it("has the 5 / 12 / 17 boundaries", () => {
    const at = (h: number) => partOfDay(new Date(Date.UTC(2026, 11, 2, h)), "UTC");
    expect([at(4), at(5), at(11), at(12), at(16), at(17), at(0)]).toEqual([
      "Evening", "Morning", "Morning", "Afternoon", "Afternoon", "Evening", "Evening",
    ]);
  });
});

import { weekOfLabel } from "@/lib/ui/greeting";
describe("weekOfLabel", () => {
  it("is the Monday of the week, in the zone", () => {
    expect(weekOfLabel(new Date("2026-12-02T10:00:00Z"), "Europe/London")).toBe("30 November");
    expect(weekOfLabel(new Date("2026-12-06T23:30:00Z"), "Europe/London")).toBe("30 November");
    expect(weekOfLabel(new Date("2026-12-07T00:30:00Z"), "Europe/London")).toBe("7 December");
  });
});
