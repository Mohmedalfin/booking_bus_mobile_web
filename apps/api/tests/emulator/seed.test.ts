import { afterAll, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../../src/db/collections.js";
import { seedEmulatorData } from "../../scripts/seed-emulator.js";
import { PROJECT_ID, openTestDatabase } from "./helpers.js";

const db = openTestDatabase();
afterAll(() => db.close());

const snapshotOf = async () => {
  const result: Record<string, unknown> = {};
  for (const name of [
    COLLECTIONS.buses,
    COLLECTIONS.categories,
    COLLECTIONS.packages,
    COLLECTIONS.tariffs,
    COLLECTIONS.policyVersions,
  ]) {
    for (const doc of (await db.firestore.collection(name).get()).docs) {
      if (doc.id.startsWith("seed-") || doc.id.startsWith("test-policy"))
        result[doc.ref.path] = doc.data();
    }
  }
  return result;
};

describe("DB-AC-01/03: reproducible, idempotent seed", () => {
  it("seeding twice produces identical documents", async () => {
    const counts = await seedEmulatorData(db.firestore, PROJECT_ID);
    const first = await snapshotOf();
    await seedEmulatorData(db.firestore, PROJECT_ID);
    expect(await snapshotOf()).toEqual(first);
    expect(counts).toEqual({
      buses: 3,
      categories: 2,
      packages: 2,
      tariffs: 6,
    });
    expect(
      (await db.firestore.doc("scheduleGuards/seed-bus-01").get()).get(
        "version",
      ),
    ).toBe(1);
  });
  it("refuses a non-demo project", async () => {
    await expect(
      seedEmulatorData(db.firestore, "mahendra-booking-dev"),
    ).rejects.toThrow(/emulator/);
  });
});
