/**
 * The slice of `bun:sqlite` the model tests use. Declared locally because
 * pulling in @types/bun would add Bun's globals (fetch, Response…) to a
 * program typed for Workers.
 */
declare module "bun:sqlite" {
  export type SQLQueryBindings =
    string | number | bigint | boolean | null | Uint8Array;

  export interface Statement {
    readonly columnNames: Array<string>;
    all: (...params: Array<SQLQueryBindings>) => Array<unknown>;
    get: (...params: Array<SQLQueryBindings>) => unknown;
    values: (...params: Array<SQLQueryBindings>) => Array<Array<unknown>>;
    run: (...params: Array<SQLQueryBindings>) => {
      changes: number;
      lastInsertRowid: number | bigint;
    };
  }

  export class Database {
    constructor(filename?: string, options?: { strict?: boolean });
    exec(sql: string): void;
    query(sql: string): Statement;
    transaction<T>(fn: () => T): () => T;
    close(): void;
  }
}
