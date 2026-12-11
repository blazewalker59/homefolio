/**
 * Items → little props in the cutaway (pure).
 *
 * Items carry no coordinates, so each one gets a "kind" from its name and
 * template, and is auto-placed along the room's back walls (wall-mounted kinds
 * like paint, windows and outlets go on the wall itself). Placement is
 * deterministic for a given set of items.
 */

import {
  bbox,
  isBackEdge,
  pointInPolygon,
  polygonArea,
  polygonEdges,
} from "./geometry";
import type { Edge, Pt } from "./geometry";

export type FloorPropKind =
  | "appliance"
  | "fridge"
  | "washer"
  | "tank"
  | "sofa"
  | "bed"
  | "table"
  | "desk"
  | "chair"
  | "shelf"
  | "tub"
  | "toilet"
  | "sink"
  | "car"
  | "lamp"
  | "crate";

export type WallPropKind =
  "paint" | "window" | "outlet" | "vent" | "panel" | "thermostat" | "tv";

export type PropKind = FloorPropKind | WallPropKind;

export interface PropInput {
  id: string;
  name: string;
  templateCategory?: string | null;
}

export interface FloorProp {
  id: string;
  name: string;
  kind: FloorPropKind;
  wall: false;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
}

export interface WallProp {
  id: string;
  name: string;
  kind: WallPropKind;
  wall: true;
  a: Pt;
  b: Pt;
  /** Inward unit normal of the wall (points into the room). */
  n: Pt;
  z0: number;
  z1: number;
}

export type PlacedProp = FloorProp | WallProp;

const KEYWORDS: Array<[RegExp, PropKind]> = [
  [/fridge|refrigerator|freezer/i, "fridge"],
  [/washer|dryer|washing/i, "washer"],
  [/water heater|furnace|boiler|tank|heat pump|condenser|sump/i, "tank"],
  [/dishwasher|oven|range|stove|microwave|cooktop|appliance/i, "appliance"],
  [/sofa|couch|sectional|loveseat/i, "sofa"],
  [/\bbed\b|crib|bunk/i, "bed"],
  [/chair|stool|\bbench\b/i, "chair"],
  [/desk|workbench/i, "desk"],
  [/table|island/i, "table"],
  [/shel|bookcase|dresser|cabinet|wardrobe|armoire/i, "shelf"],
  [/\btub\b|bathtub|shower/i, "tub"],
  [/toilet/i, "toilet"],
  [/sink|vanity|basin/i, "sink"],
  [/\bcar\b|truck|bike|motorcycle/i, "car"],
  [/lamp|light|pendant|chandelier|fixture/i, "lamp"],
  [/\btv\b|television|monitor/i, "tv"],
  [/thermostat|smoke|detector|alarm/i, "thermostat"],
  [/panel|breaker|fuse/i, "panel"],
  [/filter|vent|register|duct/i, "vent"],
  [/window|skylight/i, "window"],
  [/paint|wall color|wallpaper/i, "paint"],
  [/outlet|switch|gfci|socket/i, "outlet"],
];

const BY_TEMPLATE: Record<string, PropKind> = {
  paint: "paint",
  window: "window",
  outlet: "outlet",
  air_filter: "vent",
  furniture: "crate",
  appliance: "appliance",
};

export const WALL_KINDS = new Set<PropKind>([
  "paint",
  "window",
  "outlet",
  "vent",
  "panel",
  "thermostat",
  "tv",
]);

export function propKindFor(item: PropInput): PropKind {
  // Template wins for wall-ish templates (a "Kitchen paint" item is paint, not
  // an appliance), keywords win otherwise.
  const byTemplate = item.templateCategory
    ? BY_TEMPLATE[item.templateCategory]
    : undefined;
  if (byTemplate && WALL_KINDS.has(byTemplate)) return byTemplate;
  for (const [re, kind] of KEYWORDS) if (re.test(item.name)) return kind;
  return byTemplate ?? "crate";
}

/** Footprint w × d × h (grid cells) of floor props. */
export const FLOOR_SIZES: Record<FloorPropKind, [number, number, number]> = {
  appliance: [1, 1, 1.1],
  fridge: [1, 1, 2.1],
  washer: [1, 1, 1.1],
  tank: [1, 1, 1.8],
  sofa: [2.6, 1.1, 0.9],
  bed: [2.2, 2.6, 0.7],
  table: [2, 1.3, 0.8],
  desk: [1.8, 0.9, 1],
  chair: [0.7, 0.7, 0.9],
  shelf: [1.2, 0.5, 2],
  tub: [2.4, 1.1, 0.6],
  toilet: [0.6, 0.8, 0.8],
  sink: [1, 0.7, 0.9],
  car: [2.2, 4.4, 1.3],
  lamp: [0.5, 0.5, 1.5],
  crate: [0.8, 0.8, 0.7],
};

/** Width along the wall, bottom and top heights of wall props. */
export const WALL_SIZES: Record<WallPropKind, [number, number, number]> = {
  paint: [1.2, 0.7, 1.7],
  window: [1.4, 1, 2],
  outlet: [0.3, 0.3, 0.6],
  vent: [0.7, 0.2, 0.7],
  panel: [0.8, 0.8, 2],
  thermostat: [0.35, 1.4, 1.8],
  tv: [1.6, 1, 1.9],
};

