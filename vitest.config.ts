import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The slowest tests take about 5 seconds on an idle computer, and several times longer on a busy one.
const testTimeout = 60_000;

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "worker",
          environment: "node",
          globals: true,
          testTimeout,
          include: ["tests/worker/**/*.test.ts"],
        },
      },
      {
        plugins: [react()],
        test: {
          name: "web",
          environment: "jsdom",
          globals: true,
          testTimeout,
          setupFiles: ["tests/web/setup.ts"],
          include: ["tests/web/**/*.test.tsx"],
        },
      },
    ],
  },
});
