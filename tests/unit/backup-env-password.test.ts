import { describe, expect, it } from "vitest";
import { backupPasswordProblem } from "../../scripts/lib/backup/env-password";

describe("backupPasswordProblem", () => {
  it("accepts a plain value, with export and CRLF", () => {
    expect(backupPasswordProblem("A=1\r\nexport BACKUP_PASSWORD=plainpass\r\n")).toBeNull();
  });
  it("accepts a single-quoted value containing #", () => {
    expect(backupPasswordProblem("BACKUP_PASSWORD='pa#ss word'\nB=2")).toBeNull();
  });
  it("accepts a quoted value followed by an inline comment", () => {
    expect(backupPasswordProblem("BACKUP_PASSWORD='pw' # note")).toBeNull();
  });
  it("accepts a double-quoted value with \n", () => {
    expect(backupPasswordProblem('BACKUP_PASSWORD="line\nbreak#x"')).toBeNull();
  });
  it("refuses an unquoted value containing # without printing it", () => {
    const e = backupPasswordProblem("BACKUP_PASSWORD=abc#secretpart\n");
    expect(e).toContain("single quotes");
    expect(e).not.toContain("secretpart");
    expect(e).not.toContain("abc");
  });
  it("last line wins", () => {
    expect(backupPasswordProblem("BACKUP_PASSWORD=bad#one\nBACKUP_PASSWORD='good#two'")).toBeNull();
    expect(backupPasswordProblem("BACKUP_PASSWORD='good'\nBACKUP_PASSWORD=bad#two")).not.toBeNull();
  });
  it("ignores commented lines and absence", () => {
    expect(backupPasswordProblem("# BACKUP_PASSWORD=a#b\nX=1")).toBeNull();
    expect(backupPasswordProblem("A=1")).toBeNull();
  });
});
