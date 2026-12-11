/**
 * Isometric geometry helpers (pure, no DOM).
 *
 * World space is the Blueprint grid: x to the right, y "down" the plan, z up.
 * The viewer looks from +x,+y,+z, so faces pointing towards -x or -y are the
 * far ("back") side of a room and faces towards +x/+y are the near side.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Pt3 extends Pt {
  z: number;
}

export const COS30 = Math.cos(Math.PI / 6);

/** Project a world point to unscaled screen space (1 grid unit ~ 1). */
export function project(p: Pt3): Pt {
  return { x: (p.x - p.y) * COS30, y: (p.x + p.y) * 0.5 - p.z };
}

/** Painter's depth key: larger = nearer the viewer = drawn later. */
export function depthKey(x: number, y: number, z = 0): number {
  return x + y + z * 0.001;
}

/** Signed area; positive = clockwise in screen (y-down) coordinates. */
export function signedArea(poly: Array<Pt>): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Return the polygon wound clockwise (y-down), dropping duplicate/collinear points. */
export function normalizePolygon(poly: Array<Pt>): Array<Pt> {
  const dedup: Array<Pt> = [];
  for (const p of poly) {
    const last = dedup[dedup.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) dedup.push({ ...p });
  }
  if (
    dedup.length > 1 &&
    dedup[0].x === dedup[dedup.length - 1].x &&
    dedup[0].y === dedup[dedup.length - 1].y
  ) {
    dedup.pop();
  }
  const out = dedup.filter((p, i) => {
    const a = dedup[(i - 1 + dedup.length) % dedup.length];
    const b = dedup[(i + 1) % dedup.length];
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) !== 0;
  });
  return signedArea(out) < 0 ? out.reverse() : out;
}

export interface Edge {
  a: Pt;
  b: Pt;
  /** Outward unit normal (for a clockwise y-down polygon). */
  n: Pt;
  length: number;
}

export function polygonEdges(poly: Array<Pt>): Array<Edge> {
  const edges: Array<Edge> = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) continue;
    // Clockwise in y-down space: outward normal is (dy, -dx).
    edges.push({ a, b, n: { x: dy / length, y: -dx / length }, length });
  }
  return edges;
}

/** True when the edge faces away from the viewer (we see its inner side). */
export function isBackEdge(e: Edge): boolean {
  return e.n.x + e.n.y < -1e-9;
}

export function bbox(points: Array<Pt>) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function polygonArea(poly: Array<Pt>): number {
  return Math.abs(signedArea(poly));
}

/** Area-weighted centroid; falls back to the bbox centre for degenerate input. */
export function centroid(poly: Array<Pt>): Pt {
  const a = signedArea(poly);
  if (Math.abs(a) < 1e-9) {
    const b = bbox(poly);
    return { x: b.minX + b.w / 2, y: b.minY + b.h / 2 };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function pointInPolygon(p: Pt, poly: Array<Pt>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** A point inside the polygon suitable for a label (centroid, or nearest interior sample). */
export function labelPoint(poly: Array<Pt>): Pt {
  const c = centroid(poly);
  if (pointInPolygon(c, poly)) return c;
  const b = bbox(poly);
  let best = c;
  let bestD = Infinity;
  for (let i = 0.5; i < b.w; i += 0.5) {
    for (let j = 0.5; j < b.h; j += 0.5) {
      const p = { x: b.minX + i, y: b.minY + j };
      if (!pointInPolygon(p, poly)) continue;
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best;
}

/** Split a segment into pieces no longer than `max` (for painter sorting). */
export function splitSegment(a: Pt, b: Pt, max = 1): Array<[Pt, Pt]> {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(len / max - 1e-9));
  const out: Array<[Pt, Pt]> = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    out.push([
      { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 },
      { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 },
    ]);
  }
  return out;
}

export function rectPolygon(x: number, y: number, w: number, h: number) {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}
