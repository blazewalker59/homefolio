import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { Layers, LayoutGrid, List, Plus, Wand2 } from "lucide-react";
import { autoArrangeRoomsFn, getHouseFn } from "@/server/house";
import { completeMaintenanceTaskFn } from "@/server/maintenance";
import { IsoHouse } from "@/components/iso/IsoHouse";
import { RoomDetail } from "@/components/house/RoomDetail";
import { RoomList } from "@/components/house/RoomList";
import { TaskRow } from "@/components/upkeep/TaskRow";
import { floorOfRoom } from "@/lib/iso/layout";
import {
  attentionTasks,
  itemsByRoom,
  layoutFor,
  roomBadges,
} from "@/lib/house-view";

type View = "house" | "exploded" | "list";

export const Route = createFileRoute("/_app/home")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { floor?: string; view?: View; room?: string } => ({
    floor: typeof s.floor === "string" ? s.floor : undefined,
    view: s.view === "exploded" || s.view === "list" ? s.view : undefined,
    room: typeof s.room === "string" ? s.room : undefined,
  }),
  loader: async () => {
    try {
      const house = await getHouseFn();
      if (!house) throw redirect({ to: "/setup" });
      return { house };
    } catch (err) {
      if (err instanceof Error && err.message === "Not authenticated") {
        throw redirect({ to: "/sign-in" });
      }
      throw err;
    }
  },
  head: () => ({ meta: [{ title: "Home · Homefolio" }] }),
  component: HomePage,
});

const ACT_CHIP: Record<string, string> = {
  maintenance: "bg-[#DDEBE1] text-[#24432f]",
  purchase: "bg-[#FBE2D8] text-[#7a2c19]",
  improvement: "bg-[#FCEFC9] text-[#5c4410]",
  repair: "bg-[#E3E6F6] text-[#2d3566]",
  inspection: "bg-[#E6F0F5] text-[#1f4656]",
  other: "bg-[#EFE7DA] text-[#4d4036]",
};

