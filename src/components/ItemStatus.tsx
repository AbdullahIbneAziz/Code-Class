import { StatusTag, type StatusKind } from "@/components/ui/StatusTag";
import { itemLabel } from "@/lib/homework/status";
import type { StudentItem } from "@/lib/homework/types";

/** Which tag colour a student's item gets, everywhere it is shown; the words always say it too. */
export function itemKind(
  item: Pick<StudentItem, "isExcused" | "actionState" | "hasSubmission" | "isLate" | "isMarked">,
): StatusKind {
  if (item.isExcused || item.actionState === "excused") return "excused";
  if (item.hasSubmission && item.isLate) return "late";
  if (item.isMarked) return "ok";
  if (item.hasSubmission || item.actionState === "done") return "info";
  if (item.actionState === "missed") return "danger";
  if (item.actionState === "hidden") return "neutral";
  return "open";
}

/** The status tag with the same words as before (`itemLabel`). */
export function ItemStatusTag({ item }: { item: StudentItem }) {
  return <StatusTag kind={itemKind(item)}>{itemLabel(item)}</StatusTag>;
}
