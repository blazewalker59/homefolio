/**
 * Server functions for maintenance tasks ("Upkeep").
 *
 * Every call resolves the caller's home first and refuses to touch tasks or
 * link entities that belong to another home.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getHome } from "@/lib/home";
import { requireSessionUser } from "@/lib/auth/session";
import {
  completeTask,
  createTask,
  deleteTask,
  getTask,
  updateTask,
} from "@/lib/maintenance";
import { getRoom } from "@/lib/room";
import { getSystem } from "@/lib/system";
import { getItem } from "@/lib/item";

async function requireHomeAndUser() {
  const user = await requireSessionUser();
  const home = await getHome(user.id);
  if (!home) throw new Error("No home found for this user");
  return { user, home };
}

async function assertEntityInHome(
  homeId: string,
  entityType: "room" | "system" | "item" | null | undefined,
  entityId: string | null | undefined,
) {
  if (!entityType || !entityId) return;
  const row =
    entityType === "room"
      ? await getRoom(entityId)
      : entityType === "system"
        ? await getSystem(entityId)
        : await getItem(entityId);
  if (!row || row.homeId !== homeId) {
    throw new Error("Linked room/system/item not found or access denied");
  }
}

async function requireOwnedTask(homeId: string, taskId: string) {
  const task = await getTask(taskId);
  if (!task || task.homeId !== homeId) {
    throw new Error("Task not found or access denied");
  }
  return task;
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .transform((s) => new Date(`${s}T00:00:00Z`));

const createSchema = z.object({
  title: z.string().trim().min(1, "Give the task a name").max(120),
  intervalDays: z.number().int().min(1).max(3650),
  entityType: z.enum(["room", "system", "item"]).nullable().optional(),
  entityId: z.string().uuid().nullable().optional(),
  firstDueAt: dateString.nullable().optional(),
  lastDoneAt: dateString.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const createMaintenanceTaskFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => createSchema.parse(raw))
  .handler(async ({ data }) => {
    const { home } = await requireHomeAndUser();
    await assertEntityInHome(home.id, data.entityType, data.entityId);
    return createTask({ homeId: home.id, ...data });
  });

const updateSchema = z.object({
  taskId: z.string().uuid(),
  title: z.string().trim().min(1).max(120).optional(),
  intervalDays: z.number().int().min(1).max(3650).optional(),
  nextDueAt: dateString.optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const updateMaintenanceTaskFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => updateSchema.parse(raw))
  .handler(async ({ data }) => {
    const { home } = await requireHomeAndUser();
    await requireOwnedTask(home.id, data.taskId);
    const { taskId, ...updates } = data;
    return updateTask(taskId, updates);
  });

const idSchema = z.object({ taskId: z.string().uuid() });

export const deleteMaintenanceTaskFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    const { home } = await requireHomeAndUser();
    await requireOwnedTask(home.id, data.taskId);
    await deleteTask(data.taskId);
    return { success: true };
  });

const completeSchema = z.object({
  taskId: z.string().uuid(),
  notes: z.string().max(2000).optional(),
});

/** Mark done → reschedule + log a "maintenance" activity. */
export const completeMaintenanceTaskFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => completeSchema.parse(raw))
  .handler(async ({ data }) => {
    const { home, user } = await requireHomeAndUser();
    return completeTask({
      homeId: home.id,
      taskId: data.taskId,
      userId: user.id,
      notes: data.notes,
    });
  });
