import { Link } from "@tanstack/react-router";
import type { HouseLayout } from "@/lib/iso/layout";
import type { RoomBadge } from "@/components/iso/IsoHouse";
import { getRoomCategory } from "@/lib/room-categories";
import { tintFor } from "@/lib/iso/palette";

/**
 * The accessible, non-3D view of the house: floors → rooms as a plain list.
 * Same data and same actions as the cutaway.
 */
export function RoomList({
  layout,
  thingCounts,
  badges,
  activeRoomId,
  onSelectRoom,
}: {
  layout: HouseLayout;
  thingCounts: Map<string, number>;
  badges: Map<string, RoomBadge>;
  activeRoomId?: string | null;
  onSelectRoom: (roomId: string) => void;
}) {
  const floors = [...layout.floors].reverse();
  const groups: Array<{
    id: string;
    name: string;
    rooms: Array<{ id: string; name: string; category: string }>;
  }> = [
    ...floors.map((f) => ({
      id: f.id,
      name: f.name,
      rooms: f.rooms
        .filter((r) => r.roomId)
        .map((r) => ({
          id: r.roomId as string,
          name: r.name,
          category: r.category,
        })),
    })),
  ];
  if (layout.unplaced.length)
    groups.push({
      id: "unplaced",
      name: "Not placed yet",
      rooms: layout.unplaced,
    });
  if (layout.yard.length)
    groups.push({ id: "yard", name: "Yard", rooms: layout.yard });

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map((g) => (
        <section
          key={g.id}
          aria-labelledby={`fl-${g.id}`}
          className="island-shell rounded-[1.3rem] p-4"
        >
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id={`fl-${g.id}`} className="font-serif text-xl font-bold">
              {g.name}
            </h2>
            <span className="text-xs font-bold text-[var(--sea-ink-soft)]">
              {g.rooms.length} {g.rooms.length === 1 ? "room" : "rooms"}
            </span>
          </div>
          <ul className="flex flex-col gap-1">
            {g.rooms.map((r) => {
              const badge = badges.get(r.id);
              const n = thingCounts.get(r.id) ?? 0;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onSelectRoom(r.id)}
                    aria-pressed={activeRoomId === r.id}
                    className={`flex w-full items-center gap-3 rounded-xl border-2 px-2.5 py-2 text-left ${activeRoomId === r.id ? "border-[var(--line-strong)] bg-[var(--sand)]" : "border-transparent hover:bg-[var(--sand)]"}`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-8 w-8 shrink-0 rounded-lg border-2 border-[var(--line-strong)]"
                      style={{ background: tintFor(r.category) }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.name}</span>
                      <span className="block truncate text-xs text-[var(--sea-ink-soft)]">
                        {getRoomCategory(r.category)?.label ?? r.category} · {n}{" "}
                        {n === 1 ? "thing" : "things"}
                      </span>
                    </span>
                    {badge && (
                      <span
                        className={`badge ${badge.status === "overdue" || badge.status === "due-today" ? "chip-overdue" : badge.status === "soon" ? "chip-soon" : "chip-later"}`}
                      >
                        {badge.count} due
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {g.id === "unplaced" && (
            <p className="mt-2 text-xs text-[var(--sea-ink-soft)]">
              These rooms aren't in your layout yet.{" "}
              <Link to="/blueprint">Place them in Layout</Link>.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
