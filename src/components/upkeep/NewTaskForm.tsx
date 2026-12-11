import { useId, useState } from "react";
import { TASK_PRESETS, describeInterval } from "@/lib/maintenance-schedule";

const INTERVALS = [7, 14, 30, 60, 90, 180, 365, 730];

export interface NewTaskValues {
  title: string;
  intervalDays: number;
  firstDueAt: string;
  target: string; // "" | "room:<id>" | "system:<id>" | "item:<id>"
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Create a recurring task. Presets fill title + interval in one tap; the
 * target picker is optional (fixed when used from a room page).
 */
export function NewTaskForm({
  targets,
  fixedTarget,
  suggestFor,
  onSubmit,
  onCancel,
}: {
  targets?: Array<{
    group: string;
    options: Array<{ value: string; label: string }>;
  }>;
  fixedTarget?: { value: string; label: string };
  /** Text used to sort presets by relevance (room/system name). */
  suggestFor?: string;
  onSubmit: (v: NewTaskValues) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [title, setTitle] = useState("");
  const [interval, setInterval] = useState(90);
  const [custom, setCustom] = useState(false);
  const [firstDueAt, setFirstDueAt] = useState(today());
  const [target, setTarget] = useState(fixedTarget?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const presets = [...TASK_PRESETS].sort((a, b) => {
    const s = suggestFor ?? "";
    return Number(!!b.match?.test(s)) - Number(!!a.match?.test(s));
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Give the task a name");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        intervalDays: interval,
        firstDueAt,
        target,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the task");
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4"
      aria-labelledby={`${id}-h`}
    >
      <h3 id={`${id}-h`} className="font-serif text-2xl font-bold">
        New reminder{fixedTarget ? ` · ${fixedTarget.label}` : ""}
      </h3>
      <div>
        <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.1em] text-[var(--sea-ink-soft)]">
          Popular
        </p>
        <div className="flex flex-wrap gap-1.5">
          {presets.slice(0, 6).map((p) => (
            <button
              key={p.title}
              type="button"
              onClick={() => {
                setTitle(p.title);
                setInterval(p.intervalDays);
                setCustom(!INTERVALS.includes(p.intervalDays));
              }}
              aria-pressed={title === p.title}
              className={`badge ${title === p.title ? "!bg-[var(--butter)] !text-[#2b2520]" : ""}`}
            >
              {p.title}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-t`} className="mb-1 block text-sm font-bold">
          What needs doing?
        </label>
        <input
          id={`${id}-t`}
          className="input-field w-full px-3 py-2"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Replace furnace filter"
          maxLength={120}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-i`} className="mb-1 block text-sm font-bold">
            How often?
          </label>
          {custom ? (
            <div className="flex items-center gap-2">
              <input
                id={`${id}-i`}
                type="number"
                min={1}
                max={3650}
                className="input-field w-24 px-3 py-2"
                value={interval}
                onChange={(e) =>
                  setInterval(Math.max(1, parseInt(e.target.value || "1", 10)))
                }
              />
              <span className="text-sm">days</span>
            </div>
          ) : (
            <select
              id={`${id}-i`}
              className="input-field w-full px-3 py-2"
              value={interval}
              onChange={(e) =>
                e.target.value === "custom"
                  ? setCustom(true)
                  : setInterval(parseInt(e.target.value, 10))
              }
            >
              {INTERVALS.map((d) => (
                <option key={d} value={d}>
                  {describeInterval(d)}
                </option>
              ))}
              <option value="custom">Custom…</option>
            </select>
          )}
        </div>
        <div>
          <label htmlFor={`${id}-d`} className="mb-1 block text-sm font-bold">
            First due
          </label>
          <input
            id={`${id}-d`}
            type="date"
            className="input-field w-full px-3 py-2"
            value={firstDueAt}
            onChange={(e) => setFirstDueAt(e.target.value)}
            required
          />
        </div>
      </div>
      {!fixedTarget && targets && (
        <div>
          <label htmlFor={`${id}-g`} className="mb-1 block text-sm font-bold">
            Where does it live?{" "}
            <span className="font-normal text-[var(--sea-ink-soft)]">
              (optional)
            </span>
          </label>
          <select
            id={`${id}-g`}
            className="input-field w-full px-3 py-2"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">The whole house</option>
            {targets.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl border-2 border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]"
        >
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="btn-primary px-5 py-2">
          {busy ? "Saving…" : "Add reminder"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="btn-secondary px-5 py-2"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function parseTarget(target: string): {
  entityType: "room" | "system" | "item" | null;
  entityId: string | null;
} {
  const [t, idv] = target.split(":");
  if ((t === "room" || t === "system" || t === "item") && idv)
    return { entityType: t, entityId: idv };
  return { entityType: null, entityId: null };
}