function ago(d: Date, now: Date) {
  const days = Math.max(
    0,
    Math.round((now.getTime() - d.getTime()) / 86_400_000),
  );
  if (days === 0) return "today";
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${Math.round(days / 365)}y`;
}

function HomePage() {
  const { house } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/home" });
  const router = useRouter();
  const [now] = useState(() => new Date());
  const [arranging, setArranging] = useState(false);

  const layout = useMemo(() => layoutFor(house), [house]);
  const props = useMemo(() => itemsByRoom(house), [house]);
  const badges = useMemo(() => roomBadges(house.tasks, now), [house, now]);
  const attention = useMemo(
    () => attentionTasks(house.tasks, now),
    [house, now],
  );
  const thingCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const [k, v] of props) m.set(k, v.length);
    return m;
  }, [props]);

  const view: View = search.view ?? "house";
  const selected = search.room ?? null;
  const floorId =
    (search.floor &&
      layout.floors.some((f) => f.id === search.floor) &&
      search.floor) ||
    (selected && floorOfRoom(layout, selected)) ||
    layout.defaultFloorId;
  const floor = layout.floors.find((f) => f.id === floorId) ?? layout.floors[0];

  const set = useCallback(
    (patch: Partial<{ floor: string; view: View; room: string | undefined }>) =>
      navigate({
        search: (s) => ({ ...s, ...patch }),
        replace: true,
        resetScroll: false,
      }),
    [navigate],
  );
  const select = useCallback((roomId: string) => set({ room: roomId }), [set]);
  const close = useCallback(() => set({ room: undefined }), [set]);

  async function done(taskId: string) {
    await completeMaintenanceTaskFn({ data: { taskId } });
    await router.invalidate();
  }

  async function arrange() {
    setArranging(true);
    try {
      await autoArrangeRoomsFn({ data: {} });
      await router.invalidate();
      await navigate({ to: "/blueprint" });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Couldn't save the layout");
    } finally {
      setArranging(false);
    }
  }

  const home = house.home;
  const facts = [
    home.sqft ? { v: home.sqft.toLocaleString(), k: "sq ft" } : null,
    home.bedCount || home.bathCount
      ? { v: `${home.bedCount ?? 0} / ${home.bathCount ?? 0}`, k: "bed / bath" }
      : null,
    {
      v: `$${Math.round(house.totalInvested / 1000).toLocaleString()}k`,
      k: "invested",
    },
  ].filter(Boolean) as Array<{ v: string; k: string }>;
  const roomCount = house.rooms.length;
  const empty = roomCount === 0;
  const floorsTopDown = [...layout.floors].reverse();
  const selectedFloorName = selected
    ? (layout.floors.find((f) => f.id === floorOfRoom(layout, selected))
        ?.name ?? null)
    : null;

  return (
    <main className="mx-auto grid max-w-[1400px] gap-5 px-4 pt-5 sm:px-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-6">
      {/* ---- Left: the house at a glance ---- */}
      <aside className="island-shell order-2 flex min-w-0 flex-col gap-5 rounded-[1.4rem] p-5 lg:order-1 lg:self-start">
        <div>
          {home.address && (
            <p className="island-kicker">{home.address.split(",")[0]}</p>
          )}
          <h1 className="mt-1 font-serif text-[2rem] font-bold leading-[1.05]">
            {home.name || "My Home"}
          </h1>
          {(home.yearBuilt || home.address) && (
            <p className="mt-1 text-sm text-[var(--sea-ink-soft)]">
              {[
                home.yearBuilt ? `Built ${home.yearBuilt}` : null,
                home.address?.split(",").slice(1).join(",").trim(),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-2">
          {facts.map((f) => (
            <div key={f.k} className="rounded-xl bg-[var(--sand)] px-2.5 py-2">
              <dd className="font-serif text-lg font-bold leading-tight">
                {f.v}
              </dd>
              <dt className="text-[0.72rem] text-[var(--sea-ink-soft)]">
                {f.k}
              </dt>
            </div>
          ))}
        </dl>

        <section aria-labelledby="attn">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id="attn" className="text-[0.95rem] font-extrabold">
              Needs attention
            </h2>
            <Link to="/upkeep" className="text-sm font-bold">
              All upkeep →
            </Link>
          </div>
          {attention.length === 0 ? (
            <p className="rounded-2xl bg-[var(--sand)] px-3 py-3 text-sm text-[var(--sea-ink-soft)]">
              Nothing due in the next two weeks.{" "}
              {house.tasks.length === 0 && (
                <Link to="/upkeep">Set up a few reminders</Link>
              )}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {attention.slice(0, 3).map((t) => (
                <TaskRow key={t.id} task={t} now={now} onDone={done} compact />
              ))}
              {attention.length > 3 && (
                <li className="text-sm text-[var(--sea-ink-soft)]">
                  + {attention.length - 3} more in Upkeep
                </li>
              )}
            </ul>
          )}
        </section>

        <section aria-labelledby="lately">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id="lately" className="text-[0.95rem] font-extrabold">
              Lately
            </h2>
            <Link to="/activities" className="text-sm font-bold">
              Log →
            </Link>
          </div>
          {house.recentActivities.length === 0 ? (
            <p className="text-sm text-[var(--sea-ink-soft)]">
              Your house's story starts here.
            </p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {house.recentActivities.slice(0, 4).map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[0.7rem] font-extrabold ${ACT_CHIP[a.type] ?? ACT_CHIP.other}`}
                  >
                    {a.type === "maintenance" ? "upkeep" : a.type}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {a.description}
                  </span>
                  <span className="shrink-0 text-[var(--sea-ink-soft)]">
                    {ago(a.timestamp, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/items"
            search={{ add: true }}
            className="btn-primary px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add a thing
          </Link>
          <Link
            to="/activities"
            search={{ add: true }}
            className="btn-secondary px-4 py-2 text-sm"
          >
            Log an event
          </Link>
        </div>
      </aside>

      {/* ---- Right: the house itself ---- */}
      <section
        aria-labelledby="house-title"
        className="relative order-1 min-w-0 lg:order-2"
      >
        <h2 id="house-title" className="sr-only">
          {home.name || "Your house"}, {roomCount} rooms
        </h2>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {view !== "list" && layout.floors.length > 1 && view === "house" && (
            <div
              role="group"
              aria-label="Floor"
              className="flex flex-wrap gap-1.5"
            >
              {floorsTopDown.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={f.id === floor?.id}
                  onClick={() => set({ floor: f.id, room: undefined })}
                  className={`rounded-full border-2 border-[var(--line-strong)] px-3.5 py-1.5 text-sm font-bold shadow-[0_2px_0_var(--shadow-ink)] ${f.id === floor?.id ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]" : "bg-[var(--card)]"}`}
                >
                  {f.name}
                  <span className="ml-1.5 text-xs opacity-80">
                    {f.rooms.filter((r) => r.roomId).length}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div
            role="group"
            aria-label="View"
            className="ml-auto flex overflow-hidden rounded-full border-2 border-[var(--line-strong)] bg-[var(--card)] shadow-[0_2px_0_var(--shadow-ink)]"
          >
            {(
              [
                ["house", "House", LayoutGrid],
                ...(layout.floors.length > 1
                  ? ([["exploded", "Exploded", Layers]] as const)
                  : []),
                ["list", "List", List],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => set({ view: v as View })}
                className={`flex items-center gap-1.5 px-3 py-2 text-sm font-bold sm:py-1.5 ${view === v ? "bg-[var(--sea-ink)] text-[var(--bg-base)]" : ""}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {empty ? (
          <div className="island-shell rounded-[1.4rem] px-6 py-12 text-center">
            <h2 className="font-serif text-2xl font-bold">
              Let's build your house
            </h2>
            <p className="mx-auto mt-2 max-w-md text-[var(--sea-ink-soft)]">
              Add the rooms you have — kitchen, bedrooms, garage — and Homefolio
              will lay them out as a little cutaway you can click into.
            </p>
            <Link
              to="/rooms"
              search={{ add: true }}
              className="btn-primary mt-6 px-5 py-2.5"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add your rooms
            </Link>
          </div>
        ) : view === "list" ? (
          <RoomList
            layout={layout}
            thingCounts={thingCounts}
            badges={badges}
            activeRoomId={selected}
            onSelectRoom={select}
          />
        ) : (
          <div className="relative rounded-[1.4rem]">
            <IsoHouse
              floors={
                view === "exploded" ? layout.floors : floor ? [floor] : []
              }
              exploded={view === "exploded"}
              itemsByRoom={props}
              badges={badges}
              activeRoomId={selected}
              onSelectRoom={select}
              maxHeight={view === "exploded" ? "78vh" : "66vh"}
              ariaLabel="House cutaway"
              labels={view === "exploded" ? "compact" : "auto"}
            />
            <p className="mt-2 text-center text-sm font-semibold text-[var(--sea-ink-soft)]">
              <span className="hidden sm:inline">
                Click a room to open it · arrow keys move between rooms ·{" "}
              </span>
              <span className="sm:hidden">Tap a room to peek inside · </span>
              <button
                type="button"
                className="underline"
                onClick={() => set({ view: "list" })}
              >
                list view
              </button>
            </p>
          </div>
        )}

        {!empty &&
          (layout.source === "auto" ||
            layout.unplaced.length > 0 ||
            layout.yard.length > 0) &&
          view !== "list" && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] px-3 py-2.5 text-sm">
              {layout.source === "auto" && (
                <>
                  <span className="text-[var(--sea-ink-soft)]">
                    Arranged automatically from your room list.
                  </span>
                  <button
                    type="button"
                    onClick={arrange}
                    disabled={arranging}
                    className="btn-secondary px-3 py-1 text-[0.8rem]"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {arranging ? "Saving…" : "Save & edit layout"}
                  </button>
                </>
              )}
              {layout.unplaced.length > 0 && (
                <>
                  <span className="font-bold">Not placed yet:</span>
                  {layout.unplaced.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => set({ room: r.id, view: "list" })}
                      className="badge"
                    >
                      {r.name}
                    </button>
                  ))}
                  <Link to="/blueprint" className="text-sm font-bold">
                    Place them →
                  </Link>
                </>
              )}
              {layout.yard.length > 0 && (
                <>
                  <span className="font-bold">Yard:</span>
                  {layout.yard.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => select(r.id)}
                      className="badge"
                    >
                      {r.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}

        {selected && (
          <RoomDetail
            house={house}
            roomId={selected}
            floorName={selectedFloorName}
            now={now}
            onClose={close}
            onDone={done}
          />
        )}
      </section>
    </main>
  );
}
