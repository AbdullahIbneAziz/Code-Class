// AES-256 zip with 7-Zip (teacher decision). Arguments are an array (no shell); the password is one
// element and is masked out of any error text. Note: the zip format encrypts file CONTENTS only; entry
// names (data.sql, files/<bucket>/<uuid paths>) stay readable without the password.
import type { Exec } from "./dump";
import { makeMasker } from "./dump";

/** 7z arguments to add everything in the current directory (run with cwd = the staging folder). */
export function sevenZipArgs(zipPath: string, password: string): string[] {
  return ["a", "-tzip", "-mem=AES256", `-p${password}`, "-mx=5", "-y", "-bso0", "-bsp0", zipPath, "*"];
}

export async function zipFolder(o: {
  bin: string;
  srcDir: string;
  zipPath: string;
  password: string;
  exec: (bin: string, args: string[], opts: { cwd: string }) => ReturnType<Exec>;
}): Promise<void> {
  const mask = makeMasker([o.password]);
  try {
    await o.exec(o.bin, sevenZipArgs(o.zipPath, o.password), { cwd: o.srcDir });
  } catch (e) {
    const err = e as Error & { stderr?: string };
    throw new Error(mask(`7-Zip failed: ${[err.stderr?.trim(), err.message].filter(Boolean).join("\n")}`));
  }
}
