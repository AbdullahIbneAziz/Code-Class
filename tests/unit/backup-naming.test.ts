import { describe, expect, it } from "vitest";
import { backupFileName, freeBackupName, retentionToDelete } from "../../scripts/lib/backup/retention";

describe("backup file names", () => {
  it("backupFileName uses the UK date", () => {
    // 23:30 UTC on 31 Mar 2026 is 00:30 BST on 1 Apr in the UK.
    expect(backupFileName(new Date("2026-03-31T23:30:00Z"))).toBe("codeclass-backup-2026-04-01.zip");
    // Winter: UK = UTC.
    expect(backupFileName(new Date("2026-12-06T15:00:00Z"))).toBe("codeclass-backup-2026-12-06.zip");
    expect(backupFileName(new Date("2026-12-06T23:59:00Z"))).toBe("codeclass-backup-2026-12-06.zip");
    // Sunday 21:00 in Dhaka (UTC+6) is 15:00 UTC: still the same UK date.
    expect(backupFileName(new Date("2026-12-06T15:00:00+06:00"))).toBe("codeclass-backup-2026-12-06.zip");
  });

  it("a second backup on the same day gets -2, then -3", () => {
    const now = new Date("2026-12-06T15:00:00Z");
    expect(freeBackupName(now, [])).toBe("codeclass-backup-2026-12-06.zip");
    expect(freeBackupName(now, ["codeclass-backup-2026-12-06.zip"])).toBe("codeclass-backup-2026-12-06-2.zip");
    expect(freeBackupName(now, ["codeclass-backup-2026-12-06.zip", "codeclass-backup-2026-12-06-2.zip"])).toBe(
      "codeclass-backup-2026-12-06-3.zip",
    );
    // Case-insensitive (Windows file names).
    expect(freeBackupName(now, ["CODECLASS-BACKUP-2026-12-06.ZIP"])).toBe("codeclass-backup-2026-12-06-2.zip");
  });
});

describe("retention", () => {
  const weekly = (n: number) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.UTC(2026, 0, 4 + 7 * i));
      return `codeclass-backup-${d.toISOString().slice(0, 10)}.zip`;
    });

  it("retentionToDelete keeps the newest 12", () => {
    const files = weekly(15);
    const shuffled = [files[3], files[14], files[0], ...files.slice(4, 14), files[1], files[2]];
    expect(retentionToDelete(shuffled, 12).sort()).toEqual(files.slice(0, 3).sort());
    expect(retentionToDelete(weekly(12), 12)).toEqual([]);
    expect(retentionToDelete(weekly(5), 12)).toEqual([]);
    expect(retentionToDelete([], 12)).toEqual([]);
  });

  it("same-day suffixes count as newer, and other files are never touched", () => {
    const files = [
      "codeclass-backup-2026-01-04.zip",
      "codeclass-backup-2026-01-04-2.zip",
      "codeclass-backup-2026-01-04-10.zip",
      "codeclass-backup-2026-01-11.zip",
      "notes.txt",
      "codeclass-backup-2026-01-04.zip.tmp",
      "backup.log",
      "desktop.ini",
    ];
    expect(retentionToDelete(files, 2).sort()).toEqual(["codeclass-backup-2026-01-04-2.zip", "codeclass-backup-2026-01-04.zip"]);
  });
});
