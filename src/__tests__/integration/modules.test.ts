import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import {
  HOME_ID,
  USER_ID,
  resetDb,
  seedHome,
  seedUser,
  testDb,
} from "./_helpers";
import { initStorageProvider } from "@/lib/storage";
import { createRoom, deleteRoom, listRooms, updateRoom } from "@/lib/room";
import {
  createSystem,
  createSystemUnit,
  deleteSystem,
  deleteSystemUnit,
  listSystemUnits,
} from "@/lib/system";
import {
  createCustomTemplate,
  createItem,
  deleteCustomTemplate,
  listItemsByRoom,
  moveItem,
} from "@/lib/item";
import { createActivity, deleteActivity, listActivities } from "@/lib/activity";
import {
  calculateRoomReceiptTotal,
  createDocument,
  deleteDocument,
  downloadDocument,
  getDocument,
} from "@/lib/document";
import { getHome, getOrCreateHome, updateHome } from "@/lib/home";
import { createFloor, updateFloor } from "@/lib/floor";
import { createShape, linkShapeRoom, updateShape } from "@/lib/shape";
import { loadHouse } from "@/server/house";

/**
 * One real-D1 path per server module, plus the refusals those modules make.
 * These replace the old unit files that mocked `@/db/client` and asserted on
 * Drizzle builder chains. Documents use miniflare's local R2 bucket.
 */

beforeEach(async () => {
  await resetDb();
});

describe("rooms", () => {
  it("creates, renames and lists rooms; refuses unknown categories", async () => {
    const db = testDb();
    await seedHome(db);
    const k = await createRoom(HOME_ID, "Kitchen", "kitchen");
    await createRoom(HOME_ID, "Bath", "bathroom");
    await updateRoom(k.id, { name: "Big kitchen" });
    expect((await listRooms(HOME_ID)).map((r) => r.name)).toEqual([
      "Bath",
      "Big kitchen",
    ]);
    await expect(createRoom(HOME_ID, "X", "dungeon")).rejects.toThrow(
      "Invalid room category: dungeon",
    );
    await expect(updateRoom(k.id, { category: "nope" })).rejects.toThrow(
      "Invalid room category: nope",
    );
    await deleteRoom(k.id);
    expect(await listRooms(HOME_ID)).toHaveLength(1);
  });
});

describe("systems", () => {
  it("refuses to delete a system that still has units", async () => {
    const db = testDb();
    await seedHome(db);
    const hvac = await createSystem(HOME_ID, "HVAC");
    const unit = await createSystemUnit(hvac.id, "Furnace");
    await expect(deleteSystem(hvac.id)).rejects.toThrow(
      "This system contains sub-units",
    );
    await deleteSystemUnit(unit.id);
    expect(await listSystemUnits(hvac.id)).toEqual([]);
    await deleteSystem(hvac.id);
  });
});

describe("items and custom templates", () => {
  it("creates an item from a custom template, moves it with a log entry, and guards the template", async () => {
    const db = testDb();
    await seedHome(db);
    const kitchen = await createRoom(HOME_ID, "Kitchen", "kitchen");
    const garage = await createRoom(HOME_ID, "Garage", "garage");
    const tpl = await createCustomTemplate({
      homeId: HOME_ID,
      name: "Bike",
      category: "outdoor",
      fields: [
        {
          key: "size",
          label: "Size",
          type: "select",
          options: ["S", "M", "L"],
        },
      ],
    });
    const bike = await createItem({
      homeId: HOME_ID,
      templateId: tpl.id,
      name: "Road bike",
      roomId: kitchen.id,
      fields: { size: "M" },
      createdBy: USER_ID,
    });
    expect(bike.fields).toEqual({ size: "M" });

    await moveItem(bike.id, garage.id, USER_ID);
    expect(await listItemsByRoom(kitchen.id)).toEqual([]);
    expect((await listItemsByRoom(garage.id)).map((i) => i.name)).toEqual([
      "Road bike",
    ]);
    expect((await listActivities(HOME_ID)).map((a) => a.description)).toContain(
      'Moved "Road bike" from Kitchen to Garage',
    );

    await expect(deleteCustomTemplate(tpl.id)).rejects.toThrow(
      "Cannot delete template: items are using it",
    );
  });
});

