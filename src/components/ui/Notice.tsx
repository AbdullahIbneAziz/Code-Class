import type { ReactNode } from "react";

const tones = {
  error: "border-danger bg-danger-soft",
  ok: "border-outline bg-ok-soft",
  warn: "border-outline bg-sun-soft",
  once: "border-dashed border-outline bg-sun-soft",
} as const;

export function Notice({
  tone,
  title,
  children,
  role,
  id,
}: {
  tone: keyof typeof tones;
  title?: ReactNode;
  children?: ReactNode;
  role?: "alert" | "status";
  id?: string;
}) {
  return (
    <div id={id} role={role} className={`rounded-[14px] border-2 p-3 text-ink ${tones[tone]}`}>
      {title ? <p className="font-display font-bold">{title}</p> : null}
      {children ? <div className={title ? "mt-1" : ""}>{children}</div> : null}
    </div>
  );
}
