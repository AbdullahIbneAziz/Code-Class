// Finds pg_dump and 7-Zip on Windows: an explicit env override, then PATH, then the usual install folder.
import { existsSync } from "node:fs";
import path from "node:path";

const isWin = process.platform === "win32";

export function resolveTool(o: { name: string; envVar: string; fallbacks: string[] }, env: NodeJS.ProcessEnv = process.env): string {
  const override = env[o.envVar];
  if (override) {
    if (existsSync(override)) return override;
    throw new Error(`${o.envVar} points at a file that does not exist.`);
  }
  const exe = isWin ? `${o.name}.exe` : o.name;
  for (const dir of (env.PATH ?? env.Path ?? "").split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir.replace(/^"(.*)"$/, "$1"), exe);
    if (existsSync(p)) return p;
  }
  for (const p of o.fallbacks) if (existsSync(p)) return p;
  throw new Error(`${o.name} was not found (looked in ${o.envVar}, PATH and ${o.fallbacks.join(", ") || "nowhere else"}).`);
}

const PROGRAM_FILES = "C:\\Program Files";

/** The usual install locations, tried after the env override and PATH. */
export const TOOL_FALLBACKS = {
  pg_dump: path.win32.join(PROGRAM_FILES, "PostgreSQL", "17", "bin", "pg_dump.exe"),
  psql: path.win32.join(PROGRAM_FILES, "PostgreSQL", "17", "bin", "psql.exe"),
  sevenZip: path.win32.join(PROGRAM_FILES, "7-Zip", "7z.exe"),
} as const;

export const resolvePgDump = (env?: NodeJS.ProcessEnv) =>
  resolveTool({ name: "pg_dump", envVar: "PG_DUMP_PATH", fallbacks: [TOOL_FALLBACKS.pg_dump] }, env);

export const resolveSevenZip = (env?: NodeJS.ProcessEnv) =>
  resolveTool({ name: "7z", envVar: "SEVENZIP_PATH", fallbacks: [TOOL_FALLBACKS.sevenZip] }, env);

export const resolvePsql = (env?: NodeJS.ProcessEnv) =>
  resolveTool({ name: "psql", envVar: "PSQL_PATH", fallbacks: [TOOL_FALLBACKS.psql] }, env);
