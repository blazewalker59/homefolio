import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { HouseModel } from "@/server/house";
import { getRoomCategory } from "@/lib/room-categories";
import { tintFor } from "@/lib/iso/palette";
import { TaskRow } from "@/components/upkeep/TaskRow";

/**
 * Quick look at a room from the home screen: what's in it and what it needs.
 * Desktop: a floating card. Mobile: a bottom sheet. Esc closes.
 */
export function RoomDetail({
  house,
  roomId,
  floorName,
  now,
  onClose,
  onDone,
}: {
  house: HouseModel;
  roomId: string;
  floorName: string | null;
  now: Date;
  onClose: () => void;
  onDone: (taskId: string) => Promise<void>;
}) {
  const room = house.rooms.find((r) => r.id === roomId);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    headingRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [roomId, onClose]);

  if (!room) return null;
  const things = house.items.filter((i) => i.roomId === roomId);
  const tasks = house.tasks
    .filter((t) => t.roomId === roomId)
    .sort((a, b) => a.nextDueAt.getTime() - b.nextDueAt.getTime());
  const category = getRoomCategory(room.category)?.label ?? room.category;

  return (
    <section
      aria-labelledby="room-detail-title"
      className="sheet-enter fixed inset-x-0 bottom-0 z-[45] max-h-[78vh] overflow-y-auto rounded-t-[1.6rem] border-2 border-b-0 border-[var(--line-strong)] bg-[var(--card)] px-5 pb-28 pt-3 shadow-[0_-8px_30px_rgba(0,0,0,0.18)] lg:absolute lg:inset-x-auto lg:bottom-auto lg:right-0 lg:top-16 lg:max-h-[calc(100%-5rem)] lg:w-[380px] lg:rounded-[1.4rem] lg:border-b-2 lg:pb-5 lg:pt-5 lg:shadow-[0_5px_0_var(--shadow-ink)]"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[var(--line)] lg:hidden"
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="island-kicker">
            {floorName ? `${floorName} · ` : ""}
            {category}
          </p>
          <h2
            id="room-detail-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 font-serif text-3xl font-bold leading-tight outline-none"
          >
            {room.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close room details"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-[var(--line-strong)] bg-[var(--card)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {tasks.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-extrabold">Upkeep</h3>
          <ul className="flex flex-col gap-2">
            {tasks.slice(0, 3).map((t) => (
              <TaskRow key={t.id} task={t} now={now} onDone={onDone} compact />
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4">
        <h3 className="mb-2 text-sm font-extrabold">
          Things here{" "}
          <span className="font-semibold text-[var(--sea-ink-soft)]">
            · {things.length}
          </span>
        </h3>
        {things.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-[var(--line)] px-3 py-3 text-sm text-[var(--sea-ink-soft)]">
            Nothing logged in here yet. Paint colours, appliances and furniture
            all count.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {things.slice(0, 6).map((t) => (
              <li
                key={t.id}
                className="flex items-center gap-3 rounded-xl px-2 py-1.5"
              >
                <span
                  aria-hidden="true"
                  className="h-7 w-7 shrink-0 rounded-lg border-2 border-[var(--line-strong)]"
                  style={{ background: tintFor(room.category) }}
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">
                    {t.name}
                  </span>
                  <span className="block truncate text-xs text-[var(--sea-ink-soft)]">
                    {t.templateName ?? "Thing"}
                  </span>
                </span>
              </li>
            ))}
            {things.length > 6 && (
              <li className="px-2 text-sm text-[var(--sea-ink-soft)]">
                + {things.length - 6} more
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link
          to="/rooms/$roomId"
          params={{ roomId }}
          className="btn-primary px-4 py-2 text-sm"
        >
          Open {room.name} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link
          to="/rooms/$roomId"
          params={{ roomId }}
          search={{ add: true }}
          className="btn-secondary px-4 py-2 text-sm"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Add a thing
        </Link>
      </div>
    </section>
  );
}
