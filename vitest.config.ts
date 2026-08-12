import { defineConfig } from "vitest/config";
import viteReact from "@vitejs/plugin-react";

/**
 * Vitest config, deliberately separate from vite.config.ts: that file loads
 * @cloudflare/vite-plugin, which sets `resolve.external` for the SSR
 * environment and breaks Vitest's module resolution. Keeping the two apart
 * avoids needing an `isTest` guard to conditionally drop the plugin.
 *
 * These are unit tests: every one of them mocks `@/db/client`, so none needs a
 * real D1 binding and none is affected by the Neon -> D1 driver swap.
 */
export default defineConfig({
  plugins: [viteReact()],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
      "@test": new URL("./src/__tests__/_setup", import.meta.url).pathname,
      "#": new URL("./src", import.meta.url).pathname,
    },
  },
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: ["./src/__tests__/_setup/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    css: false,
  },
});
