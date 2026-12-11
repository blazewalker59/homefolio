import { INK, houseMarkFaces, markBounds } from "./house-mark";

/**
 * The Homefolio mark: the isometric toy house from `house-mark.ts`, the same
 * symbol as the favicon and app icons.
 */
const FACES = houseMarkFaces();
const SW = 0.1; // ink outline, in grid units (as the cutaway's ~1px line)
const B = markBounds(FACES);
const PAD = SW;
const VIEWBOX = `${B.minX - PAD} ${B.minY - PAD} ${B.w + PAD * 2} ${B.h + PAD * 2}`;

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
      viewBox={VIEWBOX}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {FACES.map((f, i) => (
        <polygon
          key={i}
          points={f.pts
            .map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
            .join(" ")}
          fill={f.fill}
          stroke={INK}
          strokeWidth={SW}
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
