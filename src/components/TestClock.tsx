"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { countdownView } from "@/lib/tests/countdown";
import { formatUkClock } from "@/lib/time/uk";

/**
 * Countdown for a student's test. Time comes from the server's `serverNow`: on mount the browser stores
 * offset = serverNow - Date.now() and ticks with Date.now() + offset, so a wrong computer clock changes nothing.
 * The first render uses `serverNow` only (matches the server HTML); ticking starts in an effect.
 */
export function TestClock({ opensAt, dueAt, serverNow }: { opensAt: string; dueAt: string; serverNow: number }) {
  const router = useRouter();
  const [now, setNow] = useState(serverNow);
  const opens = new Date(opensAt).getTime();
  const due = new Date(dueAt).getTime();

  useEffect(() => {
    const offset = serverNow - Date.now();
    const wasUpcoming = serverNow < opens;
    let refreshed = false;
    const id = setInterval(() => {
      const n = Date.now() + offset;
      setNow(n);
      // One refresh per transition, 1 s after it: the server then recomputes the phase.
      const boundary = wasUpcoming ? opens : due;
      if (!refreshed && n >= boundary + 1000) {
        refreshed = true;
        clearInterval(id);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [serverNow, opens, due, router]);

  const endClock = formatUkClock(new Date(due));
  if (now < opens) {
    const { text } = countdownView(opens - now, endClock);
    return (
      <p aria-live="polite" data-testid="test-clock" className="mt-4 font-medium">
        Starts in {text}
      </p>
    );
  }
  const { text, warning, ended } = countdownView(due - now, endClock);
  return (
    <div className="mt-4">
      <p aria-live="polite" data-testid="test-clock" className="font-medium">
        {ended ? "The test has ended." : `Time left: ${text}`}
      </p>
      {warning && (
        <p role="alert" className="mt-2 rounded border border-amber-500 bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {warning}
        </p>
      )}
    </div>
  );
}
