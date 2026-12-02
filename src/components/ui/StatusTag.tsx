import type { ReactNode } from "react";

export type StatusKind = "ok" | "late" | "mark" | "open" | "excused" | "info" | "danger" | "neutral";

const kinds: Record<StatusKind, string> = {
  ok: "border-solid bg-ok text-on-fill",
  late: "border-solid bg-late-soft text-ink cc-hatch",
  mark: "border-solid bg-sun text-on-fill",
  open: "border-dashed bg-surface text-ink",
  excused: "border-solid bg-lilac text-on-fill",
  info: "border-solid bg-info text-ink",
  danger: "border-solid bg-danger-soft text-danger-text",
  neutral: "border-solid bg-surface text-secondary",
};

export function StatusTag({ kind, children }: { kind: StatusKind; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-lg border-2 border-outline px-2 py-0.5 font-mono text-xs font-bold uppercase ${kinds[kind]}`}
    >
      {children}
    </span>
  );
}
