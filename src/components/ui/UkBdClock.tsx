"use client";

import { useEffect, useState } from "react";
import { BD_TZ, UK_TZ } from "@/lib/time/uk";

const hhmm = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

/** "14:32 UK · 20:32 BD" (24-hour). Pure, so it can be unit-tested. */
export function clockText(at: Date): string {
  return `${hhmm(at, UK_TZ)} UK · ${hhmm(at, BD_TZ)} BD`;
}

/** Small live clock for the teacher header. Renders nothing until mounted (no server/client time mismatch). */
export function UkBdClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  if (!now) return null;
  return (
    <span
      role="img"
      aria-label={`UK time ${hhmm(now, UK_TZ)}, Bangladesh time ${hhmm(now, BD_TZ)}`}
      className="hidden whitespace-nowrap rounded-xl border-2 border-white/25 px-3 py-1.5 font-mono text-sm font-semibold text-white sm:inline-block"
    >
      {clockText(now)}
    </span>
  );
}
