import type { Part } from "@/lib/iso/scene";
import { boxParts, pointsAttr } from "@/lib/iso/scene";

/**
 * The Homefolio mark: a little isometric house with its front cut away,
 * showing two floors and a sage "thing" inside. Built from the same geometry
 * as the cutaway on the home screen.
 */
const INK = "#2B2520";

function parts(): Array<Part> {
  const p: Array<Part> = [];
  p.push(...boxParts(0, 0, -0.45, 3, 3, 0.45, "#E8B94F")); // slab
  p.push(...boxParts(0, 0, 0, 3, 0.35, 2.7, "#FFFBF4")); // back wall
  p.push(...boxParts(0, 0, 0, 0.35, 3, 2.7, "#F1E6D3")); // side wall
  p.push(...boxParts(0.35, 0.35, 1.25, 2.65, 1.25, 0.22, "#E0603A")); // upper floor
  p.push(...boxParts(1.6, 1.75, 0, 0.95, 0.95, 0.75, "#7FA88A")); // the thing
  return p;
}

const PARTS = parts();
const pts = PARTS.flatMap((p) => p.pts);
const minX = Math.min(...pts.map((p) => p.x)) - 3;
const minY = Math.min(...pts.map((p) => p.y)) - 3;
const w = Math.max(...pts.map((p) => p.x)) - minX + 3;
const h = Math.max(...pts.map((p) => p.y)) - minY + 3;

export function BrandMark({
  size = 36,
  title,
}: {
  size?: number;
  title?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${minX} ${minY} ${w} ${h}`}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {PARTS.map((p, i) => (
        <polygon
          key={i}
          points={pointsAttr(p.pts)}
          fill={p.fill}
          stroke={INK}
          strokeWidth={4}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`font-serif font-bold tracking-tight text-[var(--sea-ink)] ${className}`}
    >
      home<span className="text-[var(--lagoon-deep)]">folio</span>
    </span>
  );
}
