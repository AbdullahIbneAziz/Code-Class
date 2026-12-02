// dotenv cuts an unquoted value at "#", so BACKUP_PASSWORD=abc#def is read as "abc". That would make
// every zip use a different password than the teacher thinks. Rule: take the LAST non-comment
// BACKUP_PASSWORD= line (dotenv's last-wins); if its value is unquoted and contains '#', refuse.
// Messages never contain the value.
export const PASSWORD_QUOTE_HELP =
  "BACKUP_PASSWORD in the env file contains '#' without quotes, so it would be cut short. Wrap it in single quotes, e.g. BACKUP_PASSWORD='your passphrase', and run again.";

/** Returns an error message if the file's BACKUP_PASSWORD would be truncated, else null. */
export function backupPasswordProblem(fileText: string): string | null {
  let value: string | null = null;
  for (const line of fileText.split(/\r\n|\r|\n/)) {
    const m = /^[ \t]*(?:export[ \t]+)?BACKUP_PASSWORD[ \t]*=(.*)$/.exec(line);
    if (m) value = m[1].trim();
  }
  if (value === null || value.startsWith("'") || value.startsWith('"') || value.startsWith("`")) return null;
  return value.includes("#") ? PASSWORD_QUOTE_HELP : null;
}
