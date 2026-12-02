import type { ReactNode } from "react";

type Tone = "plain" | "raised" | "highlight" | "once" | "muted";

const tones: Record<Tone, string> = {
  plain: "bg-surface shadow-hard-sm",
  raised: "bg-surface shadow-hard-lg",
  highlight: "bg-sun-soft shadow-hard",
  once: "border-dashed bg-sun-soft",
  muted: "bg-info",
};

export function Card({
  tone = "plain",
  as: Tag = "div",
  className,
  children,
  "aria-label": ariaLabel,
}: {
  tone?: Tone;
  as?: "section" | "article" | "div" | "li";
  className?: string;
  children?: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <Tag aria-label={ariaLabel} className={`rounded-[22px] border-2 border-outline p-4 text-ink sm:p-5 ${tones[tone]}${className ? ` ${className}` : ""}`}>
      {children}
    </Tag>
  );
}
