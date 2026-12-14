import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../../src/db/collections.js";
import { seedDemo } from "../../scripts/seed-demo.js";
import { openTestDatabase, PROJECT_ID, type TestDatabase } from "./helpers.js";

let db: TestDatabase;
beforeAll(() => {
  db = openTestDatabase();
});
afterAll(async () => db.close());

describe("seed demo", () => {
  it("menulis katalog valid dan idempoten; menolak project non-demo", async () => {
    await seedDemo(db.firestore, PROJECT_ID);
    await seedDemo(db.firestore, PROJECT_ID);
    const packages = await db.firestore
      .collection(COLLECTIONS.packages)
      .where("kategori", "==", "Ziarah")
      .get();
    expect(packages.size).toBeGreaterThanOrEqual(2);
    await expect(seedDemo(db.firestore, "mahendra-prod")).rejects.toThrow(
      /demo/,
    );
  });
});
