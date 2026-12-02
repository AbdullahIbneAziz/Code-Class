import { describe, expect, it } from "vitest";
import { clockText } from "@/components/ui/UkBdClock";

describe("clockText", () => {
  it("shows UK (BST) and Bangladesh time in summer", () => {
    expect(clockText(new Date("2026-07-01T13:32:00Z"))).toBe("14:32 UK · 19:32 BD");
  });
  it("shows UK (GMT) and Bangladesh time in winter", () => {
    expect(clockText(new Date("2026-12-02T14:32:00Z"))).toBe("14:32 UK · 20:32 BD");
  });
  it("uses 24-hour time around midnight", () => {
    expect(clockText(new Date("2026-12-02T00:05:00Z"))).toBe("00:05 UK · 06:05 BD");
  });
});
