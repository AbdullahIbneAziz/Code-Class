import { formatBd, formatUkWithZone } from "@/lib/time/uk";
import { muted, mutedFaint } from "@/lib/ui/styles";

export function UkTime({ at, teacher = false }: { at: string; teacher?: boolean }) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  return (
    <time dateTime={d.toISOString()}>
      {formatUkWithZone(d)} <span className={`text-xs ${mutedFaint}`}>UK time</span>
      {teacher && <span className={`text-xs ${muted}`}> · {formatBd(d)} BD</span>}
    </time>
  );
}