const MARGIN = 0.2;

function rectFits(
  poly: Array<Pt>,
  r: { x: number; y: number; w: number; d: number },
  taken: Array<{ x: number; y: number; w: number; d: number }>,
) {
  const corners = [
    { x: r.x + 0.01, y: r.y + 0.01 },
    { x: r.x + r.w - 0.01, y: r.y + 0.01 },
    { x: r.x + r.w - 0.01, y: r.y + r.d - 0.01 },
    { x: r.x + 0.01, y: r.y + r.d - 0.01 },
    { x: r.x + r.w / 2, y: r.y + r.d / 2 },
  ];
  if (!corners.every((c) => pointInPolygon(c, poly))) return false;
  return !taken.some(
    (t) =>
      r.x < t.x + t.w + MARGIN &&
      t.x < r.x + r.w + MARGIN &&
      r.y < t.y + t.d + MARGIN &&
      t.y < r.y + r.d + MARGIN,
  );
}

function candidateSpots(poly: Array<Pt>, w: number, d: number) {
  const spots: Array<{ x: number; y: number; w: number; d: number }> = [];
  const back = polygonEdges(poly).filter(isBackEdge);
  // Along back walls first (furniture hugs walls), then a coarse interior grid.
  for (const e of back) {
    if (Math.abs(e.n.y) > 0.99) {
      const y = Math.min(e.a.y, e.b.y) + MARGIN;
      const x0 = Math.min(e.a.x, e.b.x);
      for (
        let x = x0 + MARGIN;
        x + w <= x0 + e.length - MARGIN + 1e-9;
        x += 0.5
      )
        spots.push({ x, y, w, d });
    } else if (Math.abs(e.n.x) > 0.99) {
      const x = Math.min(e.a.x, e.b.x) + MARGIN;
      const y0 = Math.min(e.a.y, e.b.y);
      // Rotate long footprints to run along the wall.
      const [rw, rd] = w > d ? [d, w] : [w, d];
      for (
        let y = y0 + MARGIN;
        y + rd <= y0 + e.length - MARGIN + 1e-9;
        y += 0.5
      )
        spots.push({ x, y, w: rw, d: rd });
    }
  }
  const b = bbox(poly);
  for (let y = b.minY + 1; y + d <= b.maxY; y += 0.5)
    for (let x = b.minX + 1; x + w <= b.maxX; x += 0.5)
      spots.push({ x, y, w, d });
  return spots;
}

/**
 * Place a room's items. Returns the placed props plus how many items didn't
 * fit (the UI shows "+N").
 */
export function placeProps(
  polygon: Array<Pt>,
  items: Array<PropInput>,
  opts: { maxProps?: number } = {},
): { props: Array<PlacedProp>; hidden: number } {
  const area = polygonArea(polygon);
  const max = opts.maxProps ?? Math.max(2, Math.floor(area / 2.5));
  const sorted = [...items].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  const props: Array<PlacedProp> = [];
  const taken: Array<{ x: number; y: number; w: number; d: number }> = [];
  const back = polygonEdges(polygon)
    .filter(isBackEdge)
    .sort((a, b) => b.length - a.length);
  const wallCursor = new Map<Edge, number>(back.map((e) => [e, 0.3]));
  let hidden = 0;

  for (const item of sorted) {
    if (props.length >= max) {
      hidden++;
      continue;
    }
    const kind = propKindFor(item);
    if (WALL_KINDS.has(kind)) {
      const [w, z0, z1] = WALL_SIZES[kind as WallPropKind];
      const edge = back.find(
        (e) => (wallCursor.get(e) ?? 0) + w <= e.length - 0.3,
      );
      if (!edge) {
        hidden++;
        continue;
      }
      const t0 = wallCursor.get(edge) ?? 0;
      wallCursor.set(edge, t0 + w + 0.35);
      const ux = (edge.b.x - edge.a.x) / edge.length;
      const uy = (edge.b.y - edge.a.y) / edge.length;
      props.push({
        id: item.id,
        name: item.name,
        kind: kind as WallPropKind,
        wall: true,
        a: { x: edge.a.x + ux * t0, y: edge.a.y + uy * t0 },
        b: { x: edge.a.x + ux * (t0 + w), y: edge.a.y + uy * (t0 + w) },
        n: { x: -edge.n.x, y: -edge.n.y },
        z0,
        z1,
      });
      continue;
    }
    const fk = kind as FloorPropKind;
    let placed = false;
    for (const scale of [1, 0.7]) {
      const [w0, d0, h] = FLOOR_SIZES[fk];
      const spot = candidateSpots(polygon, w0 * scale, d0 * scale).find((s) =>
        rectFits(polygon, s, taken),
      );
      if (spot) {
        taken.push(spot);
        props.push({
          id: item.id,
          name: item.name,
          kind: fk,
          wall: false,
          ...spot,
          h: h * scale,
        });
        placed = true;
        break;
      }
    }
    if (!placed) hidden++;
  }
  return { props, hidden };
}
