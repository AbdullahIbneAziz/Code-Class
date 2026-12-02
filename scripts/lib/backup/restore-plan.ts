// Pure parts of `npm run restore` (Decision 3, Review Focus 3): argument parsing, the safety gates,
// the load plan built from data.sql, the migration-history comparison and the SQL the restore runs.
// Nothing here touches a database, a file or the network, so every gate is unit-tested.
import { LIVE_PROJECT_REF } from "../../../tests/env";
import { parseDbUrl } from "./dump";
import { projectRefFromUrl } from "./manifest";

/** The only name `--target` accepts. */
export const RESTORE_TARGET = "codeclass-test";
/**
 * The codeclass-test project ref (not a secret: it is only a name). The restore refuses every other
 * project, so it is an allow-list on top of the live-ref deny-list.
 */
export const TEST_PROJECT_REF = "ugfdvclccrfbazolmvsw";
/** What the person has to type at the prompt (unless --yes). */
export const CONFIRM_WORD = "RESTORE";

type Env = Record<string, string | undefined>;
type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export type RestoreArgs = { zip?: string; target?: string; yes: boolean; resetOnly: boolean };

export const USAGE =
  "Usage: npm run restore -- --zip <backup.zip> --target codeclass-test [--yes]\n" +
  "       npm run restore -- --reset-only --target codeclass-test [--yes]";

