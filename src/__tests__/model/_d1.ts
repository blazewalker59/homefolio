/**
 * Local D1 for tear model tests, under Bun: a thin D1 adapter over bun:sqlite.
 *
 * D1 is SQLite. Each trial gets a fresh in-memory database with the SQL in
 * ./drizzle applied, the same files `wrangler d1 migrations apply` runs
 * against production, with foreign keys enforced as D1 does. `batch()` runs
 * its statements in one SQLite transaction, which is D1's atomicity contract
 * and what `completeTask` relies on.
 *
 * Why not Miniflare: it starts under Bun, but its D1 binding is a proxy over
 * an HTTP bridge to workerd, and under load (4 suites in parallel) 1 run in 20
 * failed inside the bridge (`AssertionError` in the proxy client, or a failed
 * query) rather than in the app. A gate can't be flaky. The real-workerd D1
 * path stays covered by vitest.integration.config.ts.
 *
 * Statements are synchronous here, so each one is atomic, but app code still
 * awaits between them, and that gap is where concurrent rounds interleave.
 * App code reaches the database through `getDb()`, which falls back to the env
 * captured by `setWorkerEnv` outside a request scope.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Database as Sqlite } from "bun:sqlite";
import type { SQLQueryBindings } from "bun:sqlite";
import type { Database } from "@/db/client";
import { dbFromD1, setWorkerEnv } from "@/db/client";

const DRIZZLE_DIR = fileURLToPath(new URL("../../../drizzle", import.meta.url));

let migrationSql: Array<string> | null = null;

function migrationStatements(): Array<string> {
  migrationSql ??= readdirSync(DRIZZLE_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .flatMap((f) =>
      readFileSync(join(DRIZZLE_DIR, f), "utf8").split(
        "--> statement-breakpoint",
      ),
    )
    .map((s) => s.trim())
    .filter(Boolean);
  return migrationSql;
}

type Params = Array<SQLQueryBindings>;

function meta(changes = 0, lastRowId = 0) {
  return {
    changes,
    last_row_id: lastRowId,
    duration: 0,
    rows_read: 0,
    rows_written: changes,
    changed_db: changes > 0,
    size_after: 0,
  };
}

class Statement {
  constructor(
    private readonly db: Sqlite,
    private readonly sql: string,
    private readonly params: Params = [],
  ) {}

  bind(...params: Params): Statement {
    return new Statement(this.db, this.sql, params);
  }

  allSync() {
    const results = this.db.query(this.sql).all(...this.params);
    return { results, success: true as const, meta: meta() };
  }

  runSync() {
    const r = this.db.query(this.sql).run(...this.params);
    return {
      results: [],
      success: true as const,
      meta: meta(r.changes, Number(r.lastInsertRowid)),
    };
  }

  /** What `batch()` returns per statement: rows for reads and RETURNING. */
  batchSync() {
    return this.db.query(this.sql).columnNames.length
      ? this.allSync()
      : this.runSync();
  }

  async all() {
    return this.allSync();
  }

  async run() {
    return this.runSync();
  }

  async raw(options?: { columnNames?: boolean }) {
    const q = this.db.query(this.sql);
    const rows = q.values(...this.params);
    return options?.columnNames ? [q.columnNames, ...rows] : rows;
  }

  async first(column?: string) {
    const row = this.db.query(this.sql).get(...this.params) as Record<
      string,
      unknown
    > | null;
    if (!row) return null;
    return column ? (row[column] ?? null) : row;
  }
}

/** The subset of D1's binding that drizzle-orm/d1 and the tests use. */
class SqliteD1 {
  constructor(private readonly db: Sqlite) {}

  prepare(sql: string): Statement {
    return new Statement(this.db, sql);
  }

  async batch(statements: Array<Statement>) {
    return this.db.transaction(() => statements.map((s) => s.batchSync()))();
  }

  async exec(sql: string) {
    this.db.exec(sql);
    return { count: 1, duration: 0 };
  }
}

/** An empty, fully migrated database, wired so `getDb()` resolves to it. */
export function freshD1(): { d1: SqliteD1; db: Database; close: () => void } {
  const sqlite = new Sqlite(":memory:", { strict: true });
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const sql of migrationStatements()) sqlite.exec(sql);
  const d1 = new SqliteD1(sqlite);
  setWorkerEnv({ DB: d1 as never });
  return { d1, db: dbFromD1(d1 as never), close: () => sqlite.close() };
}
