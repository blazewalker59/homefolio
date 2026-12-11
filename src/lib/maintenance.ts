/**
 * Maintenance module — CRUD for recurring maintenance tasks.
 *
 * Completing a task rolls its schedule forward and writes a "maintenance"
 * entry to the activity log (linked to the same room/system/item), so the log
 * stays the single history of what happened in the house.
 */

import { and, asc, eq } from "drizzle-orm";
import type { EntityType } from "@/lib/activity-types";
import { getDb } from "@/db/client";
import { activities, maintenanceTasks } from "@/db/schema";
import {
  initialDueAt,
  nextDueAfter,
  validateIntervalDays,
} from "@/lib/maintenance-schedule";

export type TaskEntityType = EntityType;

export async function listTasks(homeId: string) {
  const db = await getDb();
  return db
    .select()
    .from(maintenanceTasks)
    .where(eq(maintenanceTasks.homeId, homeId))
    .orderBy(asc(maintenanceTasks.nextDueAt));
}

export async function getTask(taskId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(maintenanceTasks)
    .where(eq(maintenanceTasks.id, taskId));
  return row;
}

export async function createTask(params: {
  homeId: string;
  title: string;
  intervalDays: number;
  entityType?: TaskEntityType | null;
  entityId?: string | null;
  lastDoneAt?: Date | null;
  firstDueAt?: Date | null;
  notes?: string | null;
  now?: Date;
}) {
  const title = params.title.trim();
  if (!title) throw new Error("Task title is required");
  if (!!params.entityType !== !!params.entityId) {
    throw new Error("entityType and entityId must be provided together");
  }
  const now = params.now ?? new Date();
  const db = await getDb();
  const [created] = await db
    .insert(maintenanceTasks)
    .values({
      homeId: params.homeId,
      title,
      intervalDays: validateIntervalDays(params.intervalDays),
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
      lastDoneAt: params.lastDoneAt ?? null,
      nextDueAt: initialDueAt({
        now,
        intervalDays: params.intervalDays,
        lastDoneAt: params.lastDoneAt,
        firstDueAt: params.firstDueAt,
      }),
      notes: params.notes ?? null,
    })
    .returning();
  return created;
}

export async function updateTask(
  taskId: string,
  updates: {
    title?: string;
    intervalDays?: number;
    nextDueAt?: Date;
    notes?: string | null;
  },
) {
  const values: Partial<typeof maintenanceTasks.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (updates.title !== undefined) {
    const t = updates.title.trim();
    if (!t) throw new Error("Task title is required");
    values.title = t;
  }
  if (updates.intervalDays !== undefined)
    values.intervalDays = validateIntervalDays(updates.intervalDays);
  if (updates.nextDueAt !== undefined) values.nextDueAt = updates.nextDueAt;
  if (updates.notes !== undefined) values.notes = updates.notes;
  const db = await getDb();
  const [row] = await db
    .update(maintenanceTasks)
    .set(values)
    .where(eq(maintenanceTasks.id, taskId))
    .returning();
  return row;
}

export async function deleteTask(taskId: string) {
  const db = await getDb();
  await db.delete(maintenanceTasks).where(eq(maintenanceTasks.id, taskId));
}

/**
 * Mark a task done: roll the schedule forward and log a maintenance activity.
 * Scoped by homeId so a stray id can never touch another home's task.
 */
export async function completeTask(params: {
  homeId: string;
  taskId: string;
  userId: string;
  doneAt?: Date;
  notes?: string;
}) {
  const db = await getDb();
  const [task] = await db
    .select()
    .from(maintenanceTasks)
    .where(
      and(
        eq(maintenanceTasks.id, params.taskId),
        eq(maintenanceTasks.homeId, params.homeId),
      ),
    );
  if (!task) throw new Error("Task not found or access denied");

  const doneAt = params.doneAt ?? new Date();
  // One D1 batch = one implicit transaction: the schedule never moves forward
  // without its log entry (or vice versa).
  const [[updated], [activity]] = await db.batch([
    db
      .update(maintenanceTasks)
      .set({
        lastDoneAt: doneAt,
        nextDueAt: nextDueAfter(doneAt, task.intervalDays),
        updatedAt: new Date(),
      })
      .where(eq(maintenanceTasks.id, task.id))
      .returning(),
    db
      .insert(activities)
      .values({
        homeId: params.homeId,
        type: "maintenance",
        timestamp: doneAt,
        description: task.title,
        entityType: task.entityType,
        entityId: task.entityId,
        notes: params.notes ?? null,
        createdBy: params.userId,
      })
      .returning(),
  ]);

  return { task: updated, activity };
}
