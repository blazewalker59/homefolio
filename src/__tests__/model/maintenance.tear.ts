/**
 * Model test: maintenance tasks on a local D1 (SQLite, real migrations).
 *
 * Drives the real `createTask` / `completeTask` implementations (the bodies of
 * the Upkeep server functions) against a local D1 (SQLite, see ./_d1.ts) with
 * the ./drizzle schema. Time is the test's: every action carries an explicit `now` /
 * `doneAt` taken from a clock that only the `advance` action moves, so runs
 * replay exactly (`--twice`).
 *
 * `concurrency: 2` lets two actions start in the same tick, the shape of a
 * double-tapped "Done" button: two requests that each read the task and then
 * write the rolled-forward schedule.
 *
 * Invariants:
 * - next-due-rule: a completed task is next due exactly `interval` UTC days
 *   after the UTC day it was last done.
 * - double-complete-once: the due date reflects the latest acknowledged
 *   completion once, however many completions landed in the same round.
 * - one-activity-per-completion: every acknowledged completion wrote exactly
 *   one "maintenance" activity row, and nothing else did.
 *
 *   bun run test:model
 *   tear test src/__tests__/model/maintenance.tear.ts --replay <token>
 */

import { asc, eq } from "drizzle-orm";
import { choice, expect, host, test } from "@anomaly/tear/mbt";
import { freshD1 } from "./_d1";
import type { Choice } from "@anomaly/tear/mbt";
import type { Database } from "@/db/client";
import { activities, homes, maintenanceTasks, users } from "@/db/schema";
import { completeTask, createTask } from "@/lib/maintenance";

const DAY_MS = 86_400_000;
const HOME_ID = "home-model";
const USER_ID = "user-model";
/** 2026-03-07 13:00 UTC: a few weeks before the EU/US DST changes. */
const START_MS = Date.UTC(2026, 2, 7, 13, 0, 0);
const MAX_TASKS = 3;

type Act =
  | { op: "create"; title: string; intervalDays: number; nowMs: number }
  | { op: "complete"; title: string; doneAtMs: number }
  | { op: "advance"; hours: number };

type Reply =
  | { op: "created"; title: string }
  | { op: "completed"; title: string; doneAtMs: number };

interface TaskSnap {
  title: string;
  intervalDays: number;
  lastDoneAtMs: number | null;
  nextDueAtMs: number;
  maintenanceActivities: number;
}

interface Snap {
  tasks: Array<TaskSnap>;
  /** Maintenance activities whose description matches no task. */
  strayActivities: number;
}

interface State {
  nowMs: number;
  /** Titles created so far, with their interval. */
  tasks: Array<{ title: string; intervalDays: number }>;
  /** Per title: acknowledged completions and the latest acknowledged doneAt. */
  done: Record<string, { count: number; latestMs: number }>;
}

interface App {
  db: Database;
  ids: Map<string, string>;
  close: () => void;
}

async function snapshot(app: App): Promise<Snap> {
  const rows = await app.db
    .select()
    .from(maintenanceTasks)
    .where(eq(maintenanceTasks.homeId, HOME_ID))
    .orderBy(asc(maintenanceTasks.title));
  const acts = await app.db
    .select({ description: activities.description })
    .from(activities)
    .where(eq(activities.type, "maintenance"));
  const perTitle = new Map<string, number>();
  for (const a of acts)
    perTitle.set(a.description, (perTitle.get(a.description) ?? 0) + 1);
  const titles = new Set(rows.map((r) => r.title));
  return {
    tasks: rows.map((r) => ({
      title: r.title,
      intervalDays: r.intervalDays,
      lastDoneAtMs: r.lastDoneAt ? r.lastDoneAt.getTime() : null,
      nextDueAtMs: r.nextDueAt.getTime(),
      maintenanceActivities: perTitle.get(r.title) ?? 0,
    })),
    strayActivities: acts.filter((a) => !titles.has(a.description)).length,
  };
}

