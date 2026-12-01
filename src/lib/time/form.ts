import { parseUkLocal, type UkZone } from "./uk";

export type UkFieldResult =
  | { ok: true; instant: Date | null }
  | { ok: false; message: string; needsZoneChoice?: true };

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function readUkField(
  fd: FormData,
  name: "visibleFrom" | "due" | "start" | "end",
  opts: { optional: boolean },
): UkFieldResult {
  const date = text(fd, `${name}Date`);
  const time = text(fd, `${name}Time`);
  if (!date && !time && opts.optional) return { ok: true, instant: null };
  const z = text(fd, `${name}Zone`);
  const choice: UkZone | undefined = z === "BST" || z === "GMT" ? z : undefined;
  const r = parseUkLocal(date, time, choice);
  if (r.ok) return { ok: true, instant: r.instant };
  return r.reason === "ambiguous"
    ? { ok: false, message: r.message, needsZoneChoice: true }
    : { ok: false, message: r.message };
}

type UkFieldName = Parameters<typeof readUkField>[1];

/**
 * Reads several UK fields at once, collecting every zone choice before reporting a failure, so one submit
 * shows every BST/GMT question. `optional(name)`: a blank field is allowed and becomes `null`.
 */
export function readUkFields<N extends UkFieldName>(
  fd: FormData,
  names: readonly N[],
  optional: (name: N) => boolean,
): { ok: true; values: Record<N, string | null> } | { ok: false; message: string; zoneChoice?: N[] } {
  const results = names.map((n) => readUkField(fd, n, { optional: optional(n) }));
  const zoneChoice = names.filter((_, i) => {
    const r = results[i];
    return !r.ok && r.needsZoneChoice;
  });
  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    const first = failed.find((x) => !x.ok && !x.needsZoneChoice) ?? failed[0];
    const message = !first.ok ? first.message : "Please enter a valid date and time.";
    return zoneChoice.length ? { ok: false, message, zoneChoice } : { ok: false, message };
  }
  const values = {} as Record<N, string | null>;
  names.forEach((n, i) => {
    const r = results[i];
    values[n] = r.ok && r.instant ? r.instant.toISOString() : null;
  });
  return { ok: true, values };
}
