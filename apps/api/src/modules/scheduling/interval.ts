import { assertInterval, type Interval } from "../../common/wib-time.js";

const MINUTE_MS = 60 * 1000;

/** BR-SCH-01: occupied interval adds the policy buffer exactly once on each side. */
export function occupiedInterval(
  trip: Interval,
  bufferBeforeMinutes: number,
  bufferAfterMinutes: number,
): Interval {
  assertInterval(trip);
  if (
    !Number.isSafeInteger(bufferBeforeMinutes) ||
    !Number.isSafeInteger(bufferAfterMinutes) ||
    bufferBeforeMinutes < 0 ||
    bufferAfterMinutes < 0
  ) {
    throw new RangeError("Buffer minutes must be non-negative integers");
  }
  return {
    start: new Date(trip.start.getTime() - bufferBeforeMinutes * MINUTE_MS),
    end: new Date(trip.end.getTime() + bufferAfterMinutes * MINUTE_MS),
  };
}

/** Half-open overlap: touching boundaries do not conflict. */
export const overlaps = (a: Interval, b: Interval): boolean =>
  a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();

/**
 * A busDays document blocks the bus when it is a live HOLD, an ALLOCATED booking day
 * or a BLOCKED maintenance day. A HOLD past its deadline no longer blocks reads or
 * new writers (BR-SCH-05); COMPLETED days are history.
 */
export function isDayBlocking(
  day: { state: string; holdExpiresAt?: Date | null },
  now: Date,
): boolean {
  if (day.state === "HOLD") {
    return !!day.holdExpiresAt && day.holdExpiresAt.getTime() > now.getTime();
  }
  return day.state === "ALLOCATED" || day.state === "BLOCKED";
}
