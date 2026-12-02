// pg_dump of the app's data (Decision 1). The connection never goes on the command line: the URL is
// split here and passed through PG* environment variables (libpq misreads a URL whose password holds an
// unencoded "@", and argv is visible to other processes). Every message is masked before it leaves.

export type DbConn = { host: string; port: string; database: string; user: string; password: string };

const BAD_URL = "DATABASE_URL is not a valid postgres:// connection string.";

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Splits a postgres URL at the LAST "@" (so a password may contain "@", ":" or "/"). */
export function parseDbUrl(url: string): DbConn {
  const m = /^postgres(?:ql)?:\/\/(.*)$/i.exec(url.trim());
  if (!m) throw new Error(BAD_URL);
  const rest = m[1];
  const at = rest.lastIndexOf("@");
  if (at < 0) throw new Error(BAD_URL);
  const userinfo = rest.slice(0, at);
  const hp = /^([^:/?]+)(?::(\d+))?(?:\/([^?]*))?/.exec(rest.slice(at + 1));
  const colon = userinfo.indexOf(":");
  if (!hp || colon < 0) throw new Error(BAD_URL);
  return {
    host: hp[1],
    port: hp[2] ?? "5432",
    database: hp[3] ? decode(hp[3]) : "postgres",
    user: decode(userinfo.slice(0, colon)),
    password: decode(userinfo.slice(colon + 1)),
  };
}

const SECRET_ENV = new Set(["BACKUP_PASSWORD", "SUPABASE_SERVICE_ROLE_KEY", "DATABASE_URL"]);

/** A copy of the environment without the secrets no child process needs (names compared case-insensitively). */
export function childEnv(base: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(base).filter(([k]) => !SECRET_ENV.has(k.toUpperCase()))) as NodeJS.ProcessEnv;
}

/** Child-process environment carrying the connection (SSL required, as the Supabase pooler expects). */
export function pgEnv(c: DbConn, base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...base,
    PGHOST: c.host,
    PGPORT: c.port,
    PGDATABASE: c.database,
    PGUSER: c.user,
    PGPASSWORD: c.password,
    PGSSLMODE: "require",
    PGCONNECT_TIMEOUT: "30",
  };
}

/** Replaces every secret (and each "@"-separated piece of 4+ characters, and URL-encoded forms) with ***. */
export function makeMasker(secrets: readonly (string | undefined)[]): (s: string) => string {
  const parts = new Set<string>();
  for (const s of secrets) {
    if (!s) continue;
    for (const v of [s, encodeURIComponent(s), ...s.split("@")]) if (v.length >= 4) parts.add(v);
  }
  const sorted = [...parts].sort((a, b) => b.length - a.length);
  return (text: string) => sorted.reduce((acc, p) => acc.split(p).join("***"), text);
}

/**
 * Data-only dump: every table in `public` (incl. app_meta), auth.users, auth.identities and the
 * migration history. NOT storage.objects (the restore re-creates those rows by uploading the files).
 * COPY format (pg_dump's default, as the Supabase CLI's --use-copy); no --disable-triggers (it needs
 * table ownership on restore; the restore sets session_replication_role = replica instead).
 * Note: pg_dump ignores --schema when --table is given, so public is selected as `public.*`.
 */
export function pgDumpArgs(outFile: string): string[] {
  return [
    "--data-only",
    "--no-owner",
    "--no-privileges",
    "--encoding=UTF8",
    "--table=public.*",
    "--table=auth.users",
    "--table=auth.identities",
    "--table=supabase_migrations.schema_migrations",
    "--exclude-table=storage.objects",
    `--file=${outFile}`,
  ];
}

export type Exec = (
  bin: string,
  args: string[],
  opts: { env: NodeJS.ProcessEnv },
) => Promise<{ stdout: string; stderr: string }>;

/** Runs pg_dump into outFile. Any failure is rethrown as "pg_dump failed: <masked text>". */
export async function runPgDump(o: {
  bin: string;
  databaseUrl: string;
  outFile: string;
  exec: Exec;
  log?: (msg: string) => void;
  extraSecrets?: string[];
}): Promise<void> {
  let conn: DbConn | null = null;
  try {
    conn = parseDbUrl(o.databaseUrl);
  } catch {
    throw new Error(BAD_URL);
  }
  const mask = makeMasker([o.databaseUrl, conn.password, `${conn.user}:${conn.password}`, ...(o.extraSecrets ?? [])]);
  try {
    const { stderr } = await o.exec(o.bin, pgDumpArgs(o.outFile), { env: pgEnv(conn, childEnv(process.env)) });
    const warn = stderr.trim();
    if (warn) o.log?.(mask(`pg_dump: ${warn}`));
  } catch (e) {
    const err = e as Error & { stderr?: string };
    const detail = [err.stderr?.trim(), err.message].filter(Boolean).join("\n");
    throw new Error(mask(`pg_dump failed: ${detail}`));
  }
}
