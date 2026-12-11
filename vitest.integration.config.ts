import { defineConfig } from "vitest/config";
import {
  cloudflareTest,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers";

/**
 * Integration tests: real code against a real D1, in-process.
 *
 * Separate from vitest.config.ts because the two need different runtimes. The
 * unit suite runs pure code on jsdom. It used to mock `@/db/client` wholesale,
 * which is how a migration that rewrote every column type passed it
 * untouched; those files are gone. This suite runs inside workerd with an
 * actual D1 binding (and a local R2 bucket), so
 * prepared statements, SQLite's own functions, and column type affinity all
 * behave the way they do in production rather than the way a fake was written
 * to behave.
 *
 * That gap is exactly what the Neon -> D1 migration widened. The unit tests
 * passed untouched through a change that rewrote every column type in the
 * schema, because they never execute a query. The sibling project learned this
 * the hard way: two bugs reached production that type-checked, passed unit
 * tests against a fake, and could not run.
 *
 * Migrations are read from ./drizzle and applied per test file (see
 * _setup.ts), so the schema under test is the same SQL wrangler applies to
 * production — not a hand-maintained copy that can drift.
 *
 * Note the API here is @cloudflare/vitest-pool-workers 0.21+, which replaced
 * the older `defineWorkersConfig` / `"…/config"` subpath with a plain Vite
 * plugin. Older docs and examples still show the previous form.
 */
const migrations = await readD1Migrations("./drizzle");

export default defineConfig({
  plugins: [
    cloudflareTest({
      // Storage is isolated per test FILE, not per test — tests reset the
      // database themselves via `resetDb()` in _helpers.ts.
      miniflare: {
        // Match wrangler.jsonc. nodejs_compat is required — Drizzle and
        // Better Auth both reach for node builtins, and src/db/client.ts
        // imports AsyncLocalStorage from node:async_hooks directly.
        compatibilityDate: "2025-03-15",
        compatibilityFlags: ["nodejs_compat"],
        // Binding name matches production (`env.DB`), so src/db/client.ts
        // works unmodified.
        d1Databases: { DB: "homefolio-test" },
        // Local R2 for the document tests; same binding name as production.
        r2Buckets: ["DOCUMENTS_BUCKET"],
        // Handed to applyD1Migrations in the setup file.
        bindings: { TEST_MIGRATIONS: migrations },
      },
    }),
  ],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
      "#": new URL("./src", import.meta.url).pathname,
      // See _tanstack-stub.ts: server modules import createServerFn, which
      // resolves virtual entry specifiers that only exist in the real
      // dev/build pipeline.
      "#tanstack-router-entry": new URL(
        "./src/__tests__/integration/_tanstack-stub.ts",
        import.meta.url,
      ).pathname,
      "#tanstack-start-entry": new URL(
        "./src/__tests__/integration/_tanstack-stub.ts",
        import.meta.url,
      ).pathname,
      "#tanstack-start-plugin-adapters": new URL(
        "./src/__tests__/integration/_tanstack-stub.ts",
        import.meta.url,
      ).pathname,
    },
  },
  test: {
    include: ["src/__tests__/integration/**/*.test.ts"],
    setupFiles: ["./src/__tests__/integration/_setup.ts"],
  },
});
