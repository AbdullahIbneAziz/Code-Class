import { describe, expect, it } from "vitest";
import { makeMasker, parseDbUrl, pgDumpArgs, pgEnv, runPgDump } from "../../scripts/lib/backup/dump";

// A made-up connection string shaped like the Supabase session pooler one, with an unencoded "@"
// in the password (libpq misparses that; the backup passes the parts through PG* variables instead).
const PASSWORD = "S3cret@@Pa:ss/word";
const URL_ = `postgresql://postgres.abcdefghijklmnopqrst:${PASSWORD}@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`;

describe("pg_dump arguments", () => {
  it("pg_dump arguments include public, auth.users, auth.identities and the migrations table and exclude storage.objects", () => {
    const args = pgDumpArgs("C:\\Temp\\x y\\data.sql");
    expect(args).toContain("--data-only");
    expect(args).toContain("--table=public.*");
    expect(args).toContain("--table=auth.users");
    expect(args).toContain("--table=auth.identities");
    expect(args).toContain("--table=supabase_migrations.schema_migrations");
    expect(args).toContain("--exclude-table=storage.objects");
    expect(args).toContain("--file=C:\\Temp\\x y\\data.sql");
    // No storage table is selected, and no other auth table.
    expect(args.filter((a) => a.startsWith("--table=")).sort()).toEqual(
      ["--table=auth.identities", "--table=auth.users", "--table=public.*", "--table=supabase_migrations.schema_migrations"].sort(),
    );
    // --schema is ignored by pg_dump when --table is given, so it must not be relied on.
    expect(args.some((a) => a.startsWith("--schema") || a === "-n")).toBe(false);
    // COPY format (no --inserts), no trigger toggling (the restore uses session_replication_role).
    expect(args.some((a) => a.includes("inserts") || a === "--disable-triggers")).toBe(false);
    // The connection never travels on the command line.
    expect(args.join(" ")).not.toContain("postgres.");
    expect(args.some((a) => a.startsWith("--dbname") || a.startsWith("-d"))).toBe(false);
  });

  it("parses a pooler URL whose password contains @, : and /", () => {
    const c = parseDbUrl(URL_);
    expect(c).toEqual({
      host: "aws-1-eu-central-1.pooler.supabase.com",
      port: "5432",
      database: "postgres",
      user: "postgres.abcdefghijklmnopqrst",
      password: PASSWORD,
    });
    expect(parseDbUrl("postgres://u:p%40q@h/db").password).toBe("p@q");
    expect(parseDbUrl("postgres://u:p@h").port).toBe("5432");
    expect(() => parseDbUrl("not a url")).toThrow(/DATABASE_URL/);
    const env = pgEnv(c, {} as NodeJS.ProcessEnv);
    expect(env).toMatchObject({ PGHOST: c.host, PGPORT: "5432", PGDATABASE: "postgres", PGUSER: c.user, PGPASSWORD: PASSWORD, PGSSLMODE: "require" });
  });
});

describe("secrets in output", () => {
  it("the connection string never appears in logged output", async () => {
    const mask = makeMasker([URL_, PASSWORD, "service-role-key-xyz"]);
    // libpq echoes a fragment of a misparsed URL; every piece of the password must go.
    const text = `could not translate host name "${PASSWORD.split("@")[2] ?? "Pa:ss/word"}@aws-1" ${URL_} ${encodeURIComponent(PASSWORD)} service-role-key-xyz`;
    const masked = mask(text);
    expect(masked).not.toContain(PASSWORD);
    expect(masked).not.toContain(URL_);
    expect(masked).not.toContain(encodeURIComponent(PASSWORD));
    expect(masked).not.toContain("service-role-key-xyz");

    const logged: string[] = [];
    const failing = async () => {
      const e = new Error(`Command failed: pg_dump --dbname ${URL_}\npg_dump: error: password authentication failed for user "postgres.abcdefghijklmnopqrst" (${PASSWORD})`);
      throw Object.assign(e, { stderr: `pg_dump: error: connection to ${URL_} failed` });
    };
    const err = await runPgDump({ bin: "pg_dump", databaseUrl: URL_, outFile: "data.sql", exec: failing, log: (m) => logged.push(m) }).catch(
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(Error);
    const all = [(err as Error).message, ...logged].join("\n");
    expect(all).toMatch(/pg_dump failed/);
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain(URL_);
    expect(all).not.toContain("abcdefghijklmnopqrst:");

    // On success the exec sees the secret only through the environment, never in argv.
    let seen: { args: string[]; env: NodeJS.ProcessEnv } | null = null;
    await runPgDump({
      bin: "pg_dump",
      databaseUrl: URL_,
      outFile: "data.sql",
      exec: async (_bin, args, opts) => {
        seen = { args, env: opts.env };
        return { stdout: "", stderr: "" };
      },
      log: (m) => logged.push(m),
    });
    expect(seen!.args.join(" ")).not.toContain(PASSWORD);
    expect(seen!.env.PGPASSWORD).toBe(PASSWORD);
    expect(logged.join("\n")).not.toContain(PASSWORD);
  });
});
