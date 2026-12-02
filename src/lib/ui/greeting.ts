export type PartOfDay = "Morning" | "Afternoon" | "Evening";

/** Local hour 5-11 Morning, 12-16 Afternoon, otherwise Evening, in the given IANA time zone. */
export function partOfDay(at: Date, timeZone: string): PartOfDay {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).formatToParts(at);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  return "Evening";
}
