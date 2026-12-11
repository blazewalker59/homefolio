# Homefolio

A PWA for homeowners to catalog and manage everything about their home — rooms,
systems, items, documents, maintenance, and a running activity log. See
[`CONTEXT.md`](./CONTEXT.md) for the domain glossary and
[`docs/adr/`](./docs/adr) for architecture decisions.

## Stack

- **App:** TanStack Start (React 19) PWA
- **Toolchain:** Bun, Vite, Vitest, ESLint, Prettier
- **Database:** Cloudflare D1 (SQLite) + Drizzle ORM
- **Storage:** Cloudflare R2 (documents)
- **Auth:** Better Auth (Google OAuth)
- **Deploy:** Cloudflare Workers via `@cloudflare/vite-plugin`

Everything runs on Cloudflare. The dev server runs the app inside `workerd`
against the real [`wrangler.jsonc`](./wrangler.jsonc), so local dev gets a
genuine (miniflare-backed) D1 database and R2 bucket — the same bindings
production uses. See
[ADR 0004](./docs/adr/0004-cloudflare-d1-and-bun-vite-toolchain.md).

## Develop

```bash
bun install
bun run db:migrate:local   # create/seed the local D1 database
bun run dev                # dev server on :3000
```

## Verify

```bash
bun run fmt:check  # prettier --check
bun run lint       # eslint --max-warnings 0
bun run typecheck  # tsc --noEmit
bun run test       # unit tests + tear properties, then real-D1 integration tests
bun run test:model # tear model tests (src/__tests__/model/*.tear.ts)
bun run ci         # all of the above + build
```

## Build & deploy

```bash
bun run build      # Cloudflare Workers bundle -> dist/
bun run ship       # ci + migrate:remote + deploy:dist + smoke (production)
bun run cf:tail    # tail production logs
```

CI (`.github/workflows/ci.yml`) calls the shared reusable workflow in
[blazewalker59/ci](https://github.com/blazewalker59/ci): `bun run ci` on every
PR and push, then on push to `main` it applies D1 migrations, deploys the
tested `dist/` and polls `https://homefolio.blaze.red/health`. A nightly run
explores fresh tear seeds. Requires the `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` secrets.

tear failures print a replay line (`PBT_REPLAY=tpbt1_… bunx vitest run …` for
properties, `tear test … --replay tpbt1_…` for model tests) that reproduces the
failing case exactly.

## Database

Migrations are generated from `src/db/schema.ts` into `./drizzle`, and applied
by wrangler (which tracks what it has applied in D1's own `d1_migrations`
table).

```bash
bun run db:generate       # generate a migration from schema changes
bun run db:migrate:local  # apply to the local (miniflare) D1
bun run migrate:remote    # apply to production D1
bun run db:studio         # open Drizzle Studio (needs CLOUDFLARE_* in .env.local)
```

There is no `db:push`. D1 migrations are files applied by wrangler; pushing a
schema straight at the database would desync `d1_migrations`.

## Environment

Local secrets go in `.dev.vars` (copy `.dev.vars.example`) — the dev server runs
in workerd, which reads `.dev.vars`, not `.env.local`. Required:
`BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

There is no `DATABASE_URL`: the database is a **binding**, declared in
`wrangler.jsonc`. `BETTER_AUTH_URL` is a plain `var` there too, not a secret —
it is the site's own address, and keeping it in the config makes the
per-environment value reviewable. Note that a Worker secret *shadows* a var of
the same name, so don't recreate it with `wrangler secret put`.

`.env.local` is now only read by `drizzle-kit studio`, which runs on Node and
so cannot use a binding.

In production the three secrets above are Worker secrets:

```bash
bunx wrangler secret put BETTER_AUTH_SECRET --name homefolio
```
