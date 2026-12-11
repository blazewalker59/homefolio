/**
 * The house model: everything the isometric home screen, room page and Upkeep
 * page need, in one round trip.
 *
 * Also hosts the "auto-arrange" write path that turns the automatic layout
 * into real Blueprint floors + shapes the user can then edit.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { calculateTotalInvested, getHome } from "@/lib/home";
import { requireSessionUser } from "@/lib/auth/session";
import { listRooms } from "@/lib/room";
import { listItems } from "@/lib/item";
import { listSystemUnits, listSystems } from "@/lib/system";
import { createFloor, listFloors } from "@/lib/floor";
import { createShape, linkShapeRoom, listShapesByHome } from "@/lib/shape";
import { listTasks } from "@/lib/maintenance";
import { listActivities } from "@/lib/activity";
import { listDocumentsByHome } from "@/lib/document";
import { planAutoArrange } from "@/lib/iso/layout";

export interface HouseItem {
  id: string;
  name: string;
  roomId: string | null;
  systemUnitId: string | null;
  systemId: string | null;
  templateCategory: string | null;
  templateName: string | null;
}

export interface HouseTask {
  id: string;
  title: string;
  intervalDays: number;
  lastDoneAt: Date | null;
  nextDueAt: Date;
  notes: string | null;
  entityType: "room" | "system" | "item" | null;
  entityId: string | null;
  /** Human name of the linked thing ("Furnace filter", "Kitchen", "HVAC"). */
  entityName: string | null;
  /** Room the task physically lives in, for pins on the cutaway. */
  roomId: string | null;
}

/** Exported for the real-D1 integration test; not a server function. */
export async function loadHouse(userId: string) {
  const home = await getHome(userId);
  if (!home) return null;
  const [
    roomsList,
    itemsRaw,
    systemsList,
    floorsList,
    shapesList,
    tasks,
    acts,
    docs,
    totalInvested,
  ] = await Promise.all([
    listRooms(home.id),
    listItems(home.id),
    listSystems(home.id),
    listFloors(home.id),
    listShapesByHome(home.id),
    listTasks(home.id),
    listActivities(home.id),
    listDocumentsByHome(home.id),
    calculateTotalInvested(home.id, home.purchasePrice),
  ]);
  const units = (
    await Promise.all(systemsList.map((s) => listSystemUnits(s.id)))
  ).flat();
  const unitSystem = new Map(units.map((u) => [u.id, u.systemId]));

  const items: Array<HouseItem> = itemsRaw.map((i) => ({
    id: i.id,
    name: i.name,
    roomId: i.roomId,
    systemUnitId: i.systemUnitId,
    systemId: i.systemUnitId ? (unitSystem.get(i.systemUnitId) ?? null) : null,
    templateCategory: i.template?.category ?? null,
    templateName: i.template?.name ?? null,
  }));

  const roomName = new Map(roomsList.map((r) => [r.id, r.name]));
  const systemName = new Map(systemsList.map((s) => [s.id, s.name]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const systemRoom = new Map<string, string>();
  for (const i of items)
    if (i.systemId && i.roomId && !systemRoom.has(i.systemId))
      systemRoom.set(i.systemId, i.roomId);

  const houseTasks: Array<HouseTask> = tasks.map((t) => {
    const et = t.entityType as HouseTask["entityType"];
    let entityName: string | null = null;
    let roomId: string | null = null;
    if (et === "room" && t.entityId) {
      entityName = roomName.get(t.entityId) ?? null;
      roomId = entityName ? t.entityId : null;
    } else if (et === "item" && t.entityId) {
      const it = itemById.get(t.entityId);
      entityName = it?.name ?? null;
      roomId = it?.roomId ?? null;
    } else if (et === "system" && t.entityId) {
      entityName = systemName.get(t.entityId) ?? null;
      roomId = systemRoom.get(t.entityId) ?? null;
    }
    return {
      id: t.id,
      title: t.title,
      intervalDays: t.intervalDays,
      lastDoneAt: t.lastDoneAt,
      nextDueAt: t.nextDueAt,
      notes: t.notes,
      entityType: et,
      entityId: t.entityId,
      entityName,
      roomId,
    };
  });

  return {
    home,
    totalInvested,
    rooms: roomsList.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      sortOrder: r.sortOrder,
    })),
    floors: floorsList.map((f) => ({
      id: f.id,
      name: f.name,
      sortOrder: f.sortOrder,
    })),
    shapes: shapesList.map((s) => ({
      id: s.id,
      floorId: s.floorId,
      roomId: s.roomId,
      points: s.points,
      label: s.label,
    })),
    items,
    systems: systemsList.map((s) => ({
      id: s.id,
      name: s.name,
      units: units
        .filter((u) => u.systemId === s.id)
        .map((u) => ({ id: u.id, name: u.name })),
    })),
    tasks: houseTasks,
    recentActivities: acts.slice(0, 8).map((a) => ({
      id: a.id,
      type: a.type,
      timestamp: a.timestamp,
      description: a.description,
      entityType: a.entityType,
      entityId: a.entityId,
    })),
    documents: docs.map((d) => ({
      id: d.id,
      entityType: d.entityType,
      entityId: d.entityId,
      type: d.type,
      filename: d.filename,
      amount: d.amount,
    })),
  };
}

export type HouseModel = NonNullable<Awaited<ReturnType<typeof loadHouse>>>;

export const getHouseFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const user = await requireSessionUser();
    return loadHouse(user.id);
  },
);

const autoArrangeSchema = z.object({
  /** Mixed mode: which floor to put unplaced rooms on. */
  floorId: z.string().uuid().optional(),
});

/**
 * Persist an automatic layout as Blueprint shapes.
 *
 * - Nothing placed yet: create floors for the auto floors (reusing a floor
 *   with the same name) and a shape per room.
 * - Some rooms placed: pack the unplaced indoor rooms into a new row below
 *   the existing plan on the chosen floor.
 *
 * Never moves or deletes existing shapes.
 */
export const autoArrangeRoomsFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => autoArrangeSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await requireSessionUser();
    const house = await loadHouse(user.id);
    if (!house) throw new Error("No home found for this user");
    const homeId = house.home.id;
    let created = 0;
    for (const plan of planAutoArrange(house, data.floorId)) {
      const floorId = plan.floorId ?? (await createFloor(homeId, plan.name)).id;
      for (const s of plan.shapes) {
        const shape = await createShape({
          homeId,
          floorId,
          points: s.points,
          label: null,
        });
        await linkShapeRoom(shape.id, s.roomId);
        created++;
      }
    }
    return { created };
  });
