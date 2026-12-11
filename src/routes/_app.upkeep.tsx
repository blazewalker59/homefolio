import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BellPlus, Pencil } from "lucide-react";
import type { HouseTask } from "@/server/house";
import { getHouseFn } from "@/server/house";
import {
  completeMaintenanceTaskFn,
  createMaintenanceTaskFn,
  deleteMaintenanceTaskFn,
  updateMaintenanceTaskFn,
} from "@/server/maintenance";
import { IsoHouse } from "@/components/iso/IsoHouse";
import { TaskRow } from "@/components/upkeep/TaskRow";
import { NewTaskForm, parseTarget } from "@/components/upkeep/NewTaskForm";
import { Modal } from "@/components/Modal";
import { itemsByRoom, layoutFor, roomBadges } from "@/lib/house-view";
import {
  TASK_PRESETS,
  compareDue,
  describeInterval,
  needsAttention,
} from "@/lib/maintenance-schedule";

export const Route = createFileRoute("/_app/upkeep")({
  validateSearch: (s: Record<string, unknown>): { add?: boolean } => ({
    add: s.add === true || s.add === "true" ? true : undefined,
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
  head: () => ({ meta: [{ title: "Upkeep · Homefolio" }] }),
  component: UpkeepPage,
});

function UpkeepPage() {
  const { house } = Route.useLoaderData();
  const { add } = Route.useSearch();
  const navigate = useNavigate({ from: "/upkeep" });
  const router = useRouter();
  const [now] = useState(() => new Date());
  const [editing, setEditing] = useState<HouseTask | null>(null);

  const layout = useMemo(() => layoutFor(house), [house]);
  const props = useMemo(() => itemsByRoom(house), [house]);
  const badges = useMemo(() => roomBadges(house.tasks, now), [house, now]);
  const sorted = [...house.tasks].sort(compareDue);
  const attention = sorted.filter((t) => needsAttention(t.nextDueAt, now));
  const later = sorted.filter((t) => !needsAttention(t.nextDueAt, now));
  const overdue = attention.filter(
    (t) => t.nextDueAt.getTime() < now.getTime() - 86_400_000,
  ).length;

  const targets = [
    {
      group: "Rooms",
      options: house.rooms.map((r) => ({
        value: `room:${r.id}`,
        label: r.name,
      })),
    },
    {
      group: "Systems",
      options: house.systems.map((s) => ({
        value: `system:${s.id}`,
        label: s.name,
      })),
    },
    {
      group: "Things",
      options: house.items.map((i) => ({
        value: `item:${i.id}`,
        label: i.name,
      })),
    },
  ].filter((g) => g.options.length);

  async function done(taskId: string) {
    await completeMaintenanceTaskFn({ data: { taskId } });
    await router.invalidate();
  }
  const openNew = () => navigate({ search: { add: true }, replace: true });
  const closeNew = () => navigate({ search: {}, replace: true });

  const editBtn = (t: HouseTask) => (
    <button
      type="button"
      onClick={() => setEditing(t)}
      aria-label={`Edit "${t.title}"`}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-transparent hover:border-[var(--line-strong)]"
    >
      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );

  return (
    <main className="mx-auto grid max-w-[1400px] gap-6 px-4 pt-5 sm:px-6 lg:grid-cols-[440px_minmax(0,1fr)]">
      <section
        aria-labelledby="upkeep-title"
        className="min-w-0 island-shell flex flex-col gap-5 rounded-[1.4rem] p-5 lg:self-start"
      >
        <div>
          <p className="island-kicker">Upkeep</p>
          <h1
            id="upkeep-title"
            className="mt-1 font-serif text-[2.1rem] font-bold leading-tight"
          >
            What the house needs
          </h1>
          <p className="mt-1 text-sm text-[var(--sea-ink-soft)]">
            {house.tasks.length === 0
              ? "Recurring chores, with reminders that reschedule themselves."
              : `${overdue} overdue · ${attention.length - overdue} in the next two weeks · ${later.length} later`}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="btn-primary self-start px-4 py-2 text-sm"
        >
          <BellPlus className="h-4 w-4" aria-hidden="true" /> New reminder
        </button>

        {house.tasks.length === 0 ? (
          <div>
            <p className="mb-2 text-sm font-bold">Good places to start</p>
            <ul className="flex flex-col gap-2">
              {TASK_PRESETS.slice(0, 5).map((p) => (
                <li
                  key={p.title}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--sand)] px-3 py-2.5"
                >
                  <span>
                    <span className="block font-bold">{p.title}</span>
                    <span className="text-xs text-[var(--sea-ink-soft)]">
                      {describeInterval(p.intervalDays)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn-secondary px-3 py-1 text-[0.8rem]"
                    onClick={async () => {
                      await createMaintenanceTaskFn({
                        data: { title: p.title, intervalDays: p.intervalDays },
                      });
                      await router.invalidate();
                    }}
                  >
                    Add
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <section aria-labelledby="due-h">
              <h2 id="due-h" className="mb-2 font-extrabold">
                Due soon
              </h2>
              {attention.length === 0 ? (
                <p className="rounded-2xl bg-[var(--sand)] px-3 py-3 text-sm text-[var(--sea-ink-soft)]">
                  All caught up. Nice.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {attention.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      now={now}
                      onDone={done}
                      extra={editBtn(t)}
                    />
                  ))}
                </ul>
              )}
            </section>
            {later.length > 0 && (
              <section aria-labelledby="later-h">
                <h2 id="later-h" className="mb-2 font-extrabold">
                  Later
                </h2>
                <ul className="flex flex-col gap-2">
                  {later.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      now={now}
                      onDone={done}
                      extra={editBtn(t)}
                    />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        <p className="text-xs text-[var(--sea-ink-soft)]">
          Marking a task done adds it to the <Link to="/activities">log</Link>{" "}
          and schedules the next one. Email and push reminders are coming next.
        </p>
      </section>

      <section aria-label="Where the chores live" className="min-w-0">
        {layout.floors.length > 0 ? (
          <>
            <IsoHouse
              floors={layout.floors}
              exploded={layout.floors.length > 1}
              itemsByRoom={props}
              badges={badges}
              dimRoom={(id) => !id || !badges.has(id)}
              labels="compact"
              onSelectRoom={(roomId) =>
                navigate({ to: "/home", search: { room: roomId } })
              }
              maxHeight="80vh"
              ariaLabel="Where the chores live"
            />
            <p className="mt-2 text-center text-sm font-semibold text-[var(--sea-ink-soft)]">
              Rooms with nothing due fade back, so you can see where the chores
              live.
            </p>
          </>
        ) : (
          <p className="text-[var(--sea-ink-soft)]">
            Add rooms to see where your chores live.
          </p>
        )}
      </section>

      {add && (
        <Modal label="New reminder" onClose={closeNew}>
          <NewTaskForm
            targets={targets}
            onCancel={closeNew}
            onSubmit={async (v) => {
              const t = parseTarget(v.target);
              await createMaintenanceTaskFn({
                data: {
                  title: v.title,
                  intervalDays: v.intervalDays,
                  firstDueAt: v.firstDueAt,
                  ...t,
                },
              });
              await closeNew();
              await router.invalidate();
            }}
          />
        </Modal>
      )}

      {editing && (
        <EditTaskModal
          task={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await router.invalidate();
          }}
        />
      )}
    </main>
  );
}

function EditTaskModal({
  task,
  onClose,
  onSaved,
}: {
  task: HouseTask;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [interval, setInterval] = useState(task.intervalDays);
  const [due, setDue] = useState(task.nextDueAt.toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateMaintenanceTaskFn({
        data: {
          taskId: task.id,
          title,
          intervalDays: interval,
          nextDueAt: due,
        },
      });
      await onSaved();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Couldn't save");
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete "${task.title}"? Past log entries are kept.`)) return;
    setBusy(true);
    await deleteMaintenanceTaskFn({ data: { taskId: task.id } });
    await onSaved();
  }

  return (
    <Modal label={`Edit ${task.title}`} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <h3 className="font-serif text-2xl font-bold">Edit reminder</h3>
        <div>
          <label htmlFor="et-title" className="mb-1 block text-sm font-bold">
            Task
          </label>
          <input
            id="et-title"
            className="input-field w-full px-3 py-2"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={120}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="et-int" className="mb-1 block text-sm font-bold">
              Every (days)
            </label>
            <input
              id="et-int"
              type="number"
              min={1}
              max={3650}
              className="input-field w-full px-3 py-2"
              value={interval}
              onChange={(e) =>
                setInterval(Math.max(1, parseInt(e.target.value || "1", 10)))
              }
            />
          </div>
          <div>
            <label htmlFor="et-due" className="mb-1 block text-sm font-bold">
              Next due
            </label>
            <input
              id="et-due"
              type="date"
              className="input-field w-full px-3 py-2"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              required
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="btn-primary px-5 py-2"
          >
            Save
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary px-5 py-2"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="ml-auto rounded-full px-3 py-2 text-sm font-bold text-[var(--danger-fg)] hover:bg-[var(--danger-bg)]"
          >
            Delete
          </button>
        </div>
      </form>
    </Modal>
  );
}
