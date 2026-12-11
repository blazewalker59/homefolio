/**
 * Builds the cutaway as a flat, depth-sorted list of 2D shapes (pure).
 *
 * The React component just maps this to SVG, which keeps the geometry
 * testable without a DOM. Drawing order per floor:
 *   1. slab edges, 2. floor tops, 3. walls / lips / props sorted back-to-front.
 * Walls are split into unit segments so a simple x+y painter's sort works for
 * any grid-aligned or polygonal room.
 */

import {
  isBackEdge,
  labelPoint,
  pointInPolygon,
  polygonEdges,
  project,
  splitSegment,
} from "./geometry";
import { CAP, GLASS, INK, SLAB, shade, swatchFor, tintFor } from "./palette";
import { placeProps } from "./props";
import type { PlacedProp, PropInput } from "./props";
import type { Edge, Pt } from "./geometry";
import type { LayoutFloor } from "./layout";

export const UNIT = 40; // viewBox units per grid cell
export const WALL_H = 2.6;
export const LOW_H = 0.9;
export const LIP_H = 0.32;
const CAP_T = 0.18;
const SLAB_T = 0.45;

export interface Part {
  type: "poly" | "line";
  pts: Array<Pt>;
  fill?: string;
  stroke?: string;
  sw?: number;
  opacity?: number;
}

export interface Drawable {
  key: number;
  floorId: string;
  roomId: string | null;
  parts: Array<Part>;
}

export interface SceneRoom {
  roomId: string | null;
  floorId: string;
  name: string;
  category: string;
  /** Projected floor polygon (for hit-testing and highlight). */
  hit: Array<Pt>;
  /** Projected label anchor. */
  anchor: Pt;
  props: Array<PlacedProp>;
  /** Projected anchor above each prop (for name tags). */
  propAnchors: Array<{ id: string; name: string; pt: Pt }>;
  hidden: number;
}

export interface SceneFloorLabel {
  floorId: string;
  name: string;
  anchor: Pt;
}

