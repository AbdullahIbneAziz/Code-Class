"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { countdownView, startsInText } from "@/lib/tests/countdown";
import { formatUkClock } from "@/lib/time/uk";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";

/** Browser time at which each `serverNow` value first reached this tab (one entry per server payload). */
const receivedAt = new Map<number, number>();

/**
 * When this payload first arrived here, by the browser clock. Recorded on first sight, not when an
 * effect runs: Next keeps visited pages alive in <Activity> and restores them on Back/Forward with
 * the OLD payload, so "now" on restore must not be taken as the moment `serverNow` was read.
 */
function arrivedAt(serverNow: number): number {
  let t = receivedAt.get(serverNow);
  if (t === undefined) {
    t = Date.now();
    receivedAt.set(serverNow, t);
    if (receivedAt.size > 50) receivedAt.delete(receivedAt.keys().next().value!);
  }
  return t;
}

/** A payload older than this is refreshed when the page is shown again. */
const STALE_MS = 5000;
/**
 * Before the start, refresh this often so a teacher's change to the times is picked up. Never while the test
 * is running: a refresh that fails makes Next load the whole page again, which would lose a chosen file.
 */
const POLL_MS = 60_000;
/** pageshow and visibilitychange often fire together: a second refresh this soon after one is skipped. */
const DEDUPE_MS = 2000;

/**
 * Countdown for a student's test. Time comes from the server's `serverNow`: the browser keeps
 * offset = serverNow - (when that payload arrived) and ticks with Date.now() + offset, so a wrong
 * computer clock changes nothing. `phase` is the server's phase for this payload ("upcoming" or
 * "running"); 1 s after its boundary the page is refreshed so the server re-decides what to show.
 * The first render uses `serverNow` only (matches the server HTML); ticking starts in an effect.
 */
export function TestClock({
  opensAt,
  dueAt,
  serverNow,
  phase,
}: {
  opensAt: string;
  dueAt: string;
  serverNow: number;
  phase: "upcoming" | "running";
}) {
  const router = useRouter();
  const lastRefresh = useRef(0);
  const [now, setNow] = useState(serverNow);
  const opens = new Date(opensAt).getTime();
  const due = new Date(dueAt).getTime();
  // Note the arrival during render: a payload can land while Activity hides the page (no effects then).
  if (typeof window !== "undefined") arrivedAt(serverNow);

  useEffect(() => {
    // Runs on mount and again each time Activity shows a restored page.
    const arrived = arrivedAt(serverNow);
    const offset = serverNow - arrived;
    const boundary = phase === "upcoming" ? opens : due;
    let crossed = false;
    // The new payload brings a new serverNow, which re-runs this effect.
    const refresh = () => {
      lastRefresh.current = Date.now();
      router.refresh();
    };
    const tick = () => {
      const n = Date.now() + offset;
      setNow(n);
      // One refresh per transition, 1 s after it: the server then recomputes the phase.
      if (!crossed && n >= boundary + 1000) {
        crossed = true;
        refresh();
      }
    };
    const refreshIfStale = () => {
      if (document.visibilityState !== "visible" || Date.now() - arrived <= STALE_MS) return;
      if (Date.now() - lastRefresh.current >= DEDUPE_MS) refresh();
    };
    tick(); // right away: a restored page must not show its old time until the next second
    if (!crossed) refreshIfStale(); // a restored (Back/Forward) page: let the server re-decide questions and uploads
    const id = setInterval(tick, 1000);
    const poll = phase === "upcoming" ? setInterval(refresh, POLL_MS) : undefined;
    const onShow = () => refreshIfStale();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      clearInterval(id);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [serverNow, phase, opens, due, router]);

  const endClock = formatUkClock(new Date(due));
  const big = "font-mono text-4xl font-bold leading-none tabular-nums sm:text-6xl";
  // role="timer" is not a live region: screen readers are not told every second. The warnings below are alerts.
  if (now < opens) {
    return (
      <Card tone="raised" className="mt-6">
        <p role="timer" data-testid="test-clock" className={big}>
          Starts in {startsInText(opens - now)}
        </p>
      </Card>
    );
  }
  const { text, warning, ended } = countdownView(due - now, endClock);
  return (
    <Card tone="raised" className="mt-6">
      <p role="timer" data-testid="test-clock" className={ended ? "font-display text-2xl font-extrabold" : big}>
        {ended ? "The test has ended." : `Time left: ${text}`}
      </p>
      {warning && (
        // Warn notice plus the coral outline: the wrapper's selector outranks the notice's own border colour.
        <div className="mt-4 [&>[role=alert]]:border-late">
          <Notice tone="warn" role="alert">
            <span className="font-semibold">{warning}</span>
          </Notice>
        </div>
      )}
    </Card>
  );
}
