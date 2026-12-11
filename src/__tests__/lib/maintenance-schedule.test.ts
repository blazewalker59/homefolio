import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import {
  DAY_MS,
  SOON_DAYS,
  compareDue,
  daysUntil,
  describeDue,
  describeInterval,
  dueStatus,
  initialDueAt,
  needsAttention,
  nextDueAfter,
  startOfUtcDay,
  validateIntervalDays,
} from "@/lib/maintenance-schedule";
import { roomBadges } from "@/lib/house-view";

const d = (s: string) => new Date(s);

/** 2026-01-01 .. 2028-12-31 (leap day and every DST change in it), any time of day. */
const BASE_DAY = Date.UTC(2026, 0, 1) / DAY_MS;
const dayGen = gen.int({ min: 0, max: 3 * 366 });
const timeOfDayGen = gen.frequency([
  [1, gen.constantFrom(0, DAY_MS - 1)],
  [3, gen.int({ min: 0, max: DAY_MS - 1 })],
]);
const instantGen = gen
  .tuple(dayGen, timeOfDayGen)
  .map(([day, t]) => new Date((BASE_DAY + day) * DAY_MS + t));
const intervalGen = gen.frequency([
  [3, gen.int({ min: 1, max: 31 })],
  [1, gen.int({ min: 1, max: 400 })],
]);

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

describe("maintenance schedule", () => {
  propTest(
    "nextDueAfter is exactly n UTC days after the UTC day it was done",
    property(instantGen, intervalGen, timeOfDayGen, (doneAt, n, t, cx) => {
      cx.collect(n === 1 ? "daily" : n <= 31 ? "<= month" : "longer");
      const next = nextDueAfter(doneAt, n);
      expect(next.getTime() % DAY_MS, "lands on UTC midnight").toBe(0);
      expect(
        next.getTime() - startOfUtcDay(doneAt).getTime(),
        "n whole days after the day it was done",
      ).toBe(n * DAY_MS);
      const sameDay = new Date(startOfUtcDay(doneAt).getTime() + t);
      expect(nextDueAfter(sameDay, n), "time of day doesn't matter").toEqual(
        next,
      );
    }),
  );

  propTest(
    "daysUntil(nextDueAfter(now, n), now) === n",
    property(instantGen, intervalGen, (now, n, cx) => {
      cx.collect(now.getUTCHours() < 12 ? "morning" : "afternoon");
      expect(daysUntil(nextDueAfter(now, n), now), "round-trip").toBe(n);
    }),
  );

  propTest(
    "dueStatus and needsAttention partition by daysUntil",
    property(
      instantGen,
      gen.int({ min: -20, max: SOON_DAYS + 20 }),
      timeOfDayGen,
      (now, offset, t, cx) => {
        const due = new Date(
          startOfUtcDay(now).getTime() + offset * DAY_MS + t,
        );
        const days = daysUntil(due, now);
        expect(days, "whole UTC days").toBe(offset);
        const expected =
          days < 0
            ? "overdue"
            : days === 0
              ? "due-today"
              : days <= SOON_DAYS
                ? "soon"
                : "later";
        cx.collect(expected);
        expect(dueStatus(due, now), "status").toBe(expected);
        expect(needsAttention(due, now), "needs attention").toBe(
          expected !== "later",
        );
      },
    ),
  );

  propTest(
    "compareDue is a total order consistent with daysUntil",
    property(instantGen, instantGen, instantGen, (a, b, c, cx) => {
      const [ta, tb, tc] = [a, b, c].map((x) => ({ nextDueAt: x }));
      cx.collect(a.getTime() === b.getTime() ? "tie" : "distinct");
      expect(compareDue(ta, ta), "reflexive").toBe(0);
      expect(sign(compareDue(ta, tb)), "antisymmetric").toBe(
        -sign(compareDue(tb, ta)),
      );
      if (compareDue(ta, tb) <= 0 && compareDue(tb, tc) <= 0)
        expect(compareDue(ta, tc) <= 0, "transitive").toBe(true);
      if (compareDue(ta, tb) < 0)
        expect(
          daysUntil(a, c) <= daysUntil(b, c),
          "earlier due is never fewer days away",
        ).toBe(true);
    }),
  );

  propTest(
    "validateIntervalDays accepts exactly the whole numbers 1..3650",
    property(
      gen.oneOf(
        gen.int({ min: -2, max: 12 }),
        gen.int({ min: 3640, max: 3660 }),
        gen.float64({ min: -5, max: 3660 }),
      ),
      (n, cx) => {
        const valid = Number.isInteger(n) && n >= 1 && n <= 3650;
        cx.collect(valid ? "valid" : "rejected");
        if (valid) expect(validateIntervalDays(n), "returns it").toBe(n);
        else expect(() => validateIntervalDays(n), "throws").toThrow();
      },
    ),
  );

  it("picks the initial due date: explicit > last done + interval > today", () => {
    const now = d("2026-12-10T15:00:00Z");
    expect(initialDueAt({ now, intervalDays: 30 })).toEqual(startOfUtcDay(now));
    expect(
      initialDueAt({
        now,
        intervalDays: 30,
        lastDoneAt: d("2026-12-01T00:00:00Z"),
      }).toISOString(),
    ).toBe("2026-12-31T00:00:00.000Z");
    expect(
      initialDueAt({
        now,
        intervalDays: 30,
        lastDoneAt: d("2026-12-01T00:00:00Z"),
        firstDueAt: d("2027-01-05T00:00:00Z"),
      }).toISOString(),
    ).toBe("2027-01-05T00:00:00.000Z");
  });

  it("describes due dates and intervals in plain words", () => {
    const now = d("2026-12-10T10:00:00Z");
    expect(describeDue(d("2026-12-04T00:00:00Z"), now)).toBe("6 days late");
    expect(describeDue(d("2026-12-09T00:00:00Z"), now)).toBe("1 day late");
    expect(describeDue(d("2026-12-10T00:00:00Z"), now)).toBe("due today");
    expect(describeDue(d("2026-12-11T00:00:00Z"), now)).toBe("tomorrow");
    expect(describeDue(d("2026-12-14T00:00:00Z"), now)).toBe("in 4 days");
    expect(describeDue(d("2027-02-01T00:00:00Z"), now)).toBe("Feb 1, 2027");
    expect(describeInterval(90)).toBe("Every 3 months");
    expect(describeInterval(30)).toBe("Every month");
    expect(describeInterval(365)).toBe("Every year");
    expect(describeInterval(14)).toBe("Every 2 weeks");
    expect(describeInterval(10)).toBe("Every 10 days");
  });

  it("rolls tasks up into per-room badges with the most urgent status", () => {
    const now = d("2026-12-10T10:00:00Z");
    const badges = roomBadges(
      [
        { id: "1", roomId: "k", nextDueAt: d("2026-12-14T00:00:00Z") },
        { id: "2", roomId: "k", nextDueAt: d("2026-12-01T00:00:00Z") },
        { id: "3", roomId: "g", nextDueAt: d("2027-08-01T00:00:00Z") },
        { id: "4", roomId: null, nextDueAt: d("2026-12-01T00:00:00Z") },
      ],
      now,
    );
    expect(badges.get("k")).toEqual({ count: 2, status: "overdue" });
    expect(badges.has("g")).toBe(false);
  });
});
