import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // the live access checks are only picked up by `npm run test:live` (which sets the marker)
    exclude: [...configDefaults.exclude, ...(process.env.CODECLASS_LIVE_SUITE === "1" ? [] : ["tests/live/**"])],
    testTimeout: 30_000,
  },
});
