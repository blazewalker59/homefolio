import { describe, expect, it } from "vitest";
import {
  SOON_DAYS,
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

describe("maintenance schedule", () => {
  it("rolls the next due date forward by the interval from the day it was done", () => {
    expect(nextDueAfter(d("2026-12-10T19:45:00Z"), 90).toISOString()).toBe(
      "2027-03-10T00:00:00.000Z",
    );
  });

  it("is independent of the time of day it was marked done", () => {
    expect(nextDueAfter(d("2026-12-10T00:00:01Z"), 7)).toEqual(
      nextDueAfter(d("2026-12-10T23:59:59Z"), 7),
    );
  });

  it("handles month ends and leap years", () => {
    expect(nextDueAfter(d("2028-02-28T12:00:00Z"), 1).toISOString()).toBe(
      "2028-02-29T00:00:00.000Z",
    );
    expect(nextDueAfter(d("2026-01-31T12:00:00Z"), 30).toISOString()).toBe(
      "2026-03-02T00:00:00.000Z",
    );
  });

  it("validates intervals", () => {
    expect(() => validateIntervalDays(0)).toThrow();
    expect(() => validateIntervalDays(1.5)).toThrow();
    expect(() => validateIntervalDays(4000)).toThrow();
    expect(validateIntervalDays(365)).toBe(365);
  });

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

  it("classifies due status at the boundaries", () => {
    const now = d("2026-12-10T22:00:00Z");
    expect(dueStatus(d("2026-12-09T00:00:00Z"), now)).toBe("overdue");
    expect(dueStatus(d("2026-12-10T00:00:00Z"), now)).toBe("due-today");
    expect(dueStatus(d("2026-12-11T00:00:00Z"), now)).toBe("soon");
    expect(
      dueStatus(
        new Date(startOfUtcDay(now).getTime() + SOON_DAYS * 86_400_000),
        now,
      ),
    ).toBe("soon");
    expect(
      dueStatus(
        new Date(startOfUtcDay(now).getTime() + (SOON_DAYS + 1) * 86_400_000),
        now,
      ),
    ).toBe("later");
    expect(needsAttention(d("2027-06-01T00:00:00Z"), now)).toBe(false);
    expect(daysUntil(d("2026-12-04T00:00:00Z"), now)).toBe(-6);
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
