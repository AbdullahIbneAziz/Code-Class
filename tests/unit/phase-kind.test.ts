import { describe, expect, it } from "vitest";
import { PHASE_KIND } from "@/lib/tests/phase";

describe("PHASE_KIND", () => {
  it("never uses yellow (mark means only 'to mark')", () => {
    expect(Object.values(PHASE_KIND)).not.toContain("mark");
    expect(PHASE_KIND.running).toBe("info");
  });
});
