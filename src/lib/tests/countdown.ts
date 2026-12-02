const TIERS = [
  { ms: 60_000, label: "1 minute" },
  { ms: 300_000, label: "5 minutes" },
  { ms: 600_000, label: "10 minutes" },
] as const;

const pad = (n: number) => String(n).padStart(2, "0");

/** Countdown text and upload warning for the time left. Pure: the caller supplies the clock. */
export function countdownView(msLeft: number, endClock: string): { text: string; warning: string | null; ended: boolean } {
  if (msLeft <= 0) return { text: "0:00", warning: null, ended: true };
  const total = Math.ceil(msLeft / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const text = h >= 1 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  const tier = TIERS.find((t) => msLeft <= t.ms);
  const warning = tier
    ? `Less than ${tier.label} left. Upload now. Uploads that finish after ${endClock} will not be accepted.`
    : null;
  return { text, warning, ended: false };
}

const DAY = 86_400_000;

/** The "Starts in …" text: whole days (rounded down) while more than a day away, then the clock. */
export function startsInText(msLeft: number): string {
  if (msLeft > DAY) {
    const days = Math.floor(msLeft / DAY);
    return days === 1 ? "1 day" : `${days} days`;
  }
  return countdownView(msLeft, "").text;
}
