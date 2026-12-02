// dotenv cuts an unquoted value at "#", so BACKUP_PASSWORD=abc#def is read as "abc". That would make
// every zip use a different password than the teacher thinks. This compares the raw line with what dotenv
// parsed and refuses on a difference. Messages never contain the value.
import { parse } from "dotenv";

export const PASSWORD_QUOTE_HELP =
  "BACKUP_PASSWORD in the env file is cut short by dotenv (a '#' ends an unquoted value). Wrap it in single quotes, e.g. BACKUP_PASSWORD='your passphrase', and run again.";

function stripOneQuoteLayer(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && (t[0] === "'" || t[0] === '"' || t[0] === "`") && t[t.length - 1] === t[0]) return t.slice(1, -1);
  return t;
}

/** Returns the checked BACKUP_PASSWORD from env-file text (undefined if absent), or an error. */
export function checkedBackupPassword(fileText: string): { ok: true; value: string | undefined } | { ok: false; error: string } {
  const parsed = parse(fileText).BACKUP_PASSWORD;
  const m = /^[ \t]*(?:export[ \t]+)?BACKUP_PASSWORD[ \t]*=(.*)$/m.exec(fileText.replace(/\r\n?/g, "\n"));
  if (!m) return { ok: true, value: parsed || undefined };
  const raw = stripOneQuoteLayer(m[1]);
  if (raw !== (parsed ?? "")) return { ok: false, error: PASSWORD_QUOTE_HELP };
  return { ok: true, value: parsed || undefined };
}