describe("activities", () => {
  it("lists newest first and deletes", async () => {
    const db = testDb();
    await seedHome(db);
    const old = await createActivity({
      homeId: HOME_ID,
      type: "repair",
      timestamp: new Date("2026-01-01T00:00:00Z"),
      description: "Fixed tap",
      createdBy: USER_ID,
    });
    await createActivity({
      homeId: HOME_ID,
      type: "improvement",
      timestamp: new Date("2026-02-01T00:00:00Z"),
      description: "New boiler",
      createdBy: USER_ID,
    });
    expect((await listActivities(HOME_ID)).map((a) => a.description)).toEqual([
      "New boiler",
      "Fixed tap",
    ]);
    await deleteActivity(old.id);
    expect(await listActivities(HOME_ID)).toHaveLength(1);
  });
});

describe("documents (local R2)", () => {
  it("stores bytes in R2, logs receipts, sums room receipts and deletes both", async () => {
    const db = testDb();
    initStorageProvider(env.DOCUMENTS_BUCKET as never);
    await seedHome(db);
    const room = await createRoom(HOME_ID, "Kitchen", "kitchen");
    const bytes = new TextEncoder().encode("receipt body");
    const doc = await createDocument({
      homeId: HOME_ID,
      entityType: "room",
      entityId: room.id,
      type: "receipt",
      filename: "fridge receipt.pdf",
      mimeType: "application/pdf",
      fileContent: bytes,
      amount: "1299.99",
      uploadedBy: USER_ID,
    });
    expect(doc.size).toBe(bytes.byteLength);
    const down = await downloadDocument(doc.id);
    expect(new TextDecoder().decode(down?.content)).toBe("receipt body");
    expect(await calculateRoomReceiptTotal(HOME_ID, room.id, [])).toBe(1299.99);
    expect((await listActivities(HOME_ID)).map((a) => a.description)).toEqual([
      'Receipt uploaded: "fridge receipt.pdf" ($1299.99)',
    ]);

    await deleteDocument(doc.id);
    expect(await getDocument(doc.id)).toBeUndefined();
    expect(await env.DOCUMENTS_BUCKET.get(doc.storageKey)).toBeNull();
    await expect(deleteDocument(doc.id)).rejects.toThrow("Document not found");
  });
});

describe("home", () => {
  it("creates a home once per user and updates it", async () => {
    const db = testDb();
    await seedUser(db);
    const a = await getOrCreateHome(USER_ID);
    const b = await getOrCreateHome(USER_ID);
    expect(b.id).toBe(a.id);
    await updateHome(a.id, { address: "1 Elm St", purchasePrice: "250000" });
    expect((await getHome(USER_ID))?.address).toBe("1 Elm St");
  });
});

describe("floors and shapes", () => {
  it("refuses blank floor names, degenerate shapes and double-placing a room", async () => {
    const db = testDb();
    await seedHome(db);
    await expect(createFloor(HOME_ID, "   ")).rejects.toThrow(
      "Floor name is required",
    );
    const floor = await createFloor(HOME_ID, "Ground");
    await expect(updateFloor(floor.id, { name: " " })).rejects.toThrow(
      "Floor name is required",
    );
    const room = await createRoom(HOME_ID, "Kitchen", "kitchen");
    const square = [
      { x: 0, y: 0 },
      { x: 48, y: 0 },
      { x: 48, y: 48 },
      { x: 0, y: 48 },
    ];
    await expect(
      createShape({
        homeId: HOME_ID,
        floorId: floor.id,
        points: square.slice(0, 2),
      }),
    ).rejects.toThrow("at least 3 points");
    const a = await createShape({
      homeId: HOME_ID,
      floorId: floor.id,
      points: square,
    });
    const b = await createShape({
      homeId: HOME_ID,
      floorId: floor.id,
      points: square,
    });
    await expect(updateShape(a.id, { points: [] })).rejects.toThrow(
      "at least 3 points",
    );
    await linkShapeRoom(a.id, room.id);
    await expect(linkShapeRoom(b.id, room.id)).rejects.toThrow(
      "already placed",
    );
  });
});

describe("house model (server/house)", () => {
  it("loads rooms, floors, shapes and tasks in one round trip", async () => {
    const db = testDb();
    await seedHome(db);
    const room = await createRoom(HOME_ID, "Kitchen", "kitchen");
    const floor = await createFloor(HOME_ID, "Ground");
    const shape = await createShape({
      homeId: HOME_ID,
      floorId: floor.id,
      points: [
        { x: 0, y: 0 },
        { x: 24, y: 0 },
        { x: 24, y: 24 },
      ],
    });
    await linkShapeRoom(shape.id, room.id);
    const house = await loadHouse(USER_ID);
    expect(house?.home.id).toBe(HOME_ID);
    expect(house?.rooms.map((r) => r.name)).toEqual(["Kitchen"]);
    expect(house?.shapes.map((s) => s.roomId)).toEqual([room.id]);
    expect(await loadHouse("nobody")).toBeNull();
  });
});
