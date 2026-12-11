/**
 * House layout engine (pure).
 *
 * Turns what the user has told us — rooms, plus optional Blueprint floors and
 * shapes — into floors of room polygons that the isometric cutaway can draw.
 *
 * - If any shape is linked to a room, the Blueprint is the source of truth.
 *   Rooms without a shape are listed as "unplaced" (outdoor ones go to the
 *   yard) instead of being guessed into the plan.
 * - If nothing has been placed yet, rooms are auto-packed into a tidy
 *   rectangular footprint so existing homes render immediately. The result
 *   can be saved as Blueprint shapes and refined in the layout editor.
 */

import { bbox, normalizePolygon, polygonArea, rectPolygon } from "./geometry";
import type { Pt } from "./geometry";

/** World units per Blueprint grid cell (matches BlueprintCanvas GRID). */
export const BLUEPRINT_GRID = 24;

export interface LayoutRoomInput {
  id: string;
  name: string;
  category: string;
  sortOrder?: number;
}

export interface LayoutFloorInput {
  id: string;
  name: string;
  sortOrder: number;
}

export interface LayoutShapeInput {
  id: string;
  floorId: string;
  roomId: string | null;
  points: Array<Pt>;
  label?: string | null;
}

export interface PlacedRoom {
  /** null for an unlinked Blueprint shape (drawn, but not a room yet). */
  roomId: string | null;
  shapeId: string | null;
  name: string;
  category: string;
  polygon: Array<Pt>;
}

export interface LayoutFloor {
  id: string;
  name: string;
  /** True for floors invented by auto-layout (not stored in the Blueprint). */
  virtual: boolean;
  rooms: Array<PlacedRoom>;
}

export interface HouseLayout {
  source: "blueprint" | "auto" | "empty";
  floors: Array<LayoutFloor>;
  /** Indoor rooms that exist but have no shape in the Blueprint. */
  unplaced: Array<LayoutRoomInput>;
  /** Outdoor rooms (porch, patio…) — shown in the yard tray, not the plan. */
  yard: Array<LayoutRoomInput>;
  defaultFloorId: string | null;
}

export const OUTDOOR_CATEGORIES = new Set(["porch", "patio"]);

/** Footprint (w × d grid cells) used by auto-layout, by room category. */
const SIZES: Record<string, [number, number]> = {
  living_room: [7, 6],
  family_room: [6, 5],
  kitchen: [6, 5],
  dining_room: [5, 4],
  media_room: [5, 5],
  office: [4, 4],
  bedroom: [5, 4],
  guest_room: [4, 4],
  nursery: [4, 4],
  playroom: [5, 4],
  bathroom: [3, 4],
  hallway: [3, 3],
  laundry_room: [3, 3],
  mudroom: [3, 3],
  utility_room: [3, 3],
  storage: [3, 3],
  pantry: [2, 3],
  closet: [2, 2],
  gym: [4, 4],
  workshop: [5, 4],
  garage: [6, 6],
  basement: [7, 6],
  attic: [6, 5],
  other: [4, 4],
};

/** Packing order: living spaces first, service rooms after, garage at the end. */
const ORDER = [
  "living_room",
  "family_room",
  "kitchen",
  "dining_room",
  "media_room",
  "office",
  "playroom",
  "bedroom",
  "guest_room",
  "nursery",
  "bathroom",
  "hallway",
  "mudroom",
  "laundry_room",
  "pantry",
  "closet",
  "utility_room",
  "storage",
  "gym",
  "workshop",
  "other",
  "basement",
  "attic",
  "garage",
];

export function roomSize(category: string): [number, number] {
  return SIZES[category] ?? SIZES.other;
}

function orderIndex(category: string) {
  const i = ORDER.indexOf(category);
  return i === -1 ? ORDER.indexOf("other") : i;
}

/**
 * Shelf-pack rooms into rows of roughly equal width, then stretch each row so
 * the footprint is a clean rectangle with no gaps. Deterministic for a given
 * input order.
 */
