import { env } from "cloudflare:test";
import type { Database } from "@/db/client";
import { dbFromD1, setWorkerEnv } from "@/db/client";
import { homes, rooms, users } from "@/db/schema";

/**
 * Shared fixtures for the D1 integration tests.
 *
 * `setWorkerEnv` is what lets app code that calls `getDb()` internally — every
 * function in `src/lib/*` does — work here without threading a handle through.
 * It is the same escape hatch `src/server.ts` uses for contexts outside the
 * per-request AsyncLocalStorage scope.
 */
export function testDb(): Database {
  setWorkerEnv({ DB: env.DB });
  return dbFromD1(env.DB);
}

/**
 * Child-before-parent so foreign keys resolve. `d1_migrations` is deliberately
 * excluded — wiping it would make the setup file re-apply the schema.
 */
const TABLES_CHILD_FIRST = [
  "maintenance_tasks",
  "shapes",
  "activities",
  "documents",
  "items",
  "item_templates",
  "system_units",
  "systems",
  "floors",
  "rooms",
  "homes",
  "verifications",
  "accounts",
  "sessions",
  "users",
] as const;

/**
 * Empty every table between tests.
 *
 * @cloudflare/vitest-pool-workers 0.21 isolates storage per test FILE, not per
 * test, so without this the second test to seed the same user id trips the
 * unique constraint on `users.username`. Truncating explicitly also makes each
 * test's starting state visible in the test itself rather than implied by the
 * pool's behaviour.
 */
export async function resetDb(): Promise<void> {
  await env.DB.batch(
    TABLES_CHILD_FIRST.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)),
  );
}

export const USER_ID = "user-under-test";
export const HOME_ID = "home-under-test";

/** Insert a user. */
export async function seedUser(
  db: Database,
  opts: { id?: string } = {},
): Promise<string> {
  const id = opts.id ?? USER_ID;
  await db.insert(users).values({
    id,
    name: "Test Homeowner",
    email: `${id}@example.test`,
    username: id,
  });
  return id;
}

/** Insert a home owned by `userId`, seeding the user first if needed. */
export async function seedHome(
  db: Database,
  opts: { id?: string; userId?: string; purchasePrice?: string } = {},
): Promise<string> {
  const userId = opts.userId ?? (await seedUser(db));
  const id = opts.id ?? HOME_ID;
  await db.insert(homes).values({
    id,
    userId,
    address: "3748 Corinth Dr",
    purchasePrice: opts.purchasePrice ?? null,
  });
  return id;
}

export async function seedRoom(
  db: Database,
  opts: { id: string; homeId: string; name?: string; category?: string },
): Promise<string> {
  await db.insert(rooms).values({
    id: opts.id,
    homeId: opts.homeId,
    name: opts.name ?? opts.id,
    category: opts.category ?? "bedroom",
  });
  return opts.id;
}
