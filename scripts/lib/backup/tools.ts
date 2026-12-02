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

export const resolvePgDump = (env?: NodeJS.ProcessEnv) =>
  resolveTool({ name: "pg_dump", envVar: "PG_DUMP_PATH", fallbacks: [path.join("C:\\Program Files", "PostgreSQL", "17", "bin", "pg_dump.exe")] }, env);

export const resolveSevenZip = (env?: NodeJS.ProcessEnv) =>
  resolveTool({ name: "7z", envVar: "SEVENZIP_PATH", fallbacks: [path.join("C:\\Program Files", "7-Zip", "7z.exe")] }, env);

export const resolvePsql = (env?: NodeJS.ProcessEnv) =>
  resolveTool({ name: "psql", envVar: "PSQL_PATH", fallbacks: [path.join("C:\Program Files", "PostgreSQL", "17", "bin", "psql.exe")] }, env);
