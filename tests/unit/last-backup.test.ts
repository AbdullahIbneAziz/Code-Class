import { describe, expect, it } from "vitest";
import { lastBackupView } from "@/lib/maintenance/last-backup";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

describe("lastBackupView", () => {
  it("never when missing or garbage", () => {
    expect(lastBackupView(null, NOW)).toEqual({ text: "Last backup: never — overdue", level: "red" });
    expect(lastBackupView("nonsense", NOW).level).toBe("red");
  });
  it("today and 1 day", () => {
    expect(lastBackupView(daysAgo(0), NOW)).toEqual({ text: "Last backup: today", level: "ok" });
    expect(lastBackupView(daysAgo(1), NOW)).toEqual({ text: "Last backup: 1 day ago", level: "ok" });
  });
  it("7 ok, 8 amber, 13 amber, 14 red", () => {
    expect(lastBackupView(daysAgo(7), NOW)).toEqual({ text: "Last backup: 7 days ago", level: "ok" });
    expect(lastBackupView(daysAgo(8), NOW)).toEqual({ text: "Last backup: 8 days ago — overdue", level: "amber" });
    expect(lastBackupView(daysAgo(13), NOW).level).toBe("amber");
    expect(lastBackupView(daysAgo(14), NOW)).toEqual({ text: "Last backup: 14 days ago — overdue", level: "red" });
  });
  it("counts UK calendar days, not 24-hour blocks", () => {
    // 23:30 UK last night vs 00:30 UK this morning: 1 hour apart, 1 calendar day
    expect(lastBackupView("2026-12-01T23:30:00Z", Date.parse("2026-12-02T00:30:00Z")).text).toBe("Last backup: 1 day ago");
  });
  it("a future timestamp counts as today", () => {
    expect(lastBackupView(new Date(NOW + 5 * 86_400_000).toISOString(), NOW)).toEqual({
      text: "Last backup: today",
      level: "ok",
    });
  });
});