export const upkeep = host<App, Act, Reply | null, Snap>({
  async open() {
    const { db, close } = freshD1();
    await db.insert(users).values({
      id: USER_ID,
      name: "Model Homeowner",
      email: "model@example.test",
      username: USER_ID,
    });
    await db
      .insert(homes)
      .values({ id: HOME_ID, userId: USER_ID, address: "1 Model Way" });
    return { db, ids: new Map(), close };
  },
  close: (app) => app.close(),
  async act(app, a) {
    if (a.op === "create") {
      const row = await createTask({
        homeId: HOME_ID,
        title: a.title,
        intervalDays: a.intervalDays,
        now: new Date(a.nowMs),
      });
      app.ids.set(a.title, row.id);
      return { op: "created", title: a.title };
    }
    if (a.op === "complete") {
      const taskId = app.ids.get(a.title);
      if (!taskId) throw new Error(`no id for ${a.title}`);
      await completeTask({
        homeId: HOME_ID,
        taskId,
        userId: USER_ID,
        doneAt: new Date(a.doneAtMs),
      });
      return { op: "completed", title: a.title, doneAtMs: a.doneAtMs };
    }
    return null;
  },
  observe: snapshot,
});

export default test<Act, State, { upkeep: typeof upkeep }>({
  id: "maintenance-tasks",
  maxSteps: 10,
  concurrency: 2,
  hosts: { upkeep },
  state: () => ({ nowMs: START_MS, tasks: [], done: {} }),
  choices(w): Array<Choice<Act>> {
    const { nowMs, tasks } = w.state;
    const out: Array<Choice<Act>> = [];
    if (tasks.length < MAX_TASKS) {
      const title = `task-${tasks.length}`;
      for (const intervalDays of [1, 7, 30])
        out.push(choice<Act>({ op: "create", title, intervalDays, nowMs }));
    }
    // Weighted so the same task is often completed twice in one round.
    for (const t of tasks)
      out.push(
        choice<Act>({ op: "complete", title: t.title, doneAtMs: nowMs }, 3),
      );
    out.push(choice<Act>({ op: "advance", hours: 7 }));
    out.push(choice<Act>({ op: "advance", hours: 30 }));
    return out;
  },
  act(w, a) {
    if (a.op === "advance") {
      w.state.nowMs += a.hours * 3_600_000;
      return;
    }
    if (a.op === "create") {
      // Two creates in one round draw the same next title; keep the first.
      if (w.state.tasks.some((t) => t.title === a.title)) return;
      w.state.tasks.push({ title: a.title, intervalDays: a.intervalDays });
    }
    w.hosts.upkeep.send(a);
  },
  reply(w, _sent, reply) {
    const r = reply as Reply | null;
    if (r?.op !== "completed") return;
    const d = (w.state.done[r.title] ??= { count: 0, latestMs: 0 });
    d.count += 1;
    d.latestMs = Math.max(d.latestMs, r.doneAtMs);
  },
  check(w) {
    const snap = w.snapshots.upkeep;
    expect(
      snap.tasks.map((t) => t.title),
      "tasks-persisted",
    ).toEqual(w.state.tasks.map((t) => t.title).sort());
    for (const t of snap.tasks) {
      const done = w.state.done[t.title];
      if (t.lastDoneAtMs !== null) {
        const dayStart = Math.floor(t.lastDoneAtMs / DAY_MS) * DAY_MS;
        expect(
          { title: t.title, nextDueAtMs: t.nextDueAtMs },
          "next-due-rule",
        ).toEqual({
          title: t.title,
          nextDueAtMs: dayStart + t.intervalDays * DAY_MS,
        });
      }
      if (done) {
        const dayStart = Math.floor(done.latestMs / DAY_MS) * DAY_MS;
        expect(
          {
            title: t.title,
            lastDoneAtMs: t.lastDoneAtMs,
            nextDueAtMs: t.nextDueAtMs,
          },
          "double-complete-once",
        ).toEqual({
          title: t.title,
          lastDoneAtMs: done.latestMs,
          nextDueAtMs: dayStart + t.intervalDays * DAY_MS,
        });
      }
      expect(
        { title: t.title, activities: t.maintenanceActivities },
        "one-activity-per-completion",
      ).toEqual({ title: t.title, activities: done?.count ?? 0 });
    }
    expect(snap.strayActivities, "one-activity-per-completion").toEqual(0);
  },
});