export interface Scene {
  drawables: Array<Drawable>;
  rooms: Array<SceneRoom>;
  floorLabels: Array<SceneFloorLabel>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface SceneOptions {
  itemsByRoom?: Map<string, Array<PropInput>>;
  showProps?: boolean;
  /** Treat every edge as exterior (single-room view). */
  isolated?: boolean;
  maxPropsPerRoom?: number;
  /** Height of room labels above the floor (lower when floors are stacked). */
  labelHeight?: number;
}

type P3 = { x: number; y: number; z: number };

function scr(p: P3): Pt {
  const q = project(p);
  return { x: q.x * UNIT, y: q.y * UNIT };
}

const stroke = { stroke: INK, sw: 1.1 };

function quad(a: Pt, b: Pt, z0: number, z1: number): Array<Pt> {
  return [
    scr({ ...a, z: z0 }),
    scr({ ...b, z: z0 }),
    scr({ ...b, z: z1 }),
    scr({ ...a, z: z1 }),
  ];
}

/** Axis-aligned box: visible faces are top, +y face and +x face. */
export function boxParts(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  color: string,
): Array<Part> {
  const top = [
    scr({ x, y, z: z + h }),
    scr({ x: x + w, y, z: z + h }),
    scr({ x: x + w, y: y + d, z: z + h }),
    scr({ x, y: y + d, z: z + h }),
  ];
  return [
    {
      type: "poly",
      pts: quad({ x, y: y + d }, { x: x + w, y: y + d }, z, z + h),
      fill: color,
      ...stroke,
    },
    {
      type: "poly",
      pts: quad({ x: x + w, y }, { x: x + w, y: y + d }, z, z + h),
      fill: shade(color, -0.2),
      ...stroke,
    },
    { type: "poly", pts: top, fill: shade(color, 0.25), ...stroke },
  ];
}

const PROP_COLOR: Record<string, string> = {
  appliance: "#F3F0EA",
  fridge: "#E4ECEF",
  washer: "#F3F0EA",
  tank: "#D7DDE1",
  sofa: "#4F7AA8",
  bed: "#A6774F",
  table: "#B47E52",
  desk: "#8A6A4F",
  chair: "#C8955F",
  shelf: "#8A5D3B",
  tub: "#FFFFFF",
  toilet: "#FFFFFF",
  sink: "#FFFFFF",
  car: "#E0603A",
  lamp: "#F3C969",
  crate: "#C8955F",
};

function floorPropParts(
  p: Extract<PlacedProp, { wall: false }>,
  z: number,
): Array<Part> {
  const { x, y, w, d, h } = p;
  const c = PROP_COLOR[p.kind] ?? "#C8955F";
  const alongY = w >= d; // long side runs along x → back rest at y
  switch (p.kind) {
    case "sofa": {
      const parts = boxParts(x, y, z, w, d, h * 0.5, c);
      if (alongY) {
        parts.push(...boxParts(x, y, z, w, 0.35, h, shade(c, -0.08)));
        parts.push(...boxParts(x, y, z, 0.3, d, h * 0.72, c));
        parts.push(...boxParts(x + w - 0.3, y, z, 0.3, d, h * 0.72, c));
      } else {
        parts.push(...boxParts(x, y, z, 0.35, d, h, shade(c, -0.08)));
        parts.push(...boxParts(x, y, z, w, 0.3, h * 0.72, c));
        parts.push(...boxParts(x, y + d - 0.3, z, w, 0.3, h * 0.72, c));
      }
      return parts;
    }
    case "bed": {
      const parts = boxParts(x, y, z, w, d, h * 0.6, c);
      if (w <= d) {
        parts.push(
          ...boxParts(
            x + 0.05,
            y + 0.6,
            z + h * 0.6,
            w - 0.1,
            d - 0.65,
            0.25,
            "#E0603A",
          ),
        );
        parts.push(
          ...boxParts(
            x + 0.2,
            y + 0.1,
            z + h * 0.6,
            w - 0.4,
            0.45,
            0.22,
            "#FFFFFF",
          ),
        );
        parts.push(...boxParts(x, y - 0.05, z, w, 0.15, h * 1.6, "#8A5D3B"));
      } else {
        parts.push(
          ...boxParts(
            x + 0.6,
            y + 0.05,
            z + h * 0.6,
            w - 0.65,
            d - 0.1,
            0.25,
            "#E0603A",
          ),
        );
        parts.push(
          ...boxParts(
            x + 0.1,
            y + 0.2,
            z + h * 0.6,
            0.45,
            d - 0.4,
            0.22,
            "#FFFFFF",
          ),
        );
        parts.push(...boxParts(x - 0.05, y, z, 0.15, d, h * 1.6, "#8A5D3B"));
      }
      return parts;
    }
    case "table":
    case "desk": {
      const leg = shade(c, -0.25);
      return [
        ...boxParts(x + 0.1, y + 0.1, z, 0.12, 0.12, h, leg),
        ...boxParts(x + w - 0.22, y + 0.1, z, 0.12, 0.12, h, leg),
        ...boxParts(x + 0.1, y + d - 0.22, z, 0.12, 0.12, h, leg),
        ...boxParts(x + w - 0.22, y + d - 0.22, z, 0.12, 0.12, h, leg),
        ...boxParts(x, y, z + h - 0.12, w, d, 0.12, c),
      ];
    }
    case "chair":
      return [
        ...boxParts(x, y, z, w, d, h * 0.55, c),
        ...boxParts(x, y, z, w, 0.15, h, shade(c, -0.1)),
      ];
    case "tub":
      return [
        ...boxParts(x, y, z, w, d, h, c),
        {
          type: "poly",
          pts: [
            scr({ x: x + 0.15, y: y + 0.15, z: z + h }),
            scr({ x: x + w - 0.15, y: y + 0.15, z: z + h }),
            scr({ x: x + w - 0.15, y: y + d - 0.15, z: z + h }),
            scr({ x: x + 0.15, y: y + d - 0.15, z: z + h }),
          ],
          fill: "#9FD6EA",
          ...stroke,
        },
      ];
    case "car":
      return [
        ...boxParts(x, y, z + 0.2, w, d, h * 0.5, c),
        ...boxParts(
          x + 0.25,
          y + d * 0.28,
          z + 0.2 + h * 0.5,
          w - 0.5,
          d * 0.45,
          h * 0.4,
          "#9ED0E6",
        ),
      ];
    case "lamp":
      return [
        ...boxParts(
          x + w / 2 - 0.05,
          y + d / 2 - 0.05,
          z,
          0.1,
          0.1,
          h * 0.75,
          INK,
        ),
        ...boxParts(x, y, z + h * 0.7, w, d, h * 0.3, c),
      ];
    case "tank":
      return [
        ...boxParts(x, y, z, w, d, h, c),
        ...boxParts(x + 0.3, y + 0.3, z + h, 0.4, 0.4, 0.25, "#9AA3AB"),
      ];
    case "sink":
      return [
        ...boxParts(x, y, z, w, d, h - 0.1, "#7C9A86"),
        ...boxParts(x - 0.05, y - 0.05, z + h - 0.1, w + 0.1, d + 0.1, 0.1, c),
      ];
    default: {
      const parts = boxParts(x, y, z, w, d, h, c);
      if (
        p.kind === "appliance" ||
        p.kind === "washer" ||
        p.kind === "fridge"
      ) {
        parts.push({
          type: "line",
          pts: [
            scr({ x: x + 0.12, y: y + d, z: z + h - 0.22 }),
            scr({ x: x + w - 0.12, y: y + d, z: z + h - 0.22 }),
          ],
          stroke: INK,
          sw: 1,
        });
      }
      if (p.kind === "crate") {
        parts.push({
          type: "line",
          pts: [scr({ x, y: y + d, z }), scr({ x: x + w, y: y + d, z: z + h })],
          stroke: shade(c, -0.35),
          sw: 1,
        });
      }
      return parts;
    }
  }
}

function wallPropParts(
  p: Extract<PlacedProp, { wall: true }>,
  z: number,
): Array<Part> {
  const off = 0.03;
  const a = { x: p.a.x + p.n.x * off, y: p.a.y + p.n.y * off };
  const b = { x: p.b.x + p.n.x * off, y: p.b.y + p.n.y * off };
  const pts = quad(a, b, z + p.z0, z + p.z1);
  switch (p.kind) {
    case "paint":
      return [{ type: "poly", pts, fill: swatchFor(p.name), ...stroke }];
    case "window": {
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      return [
        { type: "poly", pts, fill: GLASS, ...stroke },
        {
          type: "line",
          pts: [scr({ ...m, z: z + p.z0 }), scr({ ...m, z: z + p.z1 })],
          stroke: INK,
          sw: 1,
        },
      ];
    }
    case "tv":
      return [{ type: "poly", pts, fill: "#2F3640", ...stroke }];
    case "panel":
      return [{ type: "poly", pts, fill: "#9AA3AB", ...stroke }];
    case "vent":
      return [{ type: "poly", pts, fill: "#C9CED3", ...stroke }];
    default:
      return [{ type: "poly", pts, fill: "#FFFFFF", ...stroke }];
  }
}

function isInteriorEdge(e: Edge, self: Array<Pt>, others: Array<Array<Pt>>) {
  const m = {
    x: (e.a.x + e.b.x) / 2 + e.n.x * 0.3,
    y: (e.a.y + e.b.y) / 2 + e.n.y * 0.3,
  };
  return others.some((o) => o !== self && pointInPolygon(m, o));
}

function wallTone(tint: string, e: Edge) {
  // We look at the inside face of back walls: -y facing walls read lighter.
  return Math.abs(e.n.y) >= Math.abs(e.n.x)
    ? shade(tint, 0.62)
    : shade(tint, 0.4);
}

export function buildScene(
  floors: Array<{ floor: LayoutFloor; z: number }>,
  opts: SceneOptions = {},
): Scene {
  const drawables: Array<Drawable> = [];
  const rooms: Array<SceneRoom> = [];
  const floorLabels: Array<SceneFloorLabel> = [];

  for (const { floor, z } of floors) {
    const polys = floor.rooms.map((r) => r.polygon);
    const flat: Array<Drawable> = [];
    const sorted: Array<Drawable> = [];

    for (const room of floor.rooms) {
      const tint = tintFor(room.category);
      const edges = polygonEdges(room.polygon);
      const interior = (e: Edge) =>
        !opts.isolated && isInteriorEdge(e, room.polygon, polys);
      const base = { floorId: floor.id, roomId: room.roomId };

      // 1. slab edges (front, exterior)
      for (const e of edges) {
        if (isBackEdge(e) || interior(e)) continue;
        const tone =
          Math.abs(e.n.y) >= Math.abs(e.n.x)
            ? shade(SLAB, 0.15)
            : shade(SLAB, -0.15);
        flat.push({
          ...base,
          key: -1,
          parts: [
            {
              type: "poly",
              pts: quad(e.a, e.b, z - SLAB_T, z),
              fill: tone,
              ...stroke,
            },
          ],
        });
      }
      // 2. floor top (+ planks for rectangles)
      const top: Array<Part> = [
        {
          type: "poly",
          pts: room.polygon.map((p) => scr({ ...p, z })),
          fill: shade(tint, 0.45),
          stroke: INK,
          sw: 1.2,
        },
      ];
      const xs = room.polygon.map((p) => p.x);
      const ys = room.polygon.map((p) => p.y);
      if (
        room.polygon.length === 4 &&
        new Set(xs).size === 2 &&
        new Set(ys).size === 2
      ) {
        const minX = Math.min(...xs),
          maxX = Math.max(...xs),
          minY = Math.min(...ys),
          maxY = Math.max(...ys);
        for (let k = Math.ceil(minX + 0.01); k < maxX; k++) {
          top.push({
            type: "line",
            pts: [scr({ x: k, y: minY, z }), scr({ x: k, y: maxY, z })],
            stroke: shade(tint, 0.2),
            sw: 1,
          });
        }
      }
      flat.push({ ...base, key: 0, parts: top });

      // 3. walls (inside faces of back edges) and lips (outside of front edges)
      for (const e of edges) {
        const back = isBackEdge(e);
        const inner = interior(e);
        if (!back && inner) continue; // the neighbour's back wall draws it
        const h = back ? (inner ? LOW_H : WALL_H) : LIP_H;
        const face = back ? wallTone(tint, e) : shade(SLAB, 0.25);
        const segs = splitSegment(e.a, e.b, 1);
        segs.forEach(([a0, b0], si) => {
          // Lips sit on the outer face; back walls show their inner face.
          const o = { x: e.n.x * CAP_T, y: e.n.y * CAP_T };
          const a = back ? a0 : { x: a0.x + o.x, y: a0.y + o.y };
          const b = back ? b0 : { x: b0.x + o.x, y: b0.y + o.y };
          const capPts = [
            scr({ ...a0, z: z + h }),
            scr({ ...b0, z: z + h }),
            scr({ x: b0.x + o.x, y: b0.y + o.y, z: z + h }),
            scr({ x: a0.x + o.x, y: a0.y + o.y, z: z + h }),
          ];
          // Unit segments are drawn seamlessly: fill only, with the outline
          // traced along the wall's top/bottom and at its true ends.
          const parts: Array<Part> = [
            {
              type: "poly",
              pts: quad(a, b, z, z + h),
              fill: face,
              stroke: face,
              sw: 0.6,
            },
            {
              type: "line",
              pts: [scr({ ...a, z }), scr({ ...b, z })],
              ...stroke,
            },
            {
              type: "line",
              pts: [scr({ ...a, z: z + h }), scr({ ...b, z: z + h })],
              ...stroke,
            },
          ];
          if (si === 0)
            parts.push({
              type: "line",
              pts: [scr({ ...a, z }), scr({ ...a, z: z + h })],
              ...stroke,
            });
          if (si === segs.length - 1)
            parts.push({
              type: "line",
              pts: [scr({ ...b, z }), scr({ ...b, z: z + h })],
              ...stroke,
            });
          parts.push({
            type: "poly",
            pts: capPts,
            fill: CAP,
            stroke: CAP,
            sw: 1,
          });
          sorted.push({
            ...base,
            key: (a0.x + b0.x) / 2 + (a0.y + b0.y) / 2 + 0.5,
            parts,
          });
        });
        // A window on tall exterior walls.
        if (back && !inner && e.length >= 3) {
          const t = (e.length - 1.2) / 2;
          const ux = (e.b.x - e.a.x) / e.length,
            uy = (e.b.y - e.a.y) / e.length;
          const n = { x: -e.n.x * 0.03, y: -e.n.y * 0.03 };
          const wa = { x: e.a.x + ux * t + n.x, y: e.a.y + uy * t + n.y };
          const wb = {
            x: e.a.x + ux * (t + 1.2) + n.x,
            y: e.a.y + uy * (t + 1.2) + n.y,
          };
          const m = { x: (wa.x + wb.x) / 2, y: (wa.y + wb.y) / 2 };
          sorted.push({
            ...base,
            key: m.x + m.y + 0.505,
            parts: [
              {
                type: "poly",
                pts: quad(wa, wb, z + 1, z + 2),
                fill: GLASS,
                ...stroke,
              },
              {
                type: "line",
                pts: [scr({ ...m, z: z + 1 }), scr({ ...m, z: z + 2 })],
                stroke: INK,
                sw: 1,
              },
            ],
          });
        }
      }

      // 4. props
      const items = room.roomId
        ? (opts.itemsByRoom?.get(room.roomId) ?? [])
        : [];
      const placed =
        opts.showProps === false
          ? { props: [], hidden: items.length }
          : placeProps(room.polygon, items, { maxProps: opts.maxPropsPerRoom });
      for (const p of placed.props) {
        if (p.wall) {
          const m = { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 };
          sorted.push({
            ...base,
            key: m.x + m.y + 0.51,
            parts: wallPropParts(p, z),
          });
        } else {
          sorted.push({
            ...base,
            key: p.x + p.w / 2 + p.y + p.d / 2,
            parts: floorPropParts(p, z),
          });
        }
      }

      rooms.push({
        roomId: room.roomId,
        floorId: floor.id,
        name: room.name,
        category: room.category,
        hit: room.polygon.map((p) => scr({ ...p, z })),
        anchor: scr({
          ...labelPoint(room.polygon),
          z: z + (opts.labelHeight ?? WALL_H + 0.5),
        }),
        props: placed.props,
        propAnchors: placed.props.map((p) =>
          p.wall
            ? {
                id: p.id,
                name: p.name,
                pt: scr({
                  x: (p.a.x + p.b.x) / 2,
                  y: (p.a.y + p.b.y) / 2,
                  z: z + p.z1,
                }),
              }
            : {
                id: p.id,
                name: p.name,
                pt: scr({ x: p.x + p.w / 2, y: p.y + p.d / 2, z: z + p.h }),
              },
        ),
        hidden: placed.hidden,
      });
    }

    sorted.sort((a, b) => a.key - b.key);
    drawables.push(...flat, ...sorted);

    if (floor.rooms.length) {
      const all = floor.rooms.flatMap((r) => r.polygon);
      const minX = Math.min(...all.map((p) => p.x));
      const maxY = Math.max(...all.map((p) => p.y));
      floorLabels.push({
        floorId: floor.id,
        name: floor.name,
        anchor: scr({ x: minX, y: maxY, z }),
      });
    }
  }

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const d of drawables)
    for (const part of d.parts)
      for (const p of part.pts) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
  for (const r of rooms) {
    minY = Math.min(minY, r.anchor.y - 40);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1;
    maxY = 1;
  }
  return { drawables, rooms, floorLabels, bounds: { minX, minY, maxX, maxY } };
}

export function pointsAttr(pts: Array<Pt>): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}
