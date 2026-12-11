/**
 * Client-side derivations from the house model (pure): layout, props per room,
 * due badges per room. Shared by the home screen, room page and Upkeep.
 */

import type { HouseLayout } from "@/lib/iso/layout";
import type { PropInput } from "@/lib/iso/props";
import type { DueStatus } from "@/lib/maintenance-schedule";
import { buildHouseLayout } from "@/lib/iso/layout";
import {
  compareDue,
  dueStatus,
  needsAttention,
} from "@/lib/maintenance-schedule";

export interface HouseInput {
  rooms: Array<{
    id: string;
    name: string;
    category: string;
    sortOrder: number;
  }>;
  floors: Array<{ id: string; name: string; sortOrder: number }>;
  shapes: Array<{
    id: string;
    floorId: string;
    roomId: string | null;
    points: Array<{ x: number; y: number }>;
    label: string | null;
  }>;
  items: Array<{
    id: string;
    name: string;
    roomId: string | null;
    templateCategory: string | null;
  }>;
  tasks: Array<{ id: string; roomId: string | null; nextDueAt: Date }>;
}

export function layoutFor(house: HouseInput): HouseLayout {
  return buildHouseLayout(house);
}

export function itemsByRoom(house: HouseInput): Map<string, Array<PropInput>> {
  const m = new Map<string, Array<PropInput>>();
  for (const i of house.items) {
    if (!i.roomId) continue;
    const list = m.get(i.roomId) ?? [];
    list.push({ id: i.id, name: i.name, templateCategory: i.templateCategory });
    m.set(i.roomId, list);
  }
  return m;
}

const RANK: Record<DueStatus, number> = {
  overdue: 3,
  "due-today": 2,
  soon: 1,
  later: 0,
};

/** Per room: how many tasks need attention and the most urgent status. */
export function roomBadges(
  tasks: HouseInput["tasks"],
  now: Date,
): Map<string, { count: number; status: DueStatus }> {
  const m = new Map<string, { count: number; status: DueStatus }>();
  for (const t of tasks) {
    if (!t.roomId || !needsAttention(t.nextDueAt, now)) continue;
    const s = dueStatus(t.nextDueAt, now);
    const cur = m.get(t.roomId);
    if (!cur) m.set(t.roomId, { count: 1, status: s });
    else
      m.set(t.roomId, {
        count: cur.count + 1,
        status: RANK[s] > RANK[cur.status] ? s : cur.status,
      });
  }
  return m;
}

export function attentionTasks<T extends { nextDueAt: Date }>(
  tasks: Array<T>,
  now: Date,
): Array<T> {
  return tasks.filter((t) => needsAttention(t.nextDueAt, now)).sort(compareDue);
}
