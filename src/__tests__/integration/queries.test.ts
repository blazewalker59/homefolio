import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, seedHome, seedRoom, testDb } from "./_helpers";
import { createFloor, listFloors } from "@/lib/floor";
import { createShape, linkShapeRoom } from "@/lib/shape";
import { calculateTotalInvested } from "@/lib/home";
import { searchHome } from "@/lib/search";
import { documents, shapes } from "@/db/schema";

/**
 * The app's own query functions, executed against a real D1.
 *
 * These target the specific places the Neon -> D1 migration could have broken
 * silently: the one hand-written SQL fragment in the codebase, the partial
 * unique index, the ILIKE -> LIKE swap, and the money-as-text decision. Each
 * one type-checks and passes the mocked unit tests either way.
 */

let homeId: string;

beforeEach(async () => {
  await resetDb();
  homeId = await seedHome(testDb());
});

describe("floor ordering (raw SQL against SQLite)", () => {
  it("appends floors using coalesce(max(sort_order), -1) + 1", async () => {
    // src/lib/floor.ts holds the only hand-written sql`` fragment in the app.
    // Postgres and SQLite happen to agree on coalesce() and max(), but that is
    // a fact about these two functions, not a guarantee — and a `::int` cast
    // or now() in here would be a hard parse error on SQLite, not a subtle
    // wrong answer. This executes it.
    const basement = await createFloor(homeId, "Basement");
    const ground = await createFloor(homeId, "Ground");
    const upstairs = await createFloor(homeId, "Upstairs");

    expect(basement.sortOrder).toBe(0);
    expect(ground.sortOrder).toBe(1);
    expect(upstairs.sortOrder).toBe(2);

    const listed = await listFloors(homeId);
    expect(listed.map((f) => f.name)).toEqual([
      "Basement",
      "Ground",
      "Upstairs",
    ]);
  });

  it("starts at 0 for a home with no floors", async () => {
    // The coalesce() branch: max() over zero rows is NULL, not 0.
    const first = await createFloor(homeId, "Only Floor");
    expect(first.sortOrder).toBe(0);
  });
});

describe("shape <-> room partial unique index", () => {
  it("allows many unlinked shapes but only one shape per room", async () => {
    const floor = await createFloor(homeId, "Ground");
    const roomId = await seedRoom(testDb(), { id: "r1", homeId });

    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const a = await createShape({ homeId, floorId: floor.id, points: square });
    const b = await createShape({ homeId, floorId: floor.id, points: square });

    // Two shapes with room_id NULL coexist — that is what makes the index
    // partial. A plain UNIQUE index would have rejected the second one.
    const unlinked = await testDb().select().from(shapes);
    expect(unlinked).toHaveLength(2);

    await linkShapeRoom(a.id, roomId);
    // The app guards this case itself, so it fails before reaching SQLite.
    await expect(linkShapeRoom(b.id, roomId)).rejects.toThrow(
      /already placed/i,
    );
  });

  it("enforces the constraint in the database, not just the app", async () => {
    const floor = await createFloor(homeId, "Ground");
    const roomId = await seedRoom(testDb(), { id: "r1", homeId });
    const pts = JSON.stringify([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ]);

    const insert = (id: string) =>
      env.DB.prepare(
        "INSERT INTO shapes (id, home_id, floor_id, room_id, points) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(id, homeId, floor.id, roomId, pts)
        .run();

    await insert("s1");
    // Bypassing linkShapeRoom's guard: the index itself must refuse this, or
    // the 1-room-1-shape invariant only holds as long as every write goes
    // through the helper.
    await expect(insert("s2")).rejects.toThrow(/UNIQUE|constraint/i);
  });
});

describe("search (ILIKE -> LIKE)", () => {
  it("matches case-insensitively", async () => {
    const db = testDb();
    await seedRoom(db, { id: "r1", homeId, name: "Primary Bedroom" });
    await seedRoom(db, { id: "r2", homeId, name: "Kitchen" });

    // Postgres ILIKE had to become LIKE. SQLite's LIKE is case-insensitive by
    // default, so this should still match — but that is a property of SQLite
    // worth pinning down rather than assuming, since losing it would silently
    // degrade search to case-sensitive.
    for (const q of ["bedroom", "BEDROOM", "BeDrOoM"]) {
      const results = await searchHome(homeId, q);
      expect(
        results.rooms.map((r) => r.name),
        `query ${q}`,
      ).toEqual(["Primary Bedroom"]);
    }

    const none = await searchHome(homeId, "garage");
    expect(none.total).toBe(0);
  });
});

describe("money as text", () => {
  it("sums receipt amounts without float drift", async () => {
    const db = testDb();
    // Three values chosen because they are not representable exactly in binary
    // floating point. Stored as text and parsed at the edge, they add up.
    for (const [i, amount] of ["0.10", "0.20", "1234.10"].entries()) {
      await db.insert(documents).values({
        id: `d${i}`,
        homeId,
        entityType: "home",
        entityId: homeId,
        type: "receipt",
        filename: `r${i}.pdf`,
        mimeType: "application/pdf",
        size: 1,
        storageKey: `key-${i}`,
        amount,
        uploadedBy: "user-under-test",
      });
    }

    const total = await calculateTotalInvested(homeId, "100000.00");
    expect(total).toBeCloseTo(101234.4, 2);
  });
});
