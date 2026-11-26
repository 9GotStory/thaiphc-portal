import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "worker",
          environment: "node",
          globals: true,
          testTimeout: 15000,
          include: ["tests/worker/**/*.test.ts"],
        },
      },
      {
        plugins: [react()],
        test: {
          name: "web",
          environment: "jsdom",
          globals: true,
          setupFiles: ["tests/web/setup.ts"],
          include: ["tests/web/**/*.test.tsx"],
        },
      },
    ],
  },
});
