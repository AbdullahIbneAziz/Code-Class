import { itemLabel } from "@/lib/homework/status";
import type { StudentItem } from "@/lib/homework/types";
import { formatUkCsv, toUkInputParts } from "@/lib/time/uk";

export type ExportProfile = {
  username: string;
  displayName: string;
  joinedAt: string;
  lastSeenAt: string | null;
  isActive: boolean;
  deactivatedAt: string | null;
};

type Cell = string | number | null;

const cell = (v: Cell): string => {
  if (v === null) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** UTF-8 BOM (Excel), CRLF line ends, RFC 4180 quoting. */
export function toCsv(header: string[], rows: Cell[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",") + "\r\n").join("");
}

const uk = (iso: string | null): string => (iso ? formatUkCsv(new Date(iso)) : "");

export function profileCsv(p: ExportProfile): string {
  return toCsv(
    ["Username", "Display name", "Joined", "Last login", "Active", "Deactivated on"],
    [[p.username, p.displayName, uk(p.joinedAt), uk(p.lastSeenAt), p.isActive ? "Yes" : "No", uk(p.deactivatedAt)]],
  );
}

/** `filePaths` maps assignment id to the item's path inside the ZIP (items without a file have none). */
export function itemsCsv(items: StudentItem[], filePaths: ReadonlyMap<string, string> = new Map()): string {
  return toCsv(
    [
      "Type", "Title", "Show from", "Start", "Deadline or end", "Status", "Submitted at",
      "Late", "Mark", "Out of", "Feedback", "Marked at", "Excused", "File",
    ],
    items.map((i) => [
      i.kind === "test" ? "Class test" : "Homework",
      i.title,
      uk(i.visibleFrom),
      uk(i.effectiveOpensAt),
      uk(i.effectiveDueAt),
      itemLabel(i),
      uk(i.submittedAt),
      i.submittedAt ? (i.isLate ? "Yes" : "No") : "",
      i.isMarked ? i.mark : null,
      i.maxMarks,
      i.isMarked ? i.feedback : null,
      uk(i.markedAt),
      i.isExcused ? "Yes" : "No",
      filePaths.get(i.assignmentId) ?? "",
    ]),
  );
}

const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]/g;
/** Longest folder or file name part (Windows rejects very long paths). */
const MAX_PART = 80;
/** Windows drops trailing dots and spaces from a name, so a path ending in them can't be extracted as written. */
const tidy = (s: string) => s.trim().replace(/[. ]+$/, "");
const safe = (s: string, fallback: string) => tidy(tidy(s.replace(UNSAFE, "_")).slice(0, MAX_PART)) || fallback;

/** Like safe(), but a long file name is shortened before its extension, which is kept. */
function safeFileName(s: string): string {
  const name = tidy(s.replace(UNSAFE, "_"));
  if (name.length <= MAX_PART) return name || "file";
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && name.length - dot <= 16 ? name.slice(dot) : "";
  const stem = tidy(name.slice(0, name.length - ext.length).slice(0, MAX_PART - ext.length));
  return stem ? `${stem}${ext}` : safe(name, "file");
}

/**
 * `files/{NN} {title}/{name}`, unsafe characters replaced, trailing dots/spaces removed, each part at most
 * 80 characters (a file name keeps its extension); a repeat gets " (2)", " (3)" before the extension.
 */
export function zipPath(index: number, title: string, originalName: string, taken: Set<string>): string {
  const dir = `files/${String(index).padStart(2, "0")} ${safe(title, "item")}`;
  const name = safeFileName(originalName);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let candidate = `${dir}/${name}`;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${dir}/${stem} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

export function exportFileName(username: string, now: Date): string {
  return `codeclass-${username}-${toUkInputParts(now).date}.zip`;
}
