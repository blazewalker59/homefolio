import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, seedHome, testDb } from "./_helpers";
import { homes, itemTemplates, users } from "@/db/schema";

beforeEach(async () => {
  await resetDb();
});

describe("D1 test harness", () => {
  it("applies the real drizzle migrations", async () => {
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
    ).all<{ name: string }>();
    const names = tables.results.map((r) => r.name);
    // Every table the app depends on, from the same SQL wrangler applies.
    for (const t of [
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
      "maintenance_tasks",
    ]) {
      expect(names, `missing table ${t}`).toContain(t);
    }
  });

  it("round-trips the column type modes the migration introduced", async () => {
    const db = testDb();
    await db.insert(users).values({
      id: "u1",
      name: "Test",
      email: "t@example.test",
      username: "test",
    });
    const [row] = await db.select().from(users);

    // These are the three conversions the Neon -> D1 migration made, and the
    // reason this suite exists: none of them is visible to a unit test that
    // mocks the client. `boolean` is integer 0/1 on disk, and `timestamp` is
    // an epoch-seconds integer — drizzle's column modes are what turn them
    // back into a boolean and a Date.
    expect(row.emailVerified).toBe(false);
    expect(row.createdAt).toBeInstanceOf(Date);
    // Epoch SECONDS, not milliseconds. Getting this backwards doesn't throw,
    // it silently yields a date in 1970 or the year 56000 — so assert the
    // timestamp is actually near now.
    expect(Math.abs(Date.now() - row.createdAt.getTime())).toBeLessThan(60_000);
  });

  it("stores json columns as text and reads them back as objects", async () => {
    const db = testDb();
    const homeId = await seedHome(db);
    await db.insert(itemTemplates).values({
      id: "tpl1",
      homeId,
      name: "Paint",
      category: "paint",
      fields: [{ key: "brand", label: "Brand", type: "text", required: true }],
    });

    const [row] = await db.select().from(itemTemplates);
    // jsonb became text({ mode: "json" }): drizzle serializes on write and
    // parses on read, so this must come back as a real array, not a string.
    expect(Array.isArray(row.fields)).toBe(true);
    expect(row.fields[0].key).toBe("brand");
    expect(row.isBuiltIn).toBe(false);

    // ...and SQLite must agree it is valid JSON, which it would not be if the
    // value had been stringified twice or stored as "[object Object]".
    const raw = await env.DB.prepare(
      "SELECT json_valid(fields) AS ok, typeof(fields) AS t FROM item_templates",
    ).first<{ ok: number; t: string }>();
    expect(raw?.ok).toBe(1);
    expect(raw?.t).toBe("text");
  });

  it("keeps money as exact decimal text, not float", async () => {
    const db = testDb();
    // The migration mapped numeric -> text specifically to avoid binary float
    // error in dollar amounts. 0.1 + 0.2 is the canonical demonstration; here
    // the risk is a value like 1234.10 coming back as 1234.0999999999999.
    await seedHome(db, { id: "h-money", purchasePrice: "1234.10" });
    const [row] = await db.select().from(homes);
    expect(row.purchasePrice).toBe("1234.10");
    expect(typeof row.purchasePrice).toBe("string");
  });
});
