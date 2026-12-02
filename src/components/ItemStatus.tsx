import { StatusTag, type StatusKind } from "@/components/ui/StatusTag";
import { itemLabel } from "@/lib/homework/status";
import type { StudentItem } from "@/lib/homework/types";

/** Which tag colour a student's item gets; the words always say it too. */
export function itemKind(item: StudentItem): StatusKind {
  if (item.isMarked) return "ok";
  if (item.isExcused) return "excused";
  if (item.actionState === "missed" || (item.actionState === "done" && item.isLate)) return "late";
  if (item.actionState === "done") return "info";
  if (item.actionState === "hidden") return "neutral";
  return "open";
}

/** The status tag with the same words as before (`itemLabel`). */
export function ItemStatusTag({ item }: { item: StudentItem }) {
  return <StatusTag kind={itemKind(item)}>{itemLabel(item)}</StatusTag>;
}
