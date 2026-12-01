import { describe, expect, it } from "vitest";
import { isDueForDeletion, retentionDueAt } from "@/lib/accounts/retention";

describe("retention", () => {
  it("retentionDueAt adds 12 calendar months; leap day; isDueForDeletion boundary (exactly 12 months = due)", () => {
    expect(retentionDueAt("2025-03-15T10:30:00.000Z").toISOString()).toBe("2026-03-15T10:30:00.000Z");
    // Date.setUTCMonth rules: 29 Feb 2024 + 12 months overflows to 1 Mar 2025.
    expect(retentionDueAt("2024-02-29T08:00:00.000Z").toISOString()).toBe("2025-03-01T08:00:00.000Z");
    expect(retentionDueAt("2025-12-31T23:59:59.000Z").toISOString()).toBe("2026-12-31T23:59:59.000Z");

    const due = retentionDueAt("2025-03-15T10:30:00.000Z").getTime();
    expect(isDueForDeletion("2025-03-15T10:30:00.000Z", due - 1)).toBe(false);
    expect(isDueForDeletion("2025-03-15T10:30:00.000Z", due)).toBe(true);
    expect(isDueForDeletion("2025-03-15T10:30:00.000Z", due + 1)).toBe(true);
    expect(isDueForDeletion(null, due + 1)).toBe(false);
  });
});
