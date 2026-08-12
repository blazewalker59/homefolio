/**
 * One-shot export of the live Neon Postgres database to JSON.
 *
 * Pairs with `import-d1.ts`, which turns the JSON into SQL and applies it to
 * D1. Two scripts rather than one because they have different prerequisites:
 * this half needs a reachable Neon instance and its credentials, the other
 * half needs only the files on disk. Splitting them means the import can be
 * re-run, inspected, and diffed without touching (or re-reading) production
 * Postgres.
 *
 * Run with:  bun run db:export-neon
 *
 * Output lands in scripts/migration-data/, which is gitignored — the dump
 * contains live session tokens, OAuth access/refresh/id tokens and password
 * hashes. Delete it once the migration is verified.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config as loadEnv } from "dotenv";
import postgres from "postgres";

// Load `.env.local` first (gitignored), then `.env`. First-set wins.
loadEnv({ path: ".env.local" });
loadEnv();

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    "[export-neon] Missing DATABASE_URL. Set it in .env.local — see " +
      ".env.example for the Neon connection-string format.",
  );
  process.exit(1);
}

/**
 * Tables in foreign-key order: a table never appears before something it
 * references. `import-d1.ts` replays them in this same order, which is what
 * lets the import run with FK enforcement left on.
 */
const TABLES = [
  "users",
  "sessions",
  "accounts",
  "verifications",
  "homes",
  "rooms",
  "systems",
  "system_units",
  "floors",
  "item_templates",
  "items",
  "documents",
  "activities",
  "shapes",
] as const;

const OUT_DIR = join(import.meta.dirname, "migration-data");

async function main(): Promise<void> {
  // `max: 1` — this is a sequential dump, a pool buys nothing. postgres-js
  // rather than the Neon serverless driver because this runs on Node, where a
  // plain TCP connection is simpler and has no WebSocket shim to worry about.
  const sql = postgres(url!, { max: 1 });
  mkdirSync(OUT_DIR, { recursive: true });

  const counts: Record<string, number> = {};

  try {
    for (const table of TABLES) {
      // Table names come from the frozen literal list above, never from user
      // input, so the identifier interpolation here cannot be injected into.
      const rows = await sql`SELECT * FROM ${sql(table)}`;
      const plain = rows.map((r) => ({ ...r }));

      writeFileSync(
        join(OUT_DIR, `${table}.json`),
        // Dates survive JSON.stringify as ISO-8601 strings and are parsed back
        // to epoch seconds by the importer. jsonb columns come back from
        // postgres-js as real objects and re-serialize as nested JSON, which
        // the importer flattens to a string for SQLite.
        JSON.stringify(plain, null, 2),
        "utf8",
      );

      counts[table] = plain.length;
      console.log(`  ${table.padEnd(16)} ${plain.length} rows`);
    }
  } finally {
    await sql.end();
  }

  // The importer verifies against this file, so a miscount is caught rather
  // than assumed away.
  writeFileSync(
    join(OUT_DIR, "_counts.json"),
    JSON.stringify(counts, null, 2),
    "utf8",
  );

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`\n[export-neon] ${total} rows across ${TABLES.length} tables`);
  console.log(`[export-neon] wrote ${OUT_DIR}`);
}

main().catch((err: unknown) => {
  console.error("[export-neon] failed:", err);
  process.exit(1);
});