export function packRooms(rooms: Array<LayoutRoomInput>): Array<{
  room: LayoutRoomInput;
  x: number;
  y: number;
  w: number;
  d: number;
}> {
  if (rooms.length === 0) return [];
  const sorted = [...rooms].sort(
    (a, b) =>
      orderIndex(a.category) - orderIndex(b.category) ||
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
  const sizes = sorted.map((r) => roomSize(r.category));
  const total = sizes.reduce((s, [w, d]) => s + w * d, 0);
  const widest = Math.max(...sizes.map(([w]) => w));
  const rowWidth = Math.max(widest, Math.round(Math.sqrt(total * 1.6)));

  type Cell = {
    room: LayoutRoomInput;
    x: number;
    y: number;
    w: number;
    d: number;
  };
  const rows: Array<Array<Cell>> = [];
  let row: Array<Cell> = [];
  let x = 0;
  sorted.forEach((room, i) => {
    const [w, d] = sizes[i];
    if (x + w > rowWidth && row.length > 0) {
      rows.push(row);
      row = [];
      x = 0;
    }
    row.push({ room, x, y: 0, w, d });
    x += w;
  });
  if (row.length) rows.push(row);

  const out: Array<Cell> = [];
  let y = 0;
  for (const r of rows) {
    const depth = Math.max(...r.map((c) => c.d));
    const used = r.reduce((s, c) => s + c.w, 0);
    // Spread spare width over the row so every row spans the full footprint.
    const spare = rowWidth - used;
    let cx = 0;
    r.forEach((c, i) => {
      const extra =
        Math.floor(spare / r.length) + (i < spare % r.length ? 1 : 0);
      out.push({ ...c, x: cx, y, w: c.w + extra, d: depth });
      cx += c.w + extra;
    });
    y += depth;
  }
  return out;
}

function autoFloors(rooms: Array<LayoutRoomInput>): Array<LayoutFloor> {
  const groups: Array<{
    id: string;
    name: string;
    rooms: Array<LayoutRoomInput>;
  }> = [
    { id: "auto-basement", name: "Basement", rooms: [] },
    { id: "auto-main", name: "Main floor", rooms: [] },
    { id: "auto-attic", name: "Attic", rooms: [] },
  ];
  for (const r of rooms) {
    if (r.category === "basement") groups[0].rooms.push(r);
    else if (r.category === "attic") groups[2].rooms.push(r);
    else groups[1].rooms.push(r);
  }
  return groups
    .filter((g) => g.rooms.length > 0)
    .map((g) => ({
      id: g.id,
      name: g.name,
      virtual: true,
      rooms: packRooms(g.rooms).map((c) => ({
        roomId: c.room.id,
        shapeId: null,
        name: c.room.name,
        category: c.room.category,
        polygon: rectPolygon(c.x, c.y, c.w, c.d),
      })),
    }));
}

function snap(v: number) {
  return Math.round(v * 2) / 2;
}

export function buildHouseLayout(input: {
  rooms: Array<LayoutRoomInput>;
  floors: Array<LayoutFloorInput>;
  shapes: Array<LayoutShapeInput>;
}): HouseLayout {
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const floorIds = new Set(input.floors.map((f) => f.id));
  const shapes = input.shapes.filter(
    (s) =>
      floorIds.has(s.floorId) &&
      s.points.length >= 3 &&
      (s.roomId === null || roomsById.has(s.roomId)),
  );
  const linked = shapes.filter((s) => s.roomId !== null);

  if (linked.length === 0) {
    const yard = input.rooms.filter((r) => OUTDOOR_CATEGORIES.has(r.category));
    const indoor = input.rooms.filter(
      (r) => !OUTDOOR_CATEGORIES.has(r.category),
    );
    const floors = autoFloors(indoor);
    return {
      source: floors.length ? "auto" : "empty",
      floors,
      unplaced: [],
      yard,
      defaultFloorId:
        floors.find((f) => f.id === "auto-main")?.id ?? floors[0]?.id ?? null,
    };
  }

  // Blueprint mode: convert world units to grid cells on a shared origin so
  // floors stack aligned.
  const all = shapes.flatMap((s) => s.points);
  const origin = bbox(
    all.map((p) => ({ x: p.x / BLUEPRINT_GRID, y: p.y / BLUEPRINT_GRID })),
  );
  const placedIds = new Set(linked.map((s) => s.roomId as string));

  const floors: Array<LayoutFloor> = [...input.floors]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((f) => ({
      id: f.id,
      name: f.name,
      virtual: false,
      rooms: shapes
        .filter((s) => s.floorId === f.id)
        .map((s) => {
          const room = s.roomId ? roomsById.get(s.roomId) : undefined;
          const polygon = normalizePolygon(
            s.points.map((p) => ({
              x: snap(p.x / BLUEPRINT_GRID - origin.minX),
              y: snap(p.y / BLUEPRINT_GRID - origin.minY),
            })),
          );
          return {
            roomId: room?.id ?? null,
            shapeId: s.id,
            name: room?.name ?? s.label ?? "Unnamed space",
            category: room?.category ?? "other",
            polygon,
          };
        })
        .filter((r) => r.polygon.length >= 3 && polygonArea(r.polygon) > 0),
    }))
    .filter((f) => f.rooms.length > 0);

  const notPlaced = input.rooms.filter((r) => !placedIds.has(r.id));
  const yard = notPlaced.filter((r) => OUTDOOR_CATEGORIES.has(r.category));
  const unplaced = notPlaced.filter((r) => !OUTDOOR_CATEGORIES.has(r.category));

  const best = [...floors].sort(
    (a, b) =>
      b.rooms.filter((r) => r.roomId).length -
      a.rooms.filter((r) => r.roomId).length,
  )[0];

  return {
    source: "blueprint",
    floors,
    unplaced,
    yard,
    defaultFloorId: best?.id ?? null,
  };
}

/** One floor's worth of Blueprint shapes that auto-arrange will create. */
export interface ArrangeFloorPlan {
  /** An existing Blueprint floor, or null when one named `name` must be created. */
  floorId: string | null;
  name: string;
  /** New shapes, in Blueprint world units, each linked to one room. */
  shapes: Array<{ roomId: string; points: Array<Pt> }>;
}

function toBlueprintPoints(poly: Array<Pt>, dx = 0, dy = 0): Array<Pt> {
  return poly.map((p) => ({
    x: (p.x + dx) * BLUEPRINT_GRID,
    y: (p.y + dy) * BLUEPRINT_GRID,
  }));
}

/**
 * Plan the "auto-arrange" write (pure; the server function performs it).
 *
 * - Nothing placed yet: one entry per auto floor, reusing an existing floor
 *   with the same name (case-insensitive), and a shape per room.
 * - Some rooms placed: pack the unplaced indoor rooms into a new row below
 *   everything already drawn on the chosen floor (default: the layout's
 *   default floor). Throws if that floor doesn't exist.
 *
 * Never moves or deletes existing shapes.
 */
export function planAutoArrange(
  input: {
    rooms: Array<LayoutRoomInput>;
    floors: Array<LayoutFloorInput>;
    shapes: Array<LayoutShapeInput>;
  },
  floorId?: string,
): Array<ArrangeFloorPlan> {
  const layout = buildHouseLayout(input);
  if (layout.source === "auto") {
    const existing = new Map(
      input.floors.map((f) => [f.name.toLowerCase(), f.id]),
    );
    return layout.floors.map((floor) => ({
      floorId: existing.get(floor.name.toLowerCase()) ?? null,
      name: floor.name,
      shapes: floor.rooms.flatMap((room) =>
        room.roomId
          ? [{ roomId: room.roomId, points: toBlueprintPoints(room.polygon) }]
          : [],
      ),
    }));
  }
  if (layout.source !== "blueprint" || layout.unplaced.length === 0) return [];
  const target = floorId ?? layout.defaultFloorId;
  const floor = input.floors.find((f) => f.id === target);
  if (!floor) throw new Error("Floor not found or access denied");
  const onFloor = input.shapes
    .filter((s) => s.floorId === floor.id)
    .flatMap((s) => s.points);
  const b = onFloor.length ? bbox(onFloor) : { minX: 0, maxY: 0 };
  const dx = Math.round(b.minX / BLUEPRINT_GRID);
  const dy = Math.round(b.maxY / BLUEPRINT_GRID) + 1;
  return [
    {
      floorId: floor.id,
      name: floor.name,
      shapes: packRooms(layout.unplaced).map((c) => ({
        roomId: c.room.id,
        points: toBlueprintPoints(rectPolygon(c.x, c.y, c.w, c.d), dx, dy),
      })),
    },
  ];
}

/** Find which floor a room is on (null if unplaced/yard). */
export function floorOfRoom(
  layout: HouseLayout,
  roomId: string,
): string | null {
  for (const f of layout.floors) {
    if (f.rooms.some((r) => r.roomId === roomId)) return f.id;
  }
  return null;
}
