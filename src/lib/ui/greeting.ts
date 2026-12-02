export type PartOfDay = "Morning" | "Afternoon" | "Evening";

/** Local hour 5-11 Morning, 12-16 Afternoon, otherwise Evening, in the given IANA time zone. */
export function partOfDay(at: Date, timeZone: string): PartOfDay {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).formatToParts(at);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  return "Evening";
}

/** "19 October": the Monday of the week containing `at`, in the given IANA time zone. */
export function weekOfLabel(at: Date, timeZone: string): string {
  const get = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...opts, timeZone });
  const parts = get({ year: "numeric", month: "numeric", day: "numeric", weekday: "short" }).formatToParts(at);
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const back = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(v("weekday"));
  const monday = new Date(Date.UTC(Number(v("year")), Number(v("month")) - 1, Number(v("day")) - Math.max(back, 0)));
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(monday);
}
