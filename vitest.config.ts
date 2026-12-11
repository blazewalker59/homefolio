import { defineConfig } from "vitest/config";
import viteReact from "@vitejs/plugin-react";

/**
 * Vitest config, deliberately separate from vite.config.ts: that file loads
 * @cloudflare/vite-plugin, which sets `resolve.external` for the SSR
 * environment and breaks Vitest's module resolution. Keeping the two apart
 * avoids needing an `isTest` guard to conditionally drop the plugin.
 *
 * These are the pure tests: tear properties (`propTest`) and a few plain
 * examples over modules that never touch the database. Anything that reads or
 * writes D1 is tested for real in vitest.integration.config.ts or in the tear
 * model tests (src/__tests__/model/*.tear.ts), never against a mocked client.
 */
export default defineConfig({
  plugins: [viteReact()],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
      "#": new URL("./src", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Integration tests need a real D1 binding and run under workerd via
    // vitest.integration.config.ts (the second half of `bun run test`). They would
    // fail here, where there is no binding and no Worker runtime.
    exclude: ["src/__tests__/integration/**"],
    css: false,
  },
});
