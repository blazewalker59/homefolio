import { describe, expect, it } from "vitest";
import type { LayoutRoomInput } from "@/lib/iso/layout";
import {
  BLUEPRINT_GRID,
  buildHouseLayout,
  floorOfRoom,
  packRooms,
} from "@/lib/iso/layout";
import { bbox, polygonArea, signedArea } from "@/lib/iso/geometry";

const room = (id: string, category: string, name = id): LayoutRoomInput => ({
  id,
  name,
  category,
});

function overlaps(
  a: { x: number; y: number; w: number; d: number },
  b: { x: number; y: number; w: number; d: number },
) {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d
  );
}

describe("packRooms", () => {
  it("packs into a gap-free rectangle with no overlaps", () => {
    const rooms = [
      room("k", "kitchen"),
      room("l", "living_room"),
      room("b1", "bedroom"),
      room("b2", "bedroom"),
      room("ba", "bathroom"),
      room("g", "garage"),
      room("h", "hallway"),
    ];
    const cells = packRooms(rooms);
    expect(cells).toHaveLength(rooms.length);
    for (let i = 0; i < cells.length; i++)
      for (let j = i + 1; j < cells.length; j++)
        expect(
          overlaps(cells[i], cells[j]),
          `${cells[i].room.id}/${cells[j].room.id}`,
        ).toBe(false);
    const area = cells.reduce((s, c) => s + c.w * c.d, 0);
    const b = bbox(
      cells.flatMap((c) => [
        { x: c.x, y: c.y },
        { x: c.x + c.w, y: c.y + c.d },
      ]),
    );
    expect(area).toBe(b.w * b.h);
  });

  it("is deterministic regardless of input order", () => {
    const rooms = [
      room("a", "kitchen"),
      room("b", "bedroom"),
      room("c", "bathroom"),
      room("d", "office"),
    ];
    const one = packRooms(rooms).map((c) => [c.room.id, c.x, c.y, c.w, c.d]);
    const two = packRooms([...rooms].reverse()).map((c) => [
      c.room.id,
      c.x,
      c.y,
      c.w,
      c.d,
    ]);
    expect(two).toEqual(one);
  });

  it("puts living spaces first and the garage last", () => {
    const cells = packRooms([
      room("g", "garage"),
      room("b", "bedroom"),
      room("l", "living_room"),
    ]);
    expect(cells[0].room.id).toBe("l");
    expect(cells[cells.length - 1].room.id).toBe("g");
  });

  it("handles a home with many rooms", () => {
    const rooms = Array.from({ length: 60 }, (_, i) =>
      room(
        `r${i}`,
        ["bedroom", "bathroom", "closet", "office", "kitchen"][i % 5],
      ),
    );
    const cells = packRooms(rooms);
    expect(cells).toHaveLength(60);
    for (let i = 0; i < cells.length; i++)
      for (let j = i + 1; j < cells.length; j++)
        expect(overlaps(cells[i], cells[j])).toBe(false);
    // Roughly square-ish, not one endless row.
    const b = bbox(
      cells.flatMap((c) => [
        { x: c.x, y: c.y },
        { x: c.x + c.w, y: c.y + c.d },
      ]),
    );
    expect(b.w / b.h).toBeLessThan(4);
    expect(b.h / b.w).toBeLessThan(4);
  });

  it("returns nothing for no rooms", () => {
    expect(packRooms([])).toEqual([]);
  });
});

describe("buildHouseLayout — automatic (nothing placed yet)", () => {
  const rooms = [
    room("k", "kitchen", "Kitchen"),
    room("b", "bedroom", "Bedroom"),
    room("bs", "basement", "Basement"),
    room("p", "porch", "Front Porch"),
    room("pt", "patio", "Patio"),
  ];

  it("renders existing homes immediately by auto-arranging", () => {
    const layout = buildHouseLayout({ rooms, floors: [], shapes: [] });
    expect(layout.source).toBe("auto");
    expect(layout.floors.map((f) => f.name)).toEqual([
      "Basement",
      "Main floor",
    ]);
    expect(layout.defaultFloorId).toBe("auto-main");
    expect(layout.yard.map((r) => r.id).sort()).toEqual(["p", "pt"]);
    expect(layout.unplaced).toEqual([]);
    expect(floorOfRoom(layout, "bs")).toBe("auto-basement");
  });

  it("ignores Blueprint floors that have no linked shapes", () => {
    const layout = buildHouseLayout({
      rooms,
      floors: [{ id: "f1", name: "Ground", sortOrder: 0 }],
      shapes: [
        {
          id: "s1",
          floorId: "f1",
          roomId: null,
          points: [
            { x: 0, y: 0 },
            { x: 24, y: 0 },
            { x: 24, y: 24 },
          ],
          label: "Shed",
        },
      ],
    });
    expect(layout.source).toBe("auto");
  });

  it("is empty for a home with no rooms", () => {
    const layout = buildHouseLayout({ rooms: [], floors: [], shapes: [] });
    expect(layout.source).toBe("empty");
    expect(layout.defaultFloorId).toBeNull();
  });
});

