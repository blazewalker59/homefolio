import { useEffect, useMemo, useRef, useState } from "react";
import type { LayoutFloor } from "@/lib/iso/layout";
import type { PropInput } from "@/lib/iso/props";
import type { DueStatus } from "@/lib/maintenance-schedule";
import { buildScene, pointsAttr } from "@/lib/iso/scene";

export interface RoomBadge {
  count: number;
  status: DueStatus;
}

export const EXPLODE_GAP = 7;

const STATUS_BG: Record<DueStatus, string> = {
  overdue: "bg-[#B4432A] text-white",
  "due-today": "bg-[#B4432A] text-white",
  soon: "bg-[#F3C969] text-[#2B2520]",
  later: "bg-[#7FA88A] text-[#2B2520]",
};

function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [w, setW] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/**
 * The isometric dollhouse cutaway (SVG). Rooms are clickable cells; each one
 * also gets a real <button> label (keyboard + screen reader reachable, arrow
 * keys move between rooms). The SVG itself is decorative (aria-hidden).
 */
export function IsoHouse({
  floors,
  exploded = false,
  itemsByRoom,
  badges,
  activeRoomId,
  onSelectRoom,
  dimRoom,
  isolated = false,
  labels = "auto",
  maxHeight = "70vh",
  ariaLabel,
  maxPropsPerRoom,
  propLabels = false,
  highlightPropId,
  showFloorLabels = true,
}: {
  floors: Array<LayoutFloor>;
  exploded?: boolean;
  itemsByRoom?: Map<string, Array<PropInput>>;
  badges?: Map<string, RoomBadge>;
  activeRoomId?: string | null;
  onSelectRoom?: (roomId: string) => void;
  dimRoom?: (roomId: string | null) => boolean;
  isolated?: boolean;
  labels?: "auto" | "full" | "compact" | "none";
  maxHeight?: string;
  ariaLabel: string;
  maxPropsPerRoom?: number;
  /** Show a name tag over each prop (single-room view). */
  propLabels?: boolean;
  highlightPropId?: string | null;
  showFloorLabels?: boolean;
}) {
  const scene = useMemo(
    () =>
      buildScene(
        floors.map((floor, i) => ({
          floor,
          z: exploded ? i * EXPLODE_GAP : 0,
        })),
        {
          itemsByRoom,
          isolated,
          maxPropsPerRoom,
          labelHeight: exploded ? 1.2 : undefined,
        },
      ),
    [floors, exploded, itemsByRoom, isolated, maxPropsPerRoom],
  );
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const width = useWidth(wrapRef);
  const [hover, setHover] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const btnRefs = useRef(new Map<string, HTMLButtonElement>());

  const pad = 24;
  const vb = {
    x: scene.bounds.minX - pad,
    y: scene.bounds.minY - pad,
    w: scene.bounds.maxX - scene.bounds.minX + pad * 2,
    h: scene.bounds.maxY - scene.bounds.minY + pad * 2,
  };
  const aspect = vb.w / vb.h;

  const clickable = scene.rooms.filter((r) => r.roomId);
  // Reading order for arrow keys: back-to-front, left-to-right.
  const order = [...clickable].sort(
    (a, b) => a.anchor.y - b.anchor.y || a.anchor.x - b.anchor.x,
  );
  const mode =
    labels === "auto"
      ? (width !== null && width < 560 && clickable.length > 4) ||
        clickable.length > 14
        ? "compact"
        : "full"
      : labels;

  const highlight = activeRoomId ?? focused ?? hover;
  const hl = scene.rooms.find((r) => r.roomId && r.roomId === highlight);

  function onKey(e: React.KeyboardEvent, roomId: string) {
    const i = order.findIndex((r) => r.roomId === roomId);
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown")
      next = (i + 1) % order.length;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      next = (i - 1 + order.length) % order.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = order.length - 1;
    if (next >= 0) {
      e.preventDefault();
      btnRefs.current.get(order[next].roomId as string)?.focus();
    }
  }

  const pct = (x: number, y: number) => ({
    left: `${((x - vb.x) / vb.w) * 100}%`,
    top: `${((y - vb.y) / vb.h) * 100}%`,
  });

  return (
    <div
      ref={wrapRef}
      role="group"
      aria-label={ariaLabel}
      className="iso-stage mx-auto w-full"
      style={{ maxWidth: `calc(${maxHeight} * ${aspect.toFixed(4)})` }}
    >
      <div
        className="relative w-full"
        style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
      >
        <svg
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <filter id="iso-soft" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
          </defs>
          {/* Ground shadow */}
          <ellipse
            cx={(scene.bounds.minX + scene.bounds.maxX) / 2 + 20}
            cy={scene.bounds.maxY - 10}
            rx={(scene.bounds.maxX - scene.bounds.minX) * 0.42}
            ry={24}
            fill="#2B2520"
            opacity={0.16}
            filter="url(#iso-soft)"
          />
          {scene.drawables.map((d, i) => (
            <g key={i} className={dimRoom?.(d.roomId) ? "iso-dim" : undefined}>
              {d.parts.map((p, j) =>
                p.type === "poly" ? (
                  <polygon
                    key={j}
                    points={pointsAttr(p.pts)}
                    fill={p.fill ?? "none"}
                    stroke={p.stroke}
                    strokeWidth={p.sw}
                    strokeLinejoin="round"
                    opacity={p.opacity}
                  />
                ) : (
                  <polyline
                    key={j}
                    points={pointsAttr(p.pts)}
                    fill="none"
                    stroke={p.stroke}
                    strokeWidth={p.sw}
                    strokeLinecap="round"
                  />
                ),
              )}
            </g>
          ))}
          {/* Hit areas (pointer only; keyboard uses the label buttons). */}
          {onSelectRoom &&
            clickable.map((r) => (
              <polygon
                key={`hit-${r.roomId}-${r.floorId}`}
                points={pointsAttr(r.hit)}
                fill="transparent"
                className="cursor-pointer"
                onClick={() => onSelectRoom(r.roomId as string)}
                onMouseEnter={() => setHover(r.roomId)}
                onMouseLeave={() => setHover(null)}
              />
            ))}
          {hl && (
            <polygon
              points={pointsAttr(hl.hit)}
              fill="rgba(224,96,58,0.14)"
              stroke="#E0603A"
              strokeWidth={4}
              strokeLinejoin="round"
              strokeDasharray={activeRoomId === hl.roomId ? undefined : "8 6"}
              pointerEvents="none"
            />
          )}
        </svg>

        {exploded &&
          showFloorLabels &&
          (width === null || width >= 560) &&
          scene.floorLabels.map((f) => (
            <span
              key={f.floorId}
              className="pointer-events-none absolute -translate-x-full pr-4 font-serif text-sm font-bold text-[var(--sea-ink)] sm:text-lg"
              style={pct(f.anchor.x, f.anchor.y)}
            >
              {f.name}
            </span>
          ))}

        {propLabels &&
          scene.rooms.flatMap((r) =>
            // On narrow screens tags would collide: only the highlighted one shows.
            r.propAnchors
              .filter(
                (p) =>
                  width === null || width >= 560 || highlightPropId === p.id,
              )
              .map((p) => (
                <span
                  key={`prop-${p.id}`}
                  aria-hidden="true"
                  className={`pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] whitespace-nowrap rounded-full border-2 border-[#2B2520] px-2 py-0.5 text-[0.72rem] font-bold text-[#2B2520] shadow-[0_2px_0_#2B2520] ${highlightPropId === p.id ? "bg-[#F3C969]" : "bg-[#FFFBF4]"}`}
                  style={pct(p.pt.x, p.pt.y)}
                >
                  {p.name}
                </span>
              )),
          )}

        {mode !== "none" &&
          clickable.map((r) => {
            const id = r.roomId as string;
            const badge = badges?.get(id);
            const things = (itemsByRoom?.get(id) ?? []).length;
            const isActive = activeRoomId === id;
            const expanded =
              mode === "full" || isActive || focused === id || hover === id;
            const desc = [
              `${things} ${things === 1 ? "thing" : "things"}`,
              badge
                ? `${badge.count} ${badge.count === 1 ? "task" : "tasks"} ${badge.status === "overdue" ? "overdue" : "due"}`
                : null,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={`lbl-${id}-${r.floorId}`}
                ref={(el) => {
                  if (el) btnRefs.current.set(id, el);
                  else btnRefs.current.delete(id);
                }}
                type="button"
                aria-label={`${r.name}: ${desc}`}
                aria-pressed={onSelectRoom ? isActive : undefined}
                tabIndex={onSelectRoom ? 0 : -1}
                onClick={() => onSelectRoom?.(id)}
                onKeyDown={(e) => onKey(e, id)}
                onFocus={() => setFocused(id)}
                onBlur={() => setFocused((f) => (f === id ? null : f))}
                onMouseEnter={() => setHover(id)}
                onMouseLeave={() => setHover(null)}
                className={`group absolute z-10 flex -translate-x-1/2 -translate-y-full flex-col items-center ${onSelectRoom ? "" : "pointer-events-none"} ${isActive || hover === id || focused === id ? "z-20" : ""}`}
                style={pct(r.anchor.x, r.anchor.y)}
              >
                {expanded ? (
                  <span
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-[#2B2520] px-2.5 py-0.5 text-[0.78rem] font-bold shadow-[0_2px_0_#2B2520] sm:text-[0.8rem] ${isActive ? "bg-[#F3C969] text-[#2B2520]" : "bg-[#FFFBF4] text-[#2B2520]"}`}
                  >
                    {r.name}
                    {badge && (
                      <span
                        aria-hidden="true"
                        className={`grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full px-1 text-[0.68rem] font-extrabold ${STATUS_BG[badge.status]}`}
                      >
                        {badge.count}
                      </span>
                    )}
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className={`grid place-items-center rounded-full border-2 border-[#2B2520] text-[0.68rem] font-extrabold shadow-[0_2px_0_#2B2520] ${badge ? `h-6 min-w-6 px-1 ${STATUS_BG[badge.status]}` : "h-4 w-4 bg-[#FFFBF4]"}`}
                  >
                    {badge ? badge.count : ""}
                  </span>
                )}
                <span aria-hidden="true" className="h-3 w-0.5 bg-[#2B2520]" />
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#2B2520]"
                />
              </button>
            );
          })}
      </div>
    </div>
  );
}
