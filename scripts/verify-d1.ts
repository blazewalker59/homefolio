/**
 * Verify a D1 database's row counts against the Neon export.
 *
 * Run with:  bun run db:verify-d1 -- --local
 *            bun run db:verify-d1 -- --remote
 *
 * The import is a generated file applied by a separate command, so nothing so
 * far has actually confirmed that what left Postgres arrived in SQLite. This
 * closes that loop by comparing per-table counts against
 * migration-data/_counts.json, which the exporter wrote from the source.
 *
 * Counts are a weak check on their own — they cannot see a mangled timestamp
 * or a JSON column that arrived as "[object Object]". They do catch the
 * failure that actually happens in a bulk import: rows silently dropped by a
 * constraint. Value-level correctness is checked by the spot-checks in the
 * migration notes and by running the app against the data.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = join(import.meta.dirname, "migration-data");

const target = process.argv.includes("--remote") ? "--remote" : "--local";

const expected = JSON.parse(
  readFileSync(join(DATA_DIR, "_counts.json"), "utf8"),
) as Record<string, number>;

const tables = Object.keys(expected);

// One row of scalar subqueries rather than 14 SELECTs joined by UNION ALL:
// D1 rejects the latter with "too many terms in compound SELECT", its limit
// being far below stock SQLite's 500.
const query = `SELECT ${tables
  .map((t) => `(SELECT COUNT(*) FROM "${t}") AS "${t}"`)
  .join(", ")}`;

const raw = execFileSync(
  "bunx",
  [
    "wrangler",
    "d1",
    "execute",
    "homefolio-db",
    target,
    "--json",
    "--command",
    query,
  ],
  { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
);

// wrangler prints a version banner before the JSON on some paths; slice from
// the first bracket rather than assuming the output is pure JSON.
const start = raw.indexOf("[");
if (start === -1) {
  console.error("[verify-d1] no JSON in wrangler output:\n", raw);
  process.exit(1);
}

const parsed = JSON.parse(raw.slice(start)) as Array<{
  results: Array<Record<string, number>>;
}>;

const row = parsed[0].results[0];
const actual = new Map(
  Object.entries(row).map(([table, n]) => [table, Number(n)]),
);

let bad = 0;
console.log(`\n[verify-d1] ${target}\n`);
for (const table of tables) {
  const want = expected[table];
  const got = actual.get(table) ?? 0;
  const ok = want === got;
  if (!ok) bad += 1;
  console.log(
    `  ${ok ? "✓" : "✗"} ${table.padEnd(16)} neon=${String(want).padEnd(4)} d1=${got}`,
  );
}

const total = tables.reduce((sum, t) => sum + (actual.get(t) ?? 0), 0);
console.log(`\n  ${total} rows total`);

if (bad > 0) {
  console.error(`\n[verify-d1] ${bad} table(s) do not match.`);
  process.exit(1);
}
console.log("[verify-d1] all tables match the Neon export.\n");
