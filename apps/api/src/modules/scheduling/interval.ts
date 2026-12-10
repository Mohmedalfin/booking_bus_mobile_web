import { assertInterval, type Interval } from "../../common/wib-time.js";

const MINUTE_MS = 60 * 1000;

export const BLOCKING_SLOT_STATES = ["HOLD", "ALLOCATED", "BLOCKED"] as const;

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

/** A HOLD whose deadline has passed no longer blocks reads or new writers (BR-SCH-05). */
export function isSlotBlocking(
  slot: { state: string; holdExpiresAt?: Date | null },
  now: Date,
): boolean {
  if (slot.state === "HOLD") {
    return !!slot.holdExpiresAt && slot.holdExpiresAt.getTime() > now.getTime();
  }
  return slot.state === "ALLOCATED" || slot.state === "BLOCKED";
}
