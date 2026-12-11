import { applyD1Migrations, env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import {
  HOME_ID,
  USER_ID,
  resetDb,
  seedHome,
  seedRoom,
  seedUser,
  testDb,
} from "./_helpers";
import { completeTask, createTask, listTasks } from "@/lib/maintenance";
import { listActivities } from "@/lib/activity";
import { activities, homes, maintenanceTasks, rooms } from "@/db/schema";

/**
 * Maintenance reminders against a real D1: the additive migration, the
 * schedule round-trip (timestamps are epoch seconds on disk), and "mark done"
 * writing the activity log atomically.
 */

beforeEach(async () => {
  await resetDb();
});

describe("migration 0001_maintenance_tasks", () => {
  it("is additive: applying it to a database with existing data keeps every row", async () => {
    const db = testDb();
    await seedHome(db);
    await seedRoom(db, {
      id: "room-1",
      homeId: HOME_ID,
      name: "Kitchen",
      category: "kitchen",
    });
    await db.insert(activities).values({
      id: "act-1",
      homeId: HOME_ID,
      type: "repair",
      timestamp: new Date("2026-01-02T00:00:00Z"),
      description: "Fixed the tap",
      createdBy: USER_ID,
    });

    // Roll the database back to "before 0001": drop the table and forget the
    // migration, exactly as production looked before this release.
    await env.DB.batch([
      env.DB.prepare("DROP TABLE maintenance_tasks"),
      env.DB.prepare("DELETE FROM d1_migrations WHERE name LIKE '0001%'"),
    ]);
    const before = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='maintenance_tasks'",
    ).all();
    expect(before.results).toHaveLength(0);

    // Re-apply: only 0001 is pending.
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

    const applied = await env.DB.prepare(
      "SELECT name FROM d1_migrations ORDER BY id",
    ).all<{ name: string }>();
    expect(applied.results.map((r) => r.name)).toEqual([
      "0000_fat_chimera.sql",
      "0001_maintenance_tasks.sql",
    ]);
    expect(await db.select().from(homes)).toHaveLength(1);
    expect((await db.select().from(rooms))[0].name).toBe("Kitchen");
    expect((await db.select().from(activities))[0].description).toBe(
      "Fixed the tap",
    );
    expect(await db.select().from(maintenanceTasks)).toEqual([]);
  });

  it("cascades tasks away with their home", async () => {
    const db = testDb();
    await seedHome(db);
    await createTask({ homeId: HOME_ID, title: "Gutters", intervalDays: 180 });
    await env.DB.prepare("PRAGMA foreign_keys = ON").run();
    await db.delete(homes);
    expect(await db.select().from(maintenanceTasks)).toEqual([]);
  });
});

describe("maintenance tasks", () => {
  it("stores dates as day-aligned timestamps and lists soonest first", async () => {
    const db = testDb();
    await seedHome(db);
    const now = new Date("2026-12-10T18:30:00Z");
    await createTask({
      homeId: HOME_ID,
      title: "Later",
      intervalDays: 30,
      firstDueAt: new Date("2027-01-20T00:00:00Z"),
      now,
    });
    const t = await createTask({
      homeId: HOME_ID,
      title: "Filter",
      intervalDays: 90,
      lastDoneAt: new Date("2026-09-05T12:00:00Z"),
      now,
    });
    expect(t.nextDueAt.toISOString()).toBe("2026-12-04T00:00:00.000Z");
    expect(t.lastDoneAt).toBeInstanceOf(Date);
    const list = await listTasks(HOME_ID);
    expect(list.map((x) => x.title)).toEqual(["Filter", "Later"]);
  });

  it("mark done reschedules and writes a linked maintenance activity", async () => {
    const db = testDb();
    await seedHome(db);
    await seedRoom(db, {
      id: "room-1",
      homeId: HOME_ID,
      name: "Hallway",
      category: "hallway",
    });
    const task = await createTask({
      homeId: HOME_ID,
      title: "Test smoke alarms",
      intervalDays: 180,
      entityType: "room",
      entityId: "room-1",
    });

    const doneAt = new Date("2026-12-10T21:00:00Z");
    const { task: updated, activity } = await completeTask({
      homeId: HOME_ID,
      taskId: task.id,
      userId: USER_ID,
      doneAt,
    });

    expect(updated.lastDoneAt?.toISOString()).toBe("2026-12-10T21:00:00.000Z");
    expect(updated.nextDueAt.toISOString()).toBe("2027-06-08T00:00:00.000Z");
    expect(activity).toMatchObject({
      type: "maintenance",
      description: "Test smoke alarms",
      entityType: "room",
      entityId: "room-1",
    });
    const log = await listActivities(HOME_ID);
    expect(log).toHaveLength(1);
  });

  it("refuses to complete another home's task", async () => {
    const db = testDb();
    await seedHome(db);
    await seedHome(db, {
      id: "other-home",
      userId: await seedUser(db, { id: "other-user" }),
    });
    const theirs = await createTask({
      homeId: "other-home",
      title: "Theirs",
      intervalDays: 30,
    });
    await expect(
      completeTask({ homeId: HOME_ID, taskId: theirs.id, userId: USER_ID }),
    ).rejects.toThrow(/not found/);
    expect(await listActivities("other-home")).toHaveLength(0);
  });

  it("rejects bad input", async () => {
    await seedHome(testDb());
    await expect(
      createTask({ homeId: HOME_ID, title: "  ", intervalDays: 30 }),
    ).rejects.toThrow(/title/);
    await expect(
      createTask({ homeId: HOME_ID, title: "x", intervalDays: 0 }),
    ).rejects.toThrow(/Interval/);
    await expect(
      createTask({
        homeId: HOME_ID,
        title: "x",
        intervalDays: 7,
        entityType: "room",
      }),
    ).rejects.toThrow(/together/);
  });
});
