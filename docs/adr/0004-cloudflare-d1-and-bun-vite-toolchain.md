# 4. Cloudflare D1 for the database, and a Bun + Vite toolchain

Date: 2026-08-11

## Status

Accepted

Supersedes [ADR 0001](./0001-vite-plus-toolchain-with-fast-check-loop.md)
(Vite+ toolchain) and the database and deploy halves of
[ADR 0002](./0002-cloudflare-workers-neon-better-auth.md). The Better Auth
decision in 0002 stands unchanged.

## Context

Homefolio ran on Neon serverless Postgres, reached over a WebSocket `Pool`, and
deployed to Cloudflare Workers through Nitro's `cloudflare-module` preset. The
goal was to put the whole app on Cloudflare — D1 instead of Neon — matching the
sibling project `tome`, which had already made the same move.

Two things forced the scope past a driver swap.

**A binding is not a connection string.** Neon was reachable from anything that
could read `DATABASE_URL`, so any code path could construct a client. A D1
binding is a live object handed to the Worker's `fetch` invocation and available
nowhere else. The env has to be captured at the entry and carried down.

**Nitro could not carry the binding.** Nitro generated its own `wrangler.json`
into `.output/`, with no clean way to declare a D1 binding on it. `vite dev` ran
the Node preset with no database at all, so D1 could only ever be exercised
under a separate `wrangler dev`. The build swap was load-bearing, not cosmetic.

Since the toolchain was being replaced anyway, it was aligned with `tome`
(Bun, Vite, ESLint, Prettier) rather than left on Vite+ (`vp`, Oxlint, Oxfmt) —
`@cloudflare/vite-plugin`'s compatibility with the Vite+ fork was unverified,
and one toolchain across both projects is worth more than the smaller diff.

## Decision

- **Database:** Cloudflare D1 via `drizzle-orm/d1`, bound as `DB`.
- **Env plumbing:** `src/server.ts` captures the Worker `env` into an
  `AsyncLocalStorage` scope; `getDb()` reads it back. A module-level global
  would let one request's env leak into another's continuation, since a single
  isolate serves overlapping requests. A module-level fallback exists for code
  outside any request scope, but the request store always wins.
- **Build:** `@cloudflare/vite-plugin` against a checked-in `wrangler.jsonc`,
  which is now the single source of truth for dev, build, and deploy. Dev runs
  inside workerd, so local dev gets a real (miniflare-backed) D1 and R2.
- **Toolchain:** Bun, Vite, Vitest, ESLint, Prettier.
- **`BETTER_AUTH_URL` is a var, not a secret.** It is the site's own address,
  visible in the browser and registered in Google Cloud Console; putting it in
  `wrangler.jsonc` makes the per-environment value reviewable.

### Type mapping

    uuid().defaultRandom()  ->  text().$defaultFn(crypto.randomUUID)
    timestamp(withTimezone) ->  integer({ mode: "timestamp" })  [epoch SECONDS]
    boolean()               ->  integer({ mode: "boolean" })
    jsonb()                 ->  text({ mode: "json" })
    numeric(p, s)           ->  text()

UUID primary keys were kept (as `text`) because the migrated rows carry their
original ids and every FK already points at them.

`numeric -> text` rather than `real` is the one non-obvious choice. Postgres
`numeric` already came back from the driver as a *string*, so every call site
already reads `parseFloat(...)` and every Zod validator already says
`z.string()`. Text preserves that contract and preserves exact decimal digits;
`real` would change the type at ~30 call sites and introduce binary float error
into dollar amounts.

## Consequences

- Dev and production hit the same bindings, which the previous setup could not
  do. The filesystem storage-provider fallback in `src/lib/storage` is now
  dead code on the dev path, since R2 is bound locally.
- **No interactive transactions.** D1 has none, and `db.transaction()` on the
  D1 driver runs the callback with *no* `BEGIN` — worse than not having it,
  because it looks like it works. Use `db.batch([...])`, which D1 executes
  atomically. Homefolio had zero `db.transaction()` call sites at migration
  time, so nothing needed rewriting; keep it that way.
- `ILIKE` became `LIKE`. SQLite's `LIKE` is already case-insensitive, so the
  behaviour is preserved — but its case folding is ASCII-only, so accented
  queries now match case-sensitively.
- Timestamps are epoch **seconds**. A Date interpolated into a raw `sql`
  template is rejected by D1 outright (it accepts only null/number/string/
  boolean/ArrayBuffer); drizzle's query builder converts bound Dates for you,
  a raw template does not. Homefolio has no raw templates binding Dates today.
- Migration SQL moved from `src/db/migrations` to `./drizzle`, because wrangler
  reads `migrations_dir` from `wrangler.jsonc` and keeping SQL out of `src/`
  stops tsconfig's include glob from sweeping it up.
- `db:push` is gone; D1 migrations are files applied by wrangler, and pushing a
  schema directly would desync its `d1_migrations` bookkeeping.
- The one-shot data migration was carried out by `scripts/export-neon.ts`,
  `scripts/import-d1.ts` and `scripts/verify-d1.ts`. The importer derived its
  conversions from the Drizzle schema rather than a hand-written column list —
  a `timestamptz` and a `text` column are indistinguishable once JSON has
  stringified them, so type cannot be inferred from the value. All 62 rows
  across 14 tables were moved and verified by per-table row count.

  Those scripts, and the `postgres` / `tsx` / `dotenv` dependencies that only
  they used, were deleted once the Neon project was decommissioned — they
  could no longer run, and the local dump they read was destroyed along with
  it. They remain in git history at the commit that added them.
