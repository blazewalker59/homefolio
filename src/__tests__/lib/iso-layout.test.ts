import { describe, expect, it, test } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { createVitestPropTest, propTest } from "@anomaly/tear/pbt/vitest";
import type {
  LayoutFloorInput,
  LayoutRoomInput,
  LayoutShapeInput,
} from "@/lib/iso/layout";
import type { Pt } from "@/lib/iso/geometry";
import {
  BLUEPRINT_GRID,
  OUTDOOR_CATEGORIES,
  buildHouseLayout,
  floorOfRoom,
  packRooms,
  planAutoArrange,
  roomSize,
} from "@/lib/iso/layout";
import { bbox, polygonArea, signedArea } from "@/lib/iso/geometry";

const G = BLUEPRINT_GRID;

const room = (id: string, category: string, name = id): LayoutRoomInput => ({
  id,
  name,
  category,
});

const rect = (x: number, y: number, w: number, h: number) => [
  { x: x * G, y: y * G },
  { x: (x + w) * G, y: y * G },
  { x: (x + w) * G, y: (y + h) * G },
  { x: x * G, y: (y + h) * G },
];

type Box = { minX: number; minY: number; maxX: number; maxY: number };

/** Interiors intersect (shared edges are fine). */
function boxesOverlap(a: Box, b: Box) {
  return (
    a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY
  );
}

const cellBox = (c: { x: number; y: number; w: number; d: number }): Box => ({
  minX: c.x,
  minY: c.y,
  maxX: c.x + c.w,
  maxY: c.y + c.d,
});

/** Every pair of boxes, as a list of overlapping pairs (empty = none). */
function overlappingPairs(boxes: Array<{ id: string | null; box: Box }>) {
  const out: Array<string> = [];
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (boxesOverlap(boxes[i].box, boxes[j].box))
        out.push(`${boxes[i].id}/${boxes[j].id}`);
  return out;
}

// Small worlds: a handful of categories (including an unknown one and the
// three that pick a floor), short names that collide, up to 10 rooms.
const CATEGORIES = [
  "living_room",
  "kitchen",
  "bedroom",
  "bathroom",
  "closet",
  "garage",
  "hallway",
  "basement",
  "attic",
  "porch",
  "patio",
  "made_up",
] as const;

const roomsGen = gen
  .array(
    gen.record({
      category: gen.constantFrom(...CATEGORIES),
      name: gen.constantFrom("A", "B", "C"),
      sortOrder: gen.int({ min: 0, max: 2 }),
    }),
    { maxLength: 10 },
  )
  .map((rs) => rs.map((r, i): LayoutRoomInput => ({ id: `r${i}`, ...r })));

const indoorOnly = (rooms: Array<LayoutRoomInput>) =>
  rooms.filter((r) => !OUTDOOR_CATEGORIES.has(r.category));

