"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Hidden for at least this long before a re-show refreshes (skips React's dev double-mount). */
const MIN_AWAY_MS = 1000;
/** A browser tab in the background for this long is refreshed when it comes back. */
const TAB_AWAY_MS = 5000;
/** pageshow and visibilitychange often fire together: a second refresh this soon after one is skipped. */
const DEDUPE_MS = 2000;

/**
 * Renders nothing. Next keeps visited pages alive in <Activity> and shows them again on Back/Forward
 * with the payload they had when they were left, so a status page (home, lists, progress) could still
 * list work the student has since handed in. Activity runs effect clean-ups when it hides a page and
 * re-runs the effects when it shows it again; this notes the hide and refreshes on the re-show.
 * It does the same when the browser tab comes back after a while.
 */
export function RefreshWhenReturning() {
  const router = useRouter();
  const hiddenAt = useRef<number | null>(null);
  const lastRefresh = useRef(0);

  useEffect(() => {
    const refresh = () => {
      if (Date.now() - lastRefresh.current < DEDUPE_MS) return;
      lastRefresh.current = Date.now();
      router.refresh();
    };
    if (hiddenAt.current !== null && Date.now() - hiddenAt.current >= MIN_AWAY_MS) refresh();
    hiddenAt.current = null;
    let tabHiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") tabHiddenAt = Date.now();
      else if (tabHiddenAt !== null && Date.now() - tabHiddenAt >= TAB_AWAY_MS) refresh();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) refresh(); // restored from the browser's own back/forward cache
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      hiddenAt.current = Date.now(); // Activity hid the page (or it unmounted)
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);

  return null;
}
