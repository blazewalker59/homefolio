import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { LayoutFloor } from "@/lib/iso/layout";
import {
  isBackEdge,
  labelPoint,
  normalizePolygon,
  pointInPolygon,
  polygonEdges,
  project,
  rectPolygon,
  signedArea,
  splitSegment,
} from "@/lib/iso/geometry";
import { placeProps, propKindFor } from "@/lib/iso/props";
import { LOW_H, UNIT, WALL_H, buildScene } from "@/lib/iso/scene";

const L = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 4 },
  { x: 6, y: 4 },
  { x: 6, y: 6 },
  { x: 0, y: 6 },
];

describe("iso geometry", () => {
  it("projects with x right-down and y left-down", () => {
    const o = project({ x: 0, y: 0, z: 0 });
    const x = project({ x: 1, y: 0, z: 0 });
    const y = project({ x: 0, y: 1, z: 0 });
    const z = project({ x: 0, y: 0, z: 1 });
    expect(x.x).toBeGreaterThan(o.x);
    expect(y.x).toBeLessThan(o.x);
    expect(x.y).toBeCloseTo(0.5);
    expect(z.y).toBe(-1);
  });

  // Rectangles and L-shapes, either winding, any start vertex, with junk
  // added: a repeated vertex, a collinear midpoint, a closing duplicate.
  const roomOutline = gen
    .record({
      x: gen.int({ min: -5, max: 5 }),
      y: gen.int({ min: -5, max: 5 }),
      w: gen.int({ min: 2, max: 6 }),
      h: gen.int({ min: 2, max: 6 }),
      notch: gen.bool(),
      a: gen.int({ min: 0, max: 9 }),
      b: gen.int({ min: 0, max: 9 }),
      reverse: gen.bool(),
      start: gen.int({ min: 0, max: 5 }),
      junk: gen.constantFrom("none", "repeat", "midpoint", "closed"),
    })
    .map((r) => {
      const { x, y, w, h } = r;
      const nx = x + 1 + (r.a % (w - 1));
      const ny = y + 1 + (r.b % (h - 1));
      const corners = r.notch
        ? [
            { x, y },
            { x: nx, y },
            { x: nx, y: ny },
            { x: x + w, y: ny },
            { x: x + w, y: y + h },
            { x, y: y + h },
          ]
        : rectPolygon(x, y, w, h);
      const area = r.notch ? w * h - (x + w - nx) * (ny - y) : w * h;
      let pts = r.reverse ? [...corners].reverse() : corners;
      const k = r.start % pts.length;
      pts = [...pts.slice(k), ...pts.slice(0, k)];
      if (r.junk === "repeat") pts = [pts[0], ...pts];
      if (r.junk === "closed") pts = [...pts, pts[0]];
      if (r.junk === "midpoint")
        pts = [
          pts[0],
          { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          ...pts.slice(1),
        ];
      return { pts, corners: corners.length, area, junk: r.junk };
    });

  propTest(
    "normalizePolygon keeps the outline: clockwise, true corners only, same area, translation-invariant",
    property(
      roomOutline,
      gen.int({ min: -20, max: 20 }),
      gen.int({ min: -20, max: 20 }),
      ({ pts, corners, area, junk }, dx, dy, cx) => {
        cx.collect(`${corners} corners, junk: ${junk}`);
        const n = normalizePolygon(pts);
        expect(n.length, "true corners only").toBe(corners);
        expect(signedArea(n), "clockwise, same area").toBe(area);
        const move = (ps: Array<{ x: number; y: number }>) =>
          ps.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        expect(normalizePolygon(move(pts)), "translation-invariant").toEqual(
          move(n),
        );
      },
    ),
  );

  it("classifies back edges (facing away from the viewer)", () => {
    const edges = polygonEdges(normalizePolygon(rectPolygon(0, 0, 2, 2)));
    expect(edges.filter(isBackEdge)).toHaveLength(2);
    for (const e of edges.filter(isBackEdge))
      expect(e.n.x + e.n.y).toBeLessThan(0);
  });

  it("splits long walls into unit pieces", () => {
    const parts = splitSegment({ x: 0, y: 0 }, { x: 3.5, y: 0 });
    expect(parts).toHaveLength(4);
    expect(parts[3][1]).toEqual({ x: 3.5, y: 0 });
  });

  it("finds a label point inside concave rooms", () => {
    const p = labelPoint(normalizePolygon(L));
    expect(pointInPolygon(p, L)).toBe(true);
  });
});

describe("props", () => {
  it("maps item names and templates to prop kinds", () => {
    expect(
      propKindFor({ id: "1", name: "Fridge", templateCategory: "appliance" }),
    ).toBe("fridge");
    expect(
      propKindFor({
        id: "1",
        name: "Desk chair",
        templateCategory: "furniture",
      }),
    ).toBe("chair");
    expect(
      propKindFor({ id: "1", name: "Kitchen sage", templateCategory: "paint" }),
    ).toBe("paint");
    expect(
      propKindFor({ id: "1", name: "Bay window", templateCategory: "window" }),
    ).toBe("window");
    expect(
      propKindFor({ id: "1", name: "Mystery", templateCategory: null }),
    ).toBe("crate");
  });

  it("places floor props inside the room without overlaps, wall props on back walls", () => {
    const poly = normalizePolygon(L);
    const items = [
      "Sofa",
      "Table",
      "Chair",
      "Lamp",
      "Paint swatch",
      "Window",
    ].map((name, i) => ({
      id: String(i),
      name,
      templateCategory: name === "Paint swatch" ? "paint" : null,
    }));
    const { props } = placeProps(poly, items, { maxProps: 20 });
    const floor = props.filter((p) => !p.wall);
    for (const p of floor) {
      if (p.wall) continue;
      for (const c of [
        { x: p.x + 0.01, y: p.y + 0.01 },
        { x: p.x + p.w - 0.01, y: p.y + p.d - 0.01 },
      ])
        expect(pointInPolygon(c, poly)).toBe(true);
    }
    for (let i = 0; i < floor.length; i++)
      for (let j = i + 1; j < floor.length; j++) {
        const a = floor[i],
          b = floor[j];
        if (a.wall || b.wall) continue;
        const hit =
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.d &&
          b.y < a.y + a.d;
        expect(hit).toBe(false);
      }
    expect(props.some((p) => p.wall && p.kind === "paint")).toBe(true);
  });

  it("counts items that don't fit as hidden", () => {
    const items = Array.from({ length: 30 }, (_, i) => ({
      id: String(i),
      name: `Sofa ${i}`,
    }));
    const { props, hidden } = placeProps(rectPolygon(0, 0, 3, 3), items);
    expect(props.length + hidden).toBe(30);
    expect(hidden).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    const items = [
      { id: "b", name: "Bed" },
      { id: "a", name: "Dresser" },
    ];
    expect(placeProps(rectPolygon(0, 0, 5, 5), items)).toEqual(
      placeProps(rectPolygon(0, 0, 5, 5), [...items].reverse()),
    );
  });
});

describe("buildScene", () => {
  const floor: LayoutFloor = {
    id: "f",
    name: "Ground",
    virtual: true,
    rooms: [
      {
        roomId: "a",
        shapeId: null,
        name: "A",
        category: "kitchen",
        polygon: rectPolygon(0, 0, 4, 4),
      },
      {
        roomId: "b",
        shapeId: null,
        name: "B",
        category: "bedroom",
        polygon: rectPolygon(4, 0, 4, 4),
      },
    ],
  };

  it("emits floors first, then depth-sorted walls and props", () => {
    const scene = buildScene([{ floor, z: 0 }]);
    const keys = scene.drawables.map((d) => d.key);
    const firstSorted = keys.findIndex((k) => k > 0);
    expect(keys.slice(0, firstSorted).every((k) => k <= 0)).toBe(true);
    const rest = keys.slice(firstSorted);
    expect([...rest].sort((a, b) => a - b)).toEqual(rest);
    expect(scene.rooms.map((r) => r.roomId)).toEqual(["a", "b"]);
  });

  it("cuts interior walls low and keeps exterior back walls full height", () => {
    const scene = buildScene([{ floor, z: 0 }]);
    const wallHeights = (roomId: string) =>
      scene.drawables
        .filter(
          (d) =>
            d.roomId === roomId &&
            d.key > 0 &&
            d.parts.length >= 3 &&
            d.parts[0].type === "poly",
        )
        .map((d) => {
          const ys = d.parts[0].pts.map((p) => p.y);
          return Math.round((Math.max(...ys) - Math.min(...ys)) * 100) / 100;
        });
    // Room B's left wall is shared with A (interior → low), its back wall is exterior (full).
    const hB = wallHeights("b");
    expect(hB.some((h) => h >= WALL_H * UNIT - 1)).toBe(true);
    expect(hB.some((h) => Math.abs(h - (LOW_H * UNIT + 0.5 * UNIT)) < 1)).toBe(
      true,
    );
  });

  it("stacks floors for the exploded view", () => {
    const scene = buildScene([
      { floor, z: 0 },
      { floor: { ...floor, id: "g", name: "Up" }, z: 7 },
    ]);
    expect(scene.floorLabels.map((f) => f.name)).toEqual(["Ground", "Up"]);
    const groundTop = scene.rooms.find((r) => r.floorId === "f")!.anchor.y;
    const upTop = scene.rooms.find((r) => r.floorId === "g")!.anchor.y;
    expect(upTop).toBeLessThan(groundTop);
  });
});
