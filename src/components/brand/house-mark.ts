import type { Pt, Pt3 } from "@/lib/iso/geometry";
import { project } from "@/lib/iso/geometry";
import {
  BUTTER,
  GLASS,
  INK,
  SAGE,
  TERRA,
  TERRA_DEEP,
  shade,
} from "@/lib/iso/palette";

/**
 * The Homefolio mark: a chunky isometric toy house (terracotta gable roof,
 * cream walls, sage door, chimney) on a little lawn tile.
 *
 * Drawn in the cutaway's own world space and projection (`project` from
 * lib/iso/geometry: x right, y down the plan, z up, viewed from +x +y +z),
 * with the Dollhouse palette tokens and ink outline, so it sits at exactly
 * the same iso angle as the home-screen model. Faces are listed back to
 * front (painter's order); no runtime sorting needed.
 *
 * Shared by the in-app <BrandMark> and `scripts/icons.ts`, which writes
 * public/favicon.svg and every raster icon from it.
 */

export { INK };
export const CREAM = "#FFFBF4"; // --card: lit gable wall
export const CREAM_SHADE = "#EBDCC4"; // side wall in shade
export const PAPER = "#FBF4E9"; // --paper: icon background

export interface MarkFace {
  pts: Array<Pt>;
  fill: string;
}

const P = (x: number, y: number, z: number): Pt3 => ({ x, y, z });

/** A circle lying on a wall plane y = const (the gable), sampled as a polygon. */
function gableCircle(cx: number, y: number, cz: number, r: number, n = 20) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return P(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
  });
}

/**
 * `detail: false` drops the windows, knob, path and chimney: the 16-48px
 * favicon variant, where they'd only blur the silhouette.
 */
export function houseMarkFaces({ detail = true } = {}): Array<MarkFace> {
  const W = 2.3; // body, along x
  const D = 2.5; // body, along y (the gable faces +y)
  const H = 1.55; // eave-wall height
  const Zr = H + 1.3; // ridge height
  const o = 0.22; // eave overhang
  const oy = 0.22; // gable overhang
  const t = 0.24; // roof thickness
  const slope = (Zr - H) / (W / 2);
  const Ze = H - o * slope;
  const y0 = -oy;
  const y1 = D + oy;

  const faces: Array<Array<Pt3> | [Array<Pt3>, string]> = [];
  const f = (pts: Array<Pt3>, fill: string) => faces.push([pts, fill]);

  // lawn tile
  const g = 0.45;
  const gz = -0.3;
  const [gx0, gx1, gy0, gy1] = [-g, W + g, -g, D + g + 0.35];
  f([P(gx0, gy1, gz), P(gx1, gy1, gz), P(gx1, gy1, 0), P(gx0, gy1, 0)], SAGE);
  f(
    [P(gx1, gy0, gz), P(gx1, gy1, gz), P(gx1, gy1, 0), P(gx1, gy0, 0)],
    shade(SAGE, -0.2),
  );
  f(
    [P(gx0, gy0, 0), P(gx1, gy0, 0), P(gx1, gy1, 0), P(gx0, gy1, 0)],
    shade(SAGE, 0.25),
  );
  if (detail) {
    // garden path from the door
    f(
      [
        P(W / 2 - 0.3, D, 0),
        P(W / 2 + 0.3, D, 0),
        P(W / 2 + 0.3, D + 0.8, 0),
        P(W / 2 - 0.3, D + 0.8, 0),
      ],
      BUTTER,
    );
  }

  // walls: +x side (shade), +y gable (lit)
  f([P(W, 0, 0), P(W, D, 0), P(W, D, H), P(W, 0, H)], CREAM_SHADE);
  f([P(0, D, 0), P(W, D, 0), P(W, D, H), P(W / 2, D, Zr), P(0, D, H)], CREAM);
  if (detail) {
    for (const wy of [0.38, 1.42]) {
      f(
        [
          P(W, wy, 0.42),
          P(W, wy + 0.62, 0.42),
          P(W, wy + 0.62, 0.98),
          P(W, wy, 0.98),
        ],
        GLASS,
      );
    }
  }

  // roof: right slope, its eave edge, then the gable-end band (an inverted V)
  f(
    [P(W / 2, y0, Zr), P(W / 2, y1, Zr), P(W + o, y1, Ze), P(W + o, y0, Ze)],
    TERRA,
  );
  f(
    [
      P(W + o, y0, Ze),
      P(W + o, y1, Ze),
      P(W + o, y1, Ze - t),
      P(W + o, y0, Ze - t),
    ],
    shade(TERRA_DEEP, -0.15),
  );
  const zi = Zr - t * 1.35;
  f(
    [P(-o, y1, Ze), P(W / 2, y1, Zr), P(W / 2, y1, zi), P(-o, y1, Ze - t)],
    TERRA_DEEP,
  );
  f(
    [
      P(W / 2, y1, Zr),
      P(W + o, y1, Ze),
      P(W + o, y1, Ze - t),
      P(W / 2, y1, zi),
    ],
    TERRA_DEEP,
  );

  if (detail) {
    // chimney standing on the right slope
    const cx = W / 2 + 0.42;
    const cy = 0.55;
    const cw = 0.42;
    const cz0 = Zr - 0.38 * slope - 0.2;
    const cz1 = Zr + 0.55;
    f(
      [
        P(cx, cy + cw, cz0),
        P(cx + cw, cy + cw, cz0),
        P(cx + cw, cy + cw, cz1),
        P(cx, cy + cw, cz1),
      ],
      TERRA_DEEP,
    );
    f(
      [
        P(cx + cw, cy, cz0),
        P(cx + cw, cy + cw, cz0),
        P(cx + cw, cy + cw, cz1),
        P(cx + cw, cy, cz1),
      ],
      shade(TERRA_DEEP, -0.2),
    );
    f(
      [
        P(cx, cy, cz1),
        P(cx + cw, cy, cz1),
        P(cx + cw, cy + cw, cz1),
        P(cx, cy + cw, cz1),
      ],
      shade(TERRA_DEEP, 0.25),
    );
  }

  // door (+ knob and round attic window)
  const dx = W / 2 - 0.3;
  const dw = 0.6;
  const dh = 0.95;
  f([P(dx, D, 0), P(dx + dw, D, 0), P(dx + dw, D, dh), P(dx, D, dh)], SAGE);
  if (detail) {
    f(gableCircle(dx + dw - 0.14, D, dh * 0.5, 0.055, 10), BUTTER);
    f(gableCircle(W / 2, D, H + 0.5, 0.24), GLASS);
  }

  return faces.map((face) => {
    const [pts, fill] = face as [Array<Pt3>, string];
    return { pts: pts.map(project), fill };
  });
}

/** Bounding box of a face list in projected units. */
export function markBounds(faces: Array<MarkFace>) {
  const xs = faces.flatMap((fc) => fc.pts.map((p) => p.x));
  const ys = faces.flatMap((fc) => fc.pts.map((p) => p.y));
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    minX,
    minY,
    w: Math.max(...xs) - minX,
    h: Math.max(...ys) - minY,
  };
}
