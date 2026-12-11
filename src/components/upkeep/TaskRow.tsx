import { useState } from "react";
import { Check } from "lucide-react";
import {
  describeDue,
  describeInterval,
  dueStatus,
} from "@/lib/maintenance-schedule";

export interface TaskRowTask {
  id: string;
  title: string;
  intervalDays: number;
  nextDueAt: Date;
  entityName: string | null;
}

const DOT: Record<string, string> = {
  overdue: "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]",
  "due-today": "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]",
  soon: "bg-[var(--butter)] text-[#2b2520]",
  later: "bg-[var(--sage)] text-[#2b2520]",
};

/**
 * One maintenance task with a "Done" button. Marking done is optimistic-free on
 * purpose: we wait for the server (it also writes the log entry) and show a
 * short "Logged" confirmation.
 */
export function TaskRow({
  task,
  now,
  onDone,
  extra,
  compact = false,
}: {
  task: TaskRowTask;
  now: Date;
  onDone: (taskId: string) => Promise<void>;
  extra?: React.ReactNode;
  compact?: boolean;
}) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const status = dueStatus(task.nextDueAt, now);
  const urgent = status === "overdue" || status === "due-today";

  async function done() {
    setState("busy");
    try {
      await onDone(task.id);
      setState("done");
    } catch (err) {
      setState("idle");
      alert(err instanceof Error ? err.message : "Couldn't mark that done");
    }
  }

  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-2.5 ${urgent ? "border-[var(--danger-border)] bg-[var(--danger-bg)]" : "border-transparent bg-[var(--sand)]"}`}
    >
      <span
        aria-hidden="true"
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[var(--line-strong)] text-sm font-extrabold ${DOT[status]}`}
      >
        {urgent ? "!" : status === "soon" ? "◷" : "✓"}
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[0.95rem] font-bold leading-tight text-[var(--sea-ink)]">
          {task.title}
        </p>
        <p className="truncate text-[0.8rem] text-[var(--sea-ink-soft)]">
          <span
            className={
              urgent ? "font-bold text-[var(--danger-fg)]" : "font-semibold"
            }
          >
            {describeDue(task.nextDueAt, now)}
          </span>
          {[
            task.entityName,
            compact ? null : describeInterval(task.intervalDays),
          ]
            .filter(Boolean)
            .map((s) => ` · ${s}`)
            .join("")}
        </p>
      </div>
      {extra}
      <button
        type="button"
        onClick={done}
        disabled={state !== "idle"}
        className="btn-secondary shrink-0 px-3 py-1 text-[0.8rem]"
        aria-label={`Mark "${task.title}" done`}
      >
        {state === "done" ? (
          <>
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Logged
          </>
        ) : state === "busy" ? (
          "Saving…"
        ) : (
          "Done"
        )}
      </button>
    </li>
  );
}
