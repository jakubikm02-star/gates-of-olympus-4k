import { defineConfig } from "vitest/config";

/**
 * Standalone from vite.config.ts so the tajnička test does not boot TanStack, Nitro or the database.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/lib/slot/koleso-reveal.test.ts",
      "src/lib/slot/koleso-softlock.test.ts",
      "src/lib/slot/center-bar.test.ts",
      "src/lib/slot/symbol-notify.test.ts", "src/lib/slot/potential-current-stage.test.ts",
      "src/lib/slot/collection-upgrade-notify.test.ts",
      "src/lib/slot/ult86.test.ts", "src/lib/slot/pack-detail.test.ts",
      "src/lib/slot/pro-milestone.test.ts",
    ],
  },
});