export function parseRestoreArgs(argv: readonly string[]): Result<RestoreArgs> {
  const out: RestoreArgs = { yes: false, resetOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value.`);
      return v;
    };
    try {
      if (a === "--zip") out.zip = value();
      else if (a === "--target") out.target = value();
      else if (a === "--yes") out.yes = true;
      else if (a === "--reset-only") out.resetOnly = true;
      else return { ok: false, error: `Unknown argument ${a}.\n${USAGE}` };
    } catch (e) {
      return { ok: false, error: `${(e as Error).message}\n${USAGE}` };
    }
  }
  if (out.resetOnly && out.zip) return { ok: false, error: `--zip and --reset-only cannot be used together.\n${USAGE}` };
  if (!out.resetOnly && !out.zip) return { ok: false, error: `--zip <backup.zip> is required.\n${USAGE}` };
  return { ok: true, value: out };
}

export type RestoreTargetEnv = { supabaseUrl: string; serviceRoleKey: string; databaseUrl: string; projectRef: string };

/**
 * The project gate, checked first and again inside runRestore. Refuses when the URL or DATABASE_URL
 * contains the live ref (Review Focus 3), when they point at different projects, and when the project is
 * not codeclass-test. Messages never contain the values.
 */
export function checkRestoreTarget(e: Env): Result<RestoreTargetEnv> {
  const url = e.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const db = e.DATABASE_URL ?? "";
  const key = e.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (url.includes(LIVE_PROJECT_REF) || db.includes(LIVE_PROJECT_REF)) {
    return { ok: false, error: "Refusing: the restore target is the LIVE project. A restore only ever writes into codeclass-test." };
  }
  if (!url || !db || !key) {
    return { ok: false, error: "NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL must be set in .env.test.local." };
  }
  let projectRef: string;
  try {
    projectRef = projectRefFromUrl(url);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  if (dbProjectRef(db) !== projectRef) return { ok: false, error: "Refusing: DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL point at different projects." };
  if (projectRef !== TEST_PROJECT_REF) return { ok: false, error: "Refusing: the restore target is not the codeclass-test project." };
  return { ok: true, value: { supabaseUrl: url, serviceRoleKey: key, databaseUrl: db, projectRef } };
}

/**
 * The project ref a Supabase DATABASE_URL connects to, parsed exactly: the pooler user `postgres.<ref>`
 * (host *.pooler.supabase.com) or the direct host `db.<ref>.supabase.co`. Null for anything else, so a
 * ref that merely appears somewhere in the URL (e.g. inside the password) never counts.
 */
export function dbProjectRef(databaseUrl: string): string | null {
  let c;
  try {
    c = parseDbUrl(databaseUrl);
  } catch {
    return null;
  }
  const host = c.host.toLowerCase();
  const direct = /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(host);
  if (direct) return c.user === "postgres" ? direct[1] : null;
  if (/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)) {
    const m = /^postgres\.([a-z0-9]{20})$/.exec(c.user);
    return m ? m[1] : null;
  }
  return null;
}

/** All gates that do not need the zip: target name, project, and the confirmation. */
export function restoreGate(o: { args: RestoreArgs; env: Env; answer: string | null }): Result<RestoreTargetEnv> {
  const target = checkRestoreTarget(o.env);
  if (!target.ok) return target;
  if (o.args.target !== RESTORE_TARGET) {
    return { ok: false, error: `Refusing: pass --target ${RESTORE_TARGET} (the restore wipes that project first).` };
  }
  if (!confirmed(o.args.yes, o.answer)) {
    return { ok: false, error: `Refusing: not confirmed (type ${CONFIRM_WORD} at the prompt, or pass --yes).` };
  }
  return target;
}

export function confirmed(yes: boolean, answer: string | null): boolean {
  return yes || answer?.trim() === CONFIRM_WORD;
}

// ---------------------------------------------------------------------------------------------- load

const MIGRATIONS_TABLE = "supabase_migrations.schema_migrations";
const COPY_RE = /^COPY ((?:"[^"]+"|[^ ."]+))\.((?:"[^"]+"|[^ ("]+)) .*FROM stdin;$/;
const unquote = (s: string) => s.replace(/^"(.*)"$/, "$1").replace(/""/g, '"');

export type LoadPlan = {
  /** data.sql with the replica-role SET in front and the migration-history COPY removed. */
  sql: string;
  /** Tables the plan loads ("schema.table"), in file order. */
  tables: string[];
  /** Versions in the dumped supabase_migrations.schema_migrations (the replay writes its own rows). */
  migrationVersions: string[];
};

/**
 * Builds what psql runs. `SET session_replication_role = replica` turns off triggers and foreign-key
 * checks for the COPY blocks (pg_dump's table order and the auth/public references then do not matter;
 * the restore runs as one transaction). The dumped migration history is dropped: the migration replay
 * already wrote those rows, and the versions are compared separately (checkMigrations).
 */
export function buildLoadPlan(dataSql: string): LoadPlan {
  const lines = dataSql.split(/\r?\n/);
  const kept: string[] = ["SET session_replication_role = replica;"];
  const tables: string[] = [];
  const versions: string[] = [];
  let inMigrations = false;
  let inCopy = false;
  for (const line of lines) {
    if (inMigrations) {
      if (line === "\\.") inMigrations = false;
      else versions.push(line.split("\t")[0]);
      continue;
    }
    if (inCopy) {
      if (line === "\\.") inCopy = false;
      kept.push(line);
      continue;
    }
    const m = COPY_RE.exec(line);
    if (m) {
      const table = `${unquote(m[1])}.${unquote(m[2])}`;
      if (table === MIGRATIONS_TABLE) {
        inMigrations = true;
        continue;
      }
      tables.push(table);
      inCopy = true;
    }
    kept.push(line);
  }
  if (inMigrations || inCopy) throw new Error("data.sql ends inside a COPY block (the dump is truncated).");
  if (!tables.includes("auth.users") || !tables.some((t) => t.startsWith("public."))) {
    throw new Error("data.sql has no auth.users or no public tables.");
  }
  return { sql: `${kept.join("\n")}\n`, tables, migrationVersions: versions };
}

/** Versions from file names like 20261024000001_schema.sql. */
export function repoMigrationVersions(fileNames: readonly string[]): string[] {
  return fileNames
    .map((n) => /^(\d+)_.*\.sql$/.exec(n)?.[1])
    .filter((v): v is string => !!v)
    .sort();
}

/**
 * The backup must not hold a migration the repo lacks (its data could need a schema we cannot replay).
 * Repo migrations the backup lacks are fine (an older backup) but reported.
 */
export function checkMigrations(dumped: readonly string[], repo: readonly string[]): Result<{ notInBackup: string[] }> {
  const repoSet = new Set(repo);
  const unknown = dumped.filter((v) => !repoSet.has(v));
  if (unknown.length) {
    return { ok: false, error: `The backup has migrations this code does not: ${unknown.join(", ")}. Update the code (git pull) before restoring.` };
  }
  const dumpedSet = new Set(dumped);
  return { ok: true, value: { notInBackup: repo.filter((v) => !dumpedSet.has(v)) } };
}

const IDENT = /^[a-z_][a-z0-9_]*$/;

/** One query that returns "schema.table|count" per line for the given tables (names are validated). */
export function rowCountQuery(tables: readonly string[]): string {
  if (tables.length === 0) throw new Error("No tables to count.");
  return `${tables
    .map((t) => {
      const [schema, table, extra] = t.split(".");
      if (extra !== undefined || !IDENT.test(schema ?? "") || !IDENT.test(table ?? "")) throw new Error(`Unexpected table name ${t}.`);
      return `select '${schema}.${table}' || '|' || count(*) from "${schema}"."${table}"`;
    })
    .join("\nunion all\n")};`;
}

export function parseRowCounts(stdout: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^([a-z0-9_.]+)\|(\d+)$/.exec(line.trim());
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

/** Tables whose restored count differs from the manifest (the migration history is checked separately). */
export function countMismatches(expected: Record<string, number>, actual: Record<string, number>): string[] {
  return Object.keys(expected)
    .filter((t) => t !== MIGRATIONS_TABLE)
    .filter((t) => actual[t] !== expected[t])
    .map((t) => `${t}: restored ${actual[t] ?? "none"}, backup ${expected[t]}`);
}

export const MIGRATIONS_TABLE_NAME = MIGRATIONS_TABLE;

// --------------------------------------------------------------------------------------------- reset

/**
 * Empties codeclass-test's app state so every migration can be replayed onto it (Decision 4, carried e).
 * NOT `drop schema public`: the schema's default privileges (incl. the ones supabase_admin set for
 * service_role) belong to supabase_admin and could not be re-created by the pooler user. Instead every
 * object in public (not owned by an extension) is dropped, the storage.objects policies the migrations
 * created are dropped (their replay is plain `create policy`), auth users and the migration history are
 * deleted. Buckets stay (the storage migration upserts them); their objects are removed beforehand with
 * the admin storage API. Runs as one transaction and checks that public is empty at the end.
 */
export const RESET_SQL = `
do $reset$
declare r record;
begin
  for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;

  for r in
    select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm', 'r', 'p', 'f', 'S')
      and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
    order by case c.relkind when 'v' then 0 when 'm' then 1 when 'f' then 2 when 'p' then 3 when 'r' then 4 else 5 end
  loop
    execute format('drop %s if exists public.%I cascade',
      case r.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'f' then 'foreign table'
                     when 'S' then 'sequence' else 'table' end,
      r.relname);
  end loop;

  for r in
    select p.oid::regprocedure::text as sig, p.prokind from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('drop %s if exists %s cascade',
      case r.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end, r.sig);
  end loop;

  for r in
    select t.typname, t.typtype from pg_type t join pg_namespace n on n.oid = t.typnamespace
    left join pg_class c on c.oid = t.typrelid
    where n.nspname = 'public' and (t.typtype in ('e', 'd') or (t.typtype = 'c' and c.relkind = 'c'))
      and not exists (select 1 from pg_depend d where d.classid = 'pg_type'::regclass and d.objid = t.oid and d.deptype = 'e')
  loop
    execute format('drop %s if exists public.%I cascade', case r.typtype when 'd' then 'domain' else 'type' end, r.typname);
  end loop;
end
$reset$;

delete from auth.identities;
delete from auth.users;
delete from supabase_migrations.schema_migrations;

do $check$
begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public'
             and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'))
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
             and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'))
     or exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects')
     or exists (select 1 from auth.users)
  then
    raise exception 'codeclass-test is not empty after the reset';
  end if;
end
$check$;
`;
