import { spawn } from "node:child_process";
import path from "node:path";
import { liveSuiteTarget } from "../tests/env";

// `npm run test:live`: the ONLY way the live access checks (tests/live) are started.
// Needs ALLOW_LIVE_DB=1. LIVE_SUITE_TARGET=test points the run at codeclass-test instead of the live project.
if (process.env.ALLOW_LIVE_DB !== "1") {
  console.error("The live access checks write t_ test data to the live database. Re-run with ALLOW_LIVE_DB=1.");
  process.exit(1);
}
let target: string;
try {
  target = liveSuiteTarget(process.env) === "test" ? "codeclass-test" : "the LIVE project";
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
console.log(`Running the live access checks against ${target}.`);

const vitest = path.resolve(__dirname, "..", "node_modules", "vitest", "vitest.mjs");
const child = spawn(process.execPath, [vitest, "run", "tests/live", "--no-file-parallelism"], {
  stdio: "inherit",
  env: { ...process.env, CODECLASS_LIVE_SUITE: "1" },
});
child.on("exit", (code) => process.exit(code ?? 1));