describe("packRooms", () => {
  propTest(
    "packs every room once into a gap-free rectangle with no overlaps",
    property(roomsGen, (rooms, cx) => {
      cx.collect(rooms.length === 0 ? "no rooms" : `${rooms.length} rooms`);
      const cells = packRooms(rooms);
      expect(cells.map((c) => c.room.id).sort(), "every room once").toEqual(
        rooms.map((r) => r.id).sort(),
      );
      expect(
        overlappingPairs(
          cells.map((c) => ({ id: c.room.id, box: cellBox(c) })),
        ),
        "no overlaps",
      ).toEqual([]);
      for (const c of cells) {
        const [w, d] = roomSize(c.room.category);
        expect(
          { id: c.room.id, fits: c.w >= w && c.d >= d },
          "never smaller than its category",
        ).toEqual({ id: c.room.id, fits: true });
      }
      if (cells.length === 0) return;
      const b = bbox(cells.flatMap((c) => [cellBox(c)].flatMap(corners)));
      expect({ minX: b.minX, minY: b.minY }, "origin").toEqual({
        minX: 0,
        minY: 0,
      });
      expect(
        cells.reduce((s, c) => s + c.w * c.d, 0),
        "gap-free: cell area fills the footprint",
      ).toBe(b.w * b.h);
    }),
  );

  propTest(
    "is independent of input order",
    property(
      roomsGen,
      gen.array(gen.int({ min: 0, max: 100 }), {
        minLength: 10,
        maxLength: 10,
      }),
      (rooms, keys, cx) => {
        cx.collect(rooms.length < 2 ? "trivial" : "reordered");
        const shuffled = rooms
          .map((r, i) => ({ r, k: keys[i] }))
          .sort((a, b) => a.k - b.k)
          .map(({ r }) => r);
        expect(packRooms(shuffled), "same packing").toEqual(packRooms(rooms));
      },
    ),
  );

  it("puts living spaces first and the garage last", () => {
    const cells = packRooms([
      room("g", "garage"),
      room("b", "bedroom"),
      room("l", "living_room"),
    ]);
    expect(cells[0].room.id).toBe("l");
    expect(cells[cells.length - 1].room.id).toBe("g");
  });

  it("stays roughly square for a home with many rooms", () => {
    const rooms = Array.from({ length: 60 }, (_, i) =>
      room(
        `r${i}`,
        ["bedroom", "bathroom", "closet", "office", "kitchen"][i % 5],
      ),
    );
    const b = bbox(packRooms(rooms).flatMap((c) => corners(cellBox(c))));
    expect(b.w / b.h).toBeLessThan(4);
    expect(b.h / b.w).toBeLessThan(4);
  });
});

function corners(b: Box): Array<Pt> {
  return [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.maxY },
  ];
}

describe("buildHouseLayout: automatic (nothing placed yet)", () => {
  propTest(
    "auto-layout places every indoor room once, never overlapping, outdoor rooms in the yard",
    property(roomsGen, (rooms, cx) => {
      const layout = buildHouseLayout({ rooms, floors: [], shapes: [] });
      cx.collect(`${layout.source}, ${layout.floors.length} floor(s)`);
      const placed = layout.floors.flatMap((f) => f.rooms.map((r) => r.roomId));
      expect([...placed].sort(), "every indoor room placed once").toEqual(
        indoorOnly(rooms)
          .map((r) => r.id)
          .sort(),
      );
      expect(
        layout.yard.map((r) => r.id).sort(),
        "outdoor rooms in the yard",
      ).toEqual(
        rooms
          .filter((r) => OUTDOOR_CATEGORIES.has(r.category))
          .map((r) => r.id)
          .sort(),
      );
      expect(layout.unplaced, "nothing unplaced").toEqual([]);
      for (const f of layout.floors) {
        expect(
          overlappingPairs(
            f.rooms.map((r) => ({ id: r.roomId, box: bbox(r.polygon) })),
          ),
          `no overlaps on ${f.name}`,
        ).toEqual([]);
        for (const r of f.rooms)
          expect(
            { id: r.roomId, clockwise: signedArea(r.polygon) > 0 },
            "polygons wound clockwise",
          ).toEqual({ id: r.roomId, clockwise: true });
      }
      expect(layout.source, "source").toBe(placed.length ? "auto" : "empty");
      if (layout.floors.length)
        expect(
          layout.floors.some((f) => f.id === layout.defaultFloorId),
          "default floor exists",
        ).toBe(true);
      else expect(layout.defaultFloorId, "no default floor").toBeNull();
    }),
  );

  it("ignores Blueprint floors that have no linked shapes", () => {
    const layout = buildHouseLayout({
      rooms: [room("k", "kitchen")],
      floors: [{ id: "f1", name: "Ground", sortOrder: 0 }],
      shapes: [
        {
          id: "s1",
          floorId: "f1",
          roomId: null,
          points: rect(0, 0, 1, 1),
          label: "Shed",
        },
      ],
    });
    expect(layout.source).toBe("auto");
    expect(floorOfRoom(layout, "k")).toBe("auto-main");
  });
});

