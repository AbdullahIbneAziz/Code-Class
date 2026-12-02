// One-off: create real student accounts on the LIVE project with the app's own createStudent path.
// Usage: npm run create-students -- --student username="Display Name" [--student ...]
// Each student gets a random temporary password, printed ONCE here for the teacher to send privately.
// The first login forces a new password. Nothing is written to the repo or to any file.
// Real names must never be committed: pass them only on the command line.
import { config } from "dotenv";
import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createStudent } from "../src/lib/accounts/students";
import { LIVE_PROJECT_REF } from "../tests/env";

config({ path: ".env.local", quiet: true });

// No look-alike characters (0/O, 1/l/I), so a password read out over a message is typed correctly.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function tempPassword(length = 12): string {
  let s = "";
  for (let i = 0; i < length; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

function students(argv: string[]): { username: string; displayName: string }[] {
  const out: { username: string; displayName: string }[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] !== "--student") continue;
    const v = argv[i + 1] ?? "";
    const eq = v.indexOf("=");
    if (eq < 1) throw new Error(`Expected --student username="Display Name", got: ${v}`);
    out.push({ username: v.slice(0, eq), displayName: v.slice(eq + 1) });
  }
  return out;
}

async function main() {
  const list = students(process.argv.slice(2));
  if (list.length === 0) {
    console.error('Usage: npm run create-students -- --student username="Display Name" [--student ...]');
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!url.includes(LIVE_PROJECT_REF)) {
    console.error(".env.local does not point at the live project. Refusing.");
    process.exit(1);
  }
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let failed = 0;
  for (const s of list) {
    const pw = tempPassword();
    const r = await createStudent(admin, { username: s.username, displayName: s.displayName, tempPassword: pw });
    if (r.ok) console.log(`Created ${s.username.toLowerCase()} (${s.displayName}) — temporary password: ${pw}`);
    else {
      failed++;
      console.error(`Could not create ${s.username}: ${r.message}`);
    }
  }
  if (failed === 0) console.log("Send each password privately. They must choose a new one at first login.");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(`Failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
