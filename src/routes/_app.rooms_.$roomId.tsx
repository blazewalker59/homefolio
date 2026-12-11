import {
  Link,
  createFileRoute,
  notFound,
  redirect,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, BellPlus, Plus } from "lucide-react";
import type { InferSelectModel } from "drizzle-orm";
import type { itemTemplates, items } from "@/db/schema";
import type { LayoutFloor } from "@/lib/iso/layout";
import { getHouseFn } from "@/server/house";
import { getRoomsPageFn } from "@/server/room";
import { createItemFn, deleteItemFn, updateItemFn } from "@/server/item";
import {
  completeMaintenanceTaskFn,
  createMaintenanceTaskFn,
} from "@/server/maintenance";
import { IsoHouse } from "@/components/iso/IsoHouse";
import { TaskRow } from "@/components/upkeep/TaskRow";
import { NewTaskForm } from "@/components/upkeep/NewTaskForm";
import { Modal } from "@/components/Modal";
import { ItemFormModal } from "@/components/ItemFormModal";
import { ItemDetailModal } from "@/components/ItemDetailModal";
import { DocumentsSection } from "@/components/DocumentsSection";
import { floorOfRoom, roomSize } from "@/lib/iso/layout";
import { rectPolygon } from "@/lib/iso/geometry";
import { itemsByRoom, layoutFor } from "@/lib/house-view";
import { getRoomCategory } from "@/lib/room-categories";
import { tintFor } from "@/lib/iso/palette";

type Template = InferSelectModel<typeof itemTemplates>;
type Item = InferSelectModel<typeof items> & { template?: Template };