/**
 * Perform a plan the way `autoArrangeRoomsFn` does, against an in-memory
 * Blueprint: missing floors are created with the next sort order (createFloor
 * appends), and each planned shape is inserted and linked to its room.
 */
function applyPlan(
  floors: Array<LayoutFloorInput>,
  shapes: Array<LayoutShapeInput>,
  plan: ReturnType<typeof planAutoArrange>,
) {
  const outFloors = [...floors];
  const outShapes = [...shapes];
  for (const p of plan) {
    let floorId = p.floorId;
    if (!floorId) {
      floorId = `new-${outFloors.length}`;
      const nextOrder = Math.max(-1, ...outFloors.map((f) => f.sortOrder)) + 1;
      outFloors.push({ id: floorId, name: p.name, sortOrder: nextOrder });
    }
    for (const s of p.shapes)
      outShapes.push({
        id: `new-shape-${outShapes.length}`,
        floorId,
        roomId: s.roomId,
        points: s.points,
      });
  }
  return { floors: outFloors, shapes: outShapes };
}

describe("auto-arrange (planAutoArrange)", () => {
  // Floors the user may already have made in the Blueprint (with nothing
  // linked yet), in any order; names collide with the auto floors' names.
  const existingFloorsGen = gen
    .uniqueArray(
      gen.constantFrom("Main floor", "main FLOOR", "Basement", "Attic", "Loft"),
      { maxLength: 3, by: (n) => n.toLowerCase() },
    )
    .map((names) =>
      names.map((name, i): LayoutFloorInput => ({
        id: `f${i}`,
        name,
        sortOrder: i,
      })),
    );

  propTest(
    "placement round-trips: saving the auto layout as Blueprint shapes renders the same rooms in the same place",
    property(roomsGen, existingFloorsGen, (rooms, floors, cx) => {
      const before = buildHouseLayout({ rooms, floors, shapes: [] });
      cx.collect(
        `${before.floors.length} auto floor(s), ${floors.length} existing`,
      );
      const saved = applyPlan(
        floors,
        [],
        planAutoArrange({ rooms, floors, shapes: [] }),
      );
      const after = buildHouseLayout({ rooms, ...saved });
      // Floor ORDER is checked by the known-bug property below (#45).
      const view = (l: typeof before) =>
        l.floors
          .map((f) => ({
            name: f.name.toLowerCase(),
            rooms: f.rooms
              .map((r) => ({ roomId: r.roomId, polygon: r.polygon }))
              .sort((a, b) => String(a.roomId).localeCompare(String(b.roomId))),
          }))
          .sort((a, b) => a.name.localeCompare(b.name));
      expect(view(after), "same floors, rooms and polygons").toEqual(
        view(before),
      );
      expect(after.unplaced, "nothing left unplaced").toEqual([]);
      expect(after.yard, "same yard").toEqual(before.yard);
      if (before.floors.length)
        expect(after.source, "now from the Blueprint").toBe("blueprint");
      expect(
        planAutoArrange({ rooms, ...saved }),
        "arranging again creates nothing",
      ).toEqual([]);
    }),
  );

  // KNOWN BUG #45: auto-arrange appends new floors after the reused ones, so
  // a new Basement can land above an existing "Main floor". This passes while
  // the property fails; when #45 is fixed it turns red: make it a propTest.
  createVitestPropTest(test.fails)(
    "auto-arrange keeps the auto floors' bottom-up order (KNOWN BUG #45)",
    { failureDir: "none" },
    property(roomsGen, existingFloorsGen, (rooms, floors) => {
      const before = buildHouseLayout({ rooms, floors, shapes: [] });
      const saved = applyPlan(
        floors,
        [],
        planAutoArrange({ rooms, floors, shapes: [] }),
      );
      const after = buildHouseLayout({ rooms, ...saved });
      const names = (l: typeof before) =>
        l.floors.map((f) => f.name.toLowerCase());
      expect(names(after), "floor order").toEqual(names(before));
    }).example([
      [
        { id: "r0", category: "living_room", name: "A", sortOrder: 0 },
        { id: "r1", category: "basement", name: "A", sortOrder: 0 },
      ],
      [{ id: "f0", name: "Main floor", sortOrder: 0 }],
    ]),
  );

  propTest(
    "arranging unplaced rooms never overlaps what is already drawn",
    property(
      roomsGen,
      gen.array(
        gen.record({
          x: gen.int({ min: -3, max: 8 }),
          y: gen.int({ min: -3, max: 8 }),
          w: gen.int({ min: 1, max: 6 }),
          h: gen.int({ min: 1, max: 6 }),
          // Off-grid nudge, in world units: drawn shapes need not snap.
          nudge: gen.int({ min: 0, max: G - 1 }),
        }),
        { minLength: 1, maxLength: 4 },
      ),
      (rooms, drawn, cx) => {
        const floors = [{ id: "f1", name: "Ground", sortOrder: 0 }];
        // The first drawn shape is linked (so the Blueprint is the source of
        // truth); the rest are unlinked outlines.
        const shapes: Array<LayoutShapeInput> = drawn.map((d, i) => ({
          id: `s${i}`,
          floorId: "f1",
          roomId: i === 0 ? "placed" : null,
          points: rect(d.x, d.y, d.w, d.h).map((p) => ({
            x: p.x + d.nudge,
            y: p.y + d.nudge,
          })),
        }));
        const all = [room("placed", "kitchen"), ...rooms];
        const plan = planAutoArrange({ rooms: all, floors, shapes });
        const fresh = plan.flatMap((p) => p.shapes);
        cx.collect(fresh.length ? "arranged rooms" : "nothing to arrange");
        expect(
          plan.map((p) => p.floorId),
          "uses the existing floor",
        ).toEqual(fresh.length ? ["f1"] : []);
        expect(
          fresh.map((s) => s.roomId).sort(),
          "every unplaced indoor room once",
        ).toEqual(
          indoorOnly(rooms)
            .map((r) => r.id)
            .sort(),
        );
        expect(
          overlappingPairs([
            ...shapes.map((s) => ({ id: s.id, box: bbox(s.points) })),
            ...fresh.map((s) => ({ id: s.roomId, box: bbox(s.points) })),
          ]).filter((pair) => !/^s\d+\/s\d+$/.test(pair)),
          "no new shape overlaps any shape",
        ).toEqual([]);
      },
    ),
  );

  it("refuses a floor that is not in the home", () => {
    expect(() =>
      planAutoArrange(
        {
          rooms: [room("k", "kitchen"), room("b", "bedroom")],
          floors: [{ id: "f1", name: "Ground", sortOrder: 0 }],
          shapes: [
            { id: "s1", floorId: "f1", roomId: "k", points: rect(0, 0, 2, 2) },
          ],
        },
        "elsewhere",
      ),
    ).toThrow("Floor not found");
  });
});

describe("buildHouseLayout: from the Blueprint", () => {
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
    const b = bbox(
      layout.floors.flatMap((f) => f.rooms.flatMap((r) => r.polygon)),
    );
    expect([b.minX, b.minY]).toEqual([0, 0]);
    expect(layout.defaultFloorId).toBe("gr");
  });

  it("keeps L-shaped rooms as clockwise polygons and labels unlinked shapes", () => {
    const bed = layout.floors[1].rooms.find((r) => r.roomId === "bed")!;
    expect(bed.polygon).toHaveLength(6);
    expect(signedArea(bed.polygon)).toBeGreaterThan(0);
    expect(polygonArea(bed.polygon)).toBe(6 * 2 + 2 * 4);
    const nook = layout.floors[1].rooms.find((r) => r.shapeId === "s4")!;
    expect([nook.roomId, nook.name]).toEqual([null, "Closet nook"]);
  });

  it("lists rooms without a shape as unplaced, outdoor ones in the yard", () => {
    expect(layout.unplaced.map((r) => r.id)).toEqual(["cellar"]); // its shape is on a foreign floor
    expect(layout.yard.map((r) => r.id)).toEqual(["porch"]);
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