describe("buildHouseLayout — from the Blueprint", () => {
  const G = BLUEPRINT_GRID;
  const rect = (x: number, y: number, w: number, h: number) => [
    { x: x * G, y: y * G },
    { x: (x + w) * G, y: y * G },
    { x: (x + w) * G, y: (y + h) * G },
    { x: x * G, y: (y + h) * G },
  ];
  const rooms = [
    room("k", "kitchen", "Kitchen"),
    room("l", "living_room", "Living"),
    room("bed", "bedroom", "Bedroom"),
    room("cellar", "storage", "Cellar"),
    room("porch", "porch", "Porch"),
  ];
  const floors = [
    { id: "up", name: "Upstairs", sortOrder: 1 },
    { id: "gr", name: "Ground", sortOrder: 0 },
  ];
  // Offset origin on purpose: grid cells 10..16 → should normalise to 0.
  const shapes = [
    { id: "s1", floorId: "gr", roomId: "k", points: rect(10, 4, 6, 5) },
    { id: "s2", floorId: "gr", roomId: "l", points: rect(16, 4, 5, 5) },
    // L-shape, wound counter-clockwise on purpose
    {
      id: "s3",
      floorId: "up",
      roomId: "bed",
      points: [
        { x: 10 * G, y: 4 * G },
        { x: 10 * G, y: 10 * G },
        { x: 16 * G, y: 10 * G },
        { x: 16 * G, y: 8 * G },
        { x: 12 * G, y: 8 * G },
        { x: 12 * G, y: 4 * G },
      ],
    },
    {
      id: "s4",
      floorId: "up",
      roomId: null,
      points: rect(16, 4, 3, 3),
      label: "Closet nook",
    },
    { id: "s5", floorId: "nope", roomId: "cellar", points: rect(0, 0, 2, 2) },
  ];
  const layout = buildHouseLayout({ rooms, floors, shapes });

  it("uses the Blueprint, ordered bottom-up, on a shared origin", () => {
    expect(layout.source).toBe("blueprint");
    expect(layout.floors.map((f) => f.id)).toEqual(["gr", "up"]);
    const all = layout.floors.flatMap((f) => f.rooms.flatMap((r) => r.polygon));
    const b = bbox(all);
    expect(b.minX).toBe(0);
    expect(b.minY).toBe(0);
    const kitchen = layout.floors[0].rooms.find((r) => r.roomId === "k")!;
    expect(polygonArea(kitchen.polygon)).toBe(30);
  });

  it("keeps L-shaped rooms as polygons, wound clockwise", () => {
    const bed = layout.floors[1].rooms.find((r) => r.roomId === "bed")!;
    expect(bed.polygon).toHaveLength(6);
    expect(signedArea(bed.polygon)).toBeGreaterThan(0);
    expect(polygonArea(bed.polygon)).toBe(6 * 2 + 2 * 4);
  });

  it("keeps unlinked shapes as unnamed-but-labelled spaces", () => {
    const nook = layout.floors[1].rooms.find((r) => r.shapeId === "s4")!;
    expect(nook.roomId).toBeNull();
    expect(nook.name).toBe("Closet nook");
  });

  it("lists rooms without a shape as unplaced, outdoor ones in the yard", () => {
    expect(layout.unplaced.map((r) => r.id)).toEqual(["cellar"]); // its shape is on a foreign floor
    expect(layout.yard.map((r) => r.id)).toEqual(["porch"]);
  });

  it("defaults to the floor with the most rooms", () => {
    expect(layout.defaultFloorId).toBe("gr");
  });

  it("drops degenerate shapes", () => {
    const l = buildHouseLayout({
      rooms,
      floors,
      shapes: [
        { id: "a", floorId: "gr", roomId: "k", points: rect(0, 0, 3, 3) },
        {
          id: "b",
          floorId: "gr",
          roomId: "l",
          points: [
            { x: 0, y: 0 },
            { x: 24, y: 0 },
            { x: 48, y: 0 },
          ],
        },
      ],
    });
    expect(l.floors[0].rooms.map((r) => r.roomId)).toEqual(["k"]);
  });
});