export const Route = createFileRoute("/_app/rooms_/$roomId")({
  validateSearch: (s: Record<string, unknown>): { add?: boolean } => ({
    add: s.add === true || s.add === "true" ? true : undefined,
  }),
  loader: async ({ params }) => {
    try {
      const [house, page] = await Promise.all([getHouseFn(), getRoomsPageFn()]);
      if (!house) throw redirect({ to: "/setup" });
      const room = page.rooms.find((r) => r.id === params.roomId);
      if (!room) throw notFound();
      return { house, room, templates: page.templates };
    } catch (err) {
      if (err instanceof Error && err.message === "Not authenticated") {
        throw redirect({ to: "/sign-in" });
      }
      throw err;
    }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.room.name ?? "Room"} · Homefolio` }],
  }),
  component: RoomPage,
});

function RoomPage() {
  const { house, room, templates } = Route.useLoaderData();
  const { add } = Route.useSearch();
  const router = useRouter();
  const navigate = useNavigate({ from: "/rooms/$roomId" });
  const [now] = useState(() => new Date());
  const [pending, setPending] = useState(false);
  const [viewing, setViewing] = useState<Item | null>(null);
  const [newTask, setNewTask] = useState(false);
  const [hoverItem, setHoverItem] = useState<string | null>(null);

  const layout = useMemo(() => layoutFor(house), [house]);
  const props = useMemo(() => itemsByRoom(house), [house]);
  const floorId = floorOfRoom(layout, room.id);
  const floorName = layout.floors.find((f) => f.id === floorId)?.name ?? null;

  // The room on its own: its real polygon, or a default-sized box if unplaced.
  const solo: LayoutFloor = useMemo(() => {
    const placed = layout.floors
      .flatMap((f) => f.rooms)
      .find((r) => r.roomId === room.id);
    const [w, d] = roomSize(room.category);
    return {
      id: "solo",
      name: room.name,
      virtual: true,
      rooms: [
        placed ?? {
          roomId: room.id,
          shapeId: null,
          name: room.name,
          category: room.category,
          polygon: rectPolygon(0, 0, w, d),
        },
      ],
    };
  }, [layout, room]);

  const tasks = house.tasks
    .filter((t) => t.roomId === room.id)
    .sort((a, b) => a.nextDueAt.getTime() - b.nextDueAt.getTime());
  const itemIds = new Set(room.items.map((i) => i.id));
  const log = house.recentActivities.filter(
    (a) =>
      (a.entityType === "room" && a.entityId === room.id) ||
      (a.entityType === "item" && a.entityId && itemIds.has(a.entityId)),
  );
  const category = getRoomCategory(room.category)?.label ?? room.category;

  async function refresh() {
    await router.invalidate();
  }

  async function createItem(data: {
    templateId: string;
    name: string;
    fields: Record<string, unknown>;
  }) {
    setPending(true);
    try {
      await createItemFn({ data: { ...data, roomId: room.id } });
      await navigate({ search: {}, replace: true });
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Couldn't add that");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1400px] px-4 pt-5 sm:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link
          to="/home"
          search={{ room: room.id }}
          className="btn-secondary px-3.5 py-1.5 text-sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> House
        </Link>
        {floorName && <span className="badge">{floorName}</span>}
        <span className="badge">{category}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section aria-label={`${room.name} cutaway`} className="min-w-0">
          <h1 className="font-serif text-4xl font-bold sm:text-5xl">
            {room.name}
          </h1>
          <div className="mt-4">
            <IsoHouse
              floors={[solo]}
              isolated
              itemsByRoom={props}
              labels="none"
              propLabels
              highlightPropId={hoverItem}
              maxHeight="62vh"
              maxPropsPerRoom={14}
              ariaLabel={`${room.name} cutaway`}
            />
          </div>
          {!floorId && (
            <p className="mt-2 text-center text-sm text-[var(--sea-ink-soft)]">
              This room isn't in your layout yet.{" "}
              <Link to="/blueprint">Place it in Layout</Link>.
            </p>
          )}
        </section>

        <aside className="island-shell flex min-w-0 flex-col gap-5 rounded-[1.4rem] p-5 lg:self-start">
          <section aria-labelledby="upkeep-h">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="upkeep-h" className="font-extrabold">
                Upkeep
              </h2>
              <button
                type="button"
                onClick={() => setNewTask(true)}
                className="btn-secondary px-3 py-1 text-[0.8rem]"
              >
                <BellPlus className="h-3.5 w-3.5" aria-hidden="true" /> Reminder
              </button>
            </div>
            {tasks.length === 0 ? (
              <p className="text-sm text-[var(--sea-ink-soft)]">
                No reminders for this room.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    now={now}
                    onDone={async (id) => {
                      await completeMaintenanceTaskFn({ data: { taskId: id } });
                      await refresh();
                    }}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="things-h">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="things-h" className="font-extrabold">
                Things{" "}
                <span className="font-semibold text-[var(--sea-ink-soft)]">
                  · {room.items.length}
                </span>
              </h2>
              <Link
                to="."
                search={{ add: true }}
                className="btn-primary px-3 py-1 text-[0.8rem]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a thing
              </Link>
            </div>
            {room.items.length === 0 ? (
              <p className="rounded-2xl border-2 border-dashed border-[var(--line)] px-3 py-3 text-sm text-[var(--sea-ink-soft)]">
                Nothing here yet. What's the first thing you'd want to remember
                — a paint colour, the fridge model?
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {(room.items as Array<Item>).map((it) => (
                  <li key={it.id}>
                    <button
                      type="button"
                      onClick={() => setViewing(it)}
                      onMouseEnter={() => setHoverItem(it.id)}
                      onMouseLeave={() => setHoverItem(null)}
                      onFocus={() => setHoverItem(it.id)}
                      onBlur={() => setHoverItem(null)}
                      className="flex w-full items-center gap-3 rounded-xl border-2 border-transparent px-2 py-2 text-left hover:border-[var(--line-strong)] hover:bg-[var(--sand)]"
                    >
                      <span
                        aria-hidden="true"
                        className="h-9 w-9 shrink-0 rounded-xl border-2 border-[var(--line-strong)]"
                        style={{ background: tintFor(room.category) }}
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-bold">
                          {it.name}
                        </span>
                        <span className="block truncate text-xs text-[var(--sea-ink-soft)]">
                          {it.template?.name ?? "Thing"}
                          {Object.values(it.fields ?? {})
                            .filter((v) => typeof v === "string" && v)
                            .slice(0, 2)
                            .map((v) => ` · ${String(v)}`)
                            .join("")}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Papers">
            <DocumentsSection documents={room.documents} />
          </section>

          <section aria-labelledby="log-h">
            <h2 id="log-h" className="mb-2 font-extrabold">
              Lately in here
            </h2>
            {log.length === 0 ? (
              <p className="text-sm text-[var(--sea-ink-soft)]">
                No events yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5 text-sm">
                {log.map((a) => (
                  <li key={a.id} className="flex gap-3">
                    <span className="w-16 shrink-0 font-semibold text-[var(--sea-ink-soft)]">
                      {a.timestamp.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      })}
                    </span>
                    <span>{a.description}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {add && (
        <ItemFormModal
          templates={templates}
          title={`Add to ${room.name}`}
          defaultRoomId={room.id}
          onSubmit={createItem}
          onCancel={() => navigate({ search: {}, replace: true })}
          pending={pending}
        />
      )}

      {viewing && (
        <ItemDetailModal
          item={viewing}
          locationLabel={room.name}
          pending={pending}
          onCancel={() => setViewing(null)}
          onSave={async (data) => {
            setPending(true);
            try {
              await updateItemFn({ data: { itemId: viewing.id, ...data } });
              setViewing(null);
              await refresh();
            } finally {
              setPending(false);
            }
          }}
          onDelete={async () => {
            setPending(true);
            try {
              await deleteItemFn({ data: { itemId: viewing.id } });
              setViewing(null);
              await refresh();
            } catch (err) {
              alert(
                err instanceof Error ? err.message : "Couldn't delete that",
              );
            } finally {
              setPending(false);
            }
          }}
        />
      )}

      {newTask && (
        <Modal label="New reminder" onClose={() => setNewTask(false)}>
          <NewTaskForm
            fixedTarget={{ value: `room:${room.id}`, label: room.name }}
            suggestFor={`${room.name} ${room.category}`}
            onCancel={() => setNewTask(false)}
            onSubmit={async (v) => {
              await createMaintenanceTaskFn({
                data: {
                  title: v.title,
                  intervalDays: v.intervalDays,
                  firstDueAt: v.firstDueAt,
                  entityType: "room",
                  entityId: room.id,
                },
              });
              setNewTask(false);
              await refresh();
            }}
          />
        </Modal>
      )}
    </main>
  );
}
