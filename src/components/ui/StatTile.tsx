import Link from "next/link";
import type { ReactNode } from "react";

const tones = { plain: "bg-surface text-ink", sun: "bg-sun text-on-fill", late: "bg-late text-on-fill" } as const;

export function StatTile({
  label,
  value,
  sub,
  tone = "plain",
  href,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: keyof typeof tones;
  href?: string;
}) {
  const cls = `block min-h-11 rounded-[18px] border-2 border-outline p-4 shadow-hard-sm ${tones[tone]}`;
  const body = (
    <>
      <span className="block font-mono text-xs font-bold uppercase tracking-wider">{label}</span>
      <span className="mt-1 block font-display text-4xl font-extrabold leading-none tracking-[-0.03em]">{value}</span>
      {sub ? <span className="mt-2 block text-sm">{sub}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className={`${cls} hover:brightness-95`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
