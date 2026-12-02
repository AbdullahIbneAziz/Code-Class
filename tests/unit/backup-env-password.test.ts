import { describe, expect, it } from "vitest";
import { checkedBackupPassword } from "../../scripts/lib/backup/env-password";

describe("checkedBackupPassword", () => {
  it("accepts a plain value", () => {
    expect(checkedBackupPassword("A=1\nBACKUP_PASSWORD=plainpass\n")).toEqual({ ok: true, value: "plainpass" });
  });
  it("accepts a single-quoted value containing #", () => {
    expect(checkedBackupPassword("BACKUP_PASSWORD='pa#ss word'\r\nB=2")).toEqual({ ok: true, value: "pa#ss word" });
  });
  it("refuses an unquoted value containing # without printing it", () => {
    const r = checkedBackupPassword("BACKUP_PASSWORD=abc#secretpart\n");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("single quotes");
      expect(r.error).not.toContain("secretpart");
    }
  });
  it("is fine when the key is absent", () => {
    expect(checkedBackupPassword("A=1")).toEqual({ ok: true, value: undefined });
  });
});
