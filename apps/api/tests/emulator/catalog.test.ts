import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionAdmin } from "../../scripts/provision-admin.js";
import {
  COLLECTIONS,
  SUBCOLLECTIONS,
  uniqueKeyDocId,
} from "../../src/db/collections.js";
import { auditRows, bearer, createTestApp, signUp } from "./api-helpers.js";
import {
  guardVersion,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: Record<string, string>;
let customer: Record<string, string>;
// Run-unique tag: emulator data persists between runs and is shared with other suites.
const tag = randomUUID().slice(0, 6).toUpperCase();
const code = (suffix: string) => `T${tag}-${suffix}`;
const slug = (suffix: string) => `t${tag.toLowerCase()}-${suffix}`;

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db);
  const adminAccount = await signUp();
  await provisionAdmin(db.firestore, db.auth, {
    email: adminAccount.email,
    now: new Date(),
  });
  admin = bearer(adminAccount.token);
  const customerAccount = await signUp();
  await request(app)
    .post("/api/v1/auth/bootstrap")
    .set(bearer(customerAccount.token))
    .send({ name: "Pelanggan", phone: "081211112222" });
  customer = bearer(customerAccount.token);
});
afterAll(async () => db.close());

const busBody = (suffix: string, over: Record<string, unknown> = {}) => ({
  code: code(suffix),
  name: `Mahendra ${suffix}`,
  type: "Big Bus",
  capacity: 45,
  facilities: ["AC", "Toilet"],
  isPublished: true,
  ...over,
});
const createBus = async (
  suffix: string,
  over: Record<string, unknown> = {},
) => {
  const response = await request(app)
    .post("/api/v1/admin/buses")
    .set(admin)
    .send(busBody(suffix, over));
  expect(response.status).toBe(201);
  return response.body.data as { id: string; version: number; code: string };
};
const createCategory = async (suffix: string, isPublished = true) => {
  const response = await request(app)
    .post("/api/v1/admin/categories")
    .set(admin)
    .send({
      name: `Kategori ${suffix}`,
      slug: slug(suffix),
      isPublished,
      sortOrder: 1,
    });
  expect(response.status).toBe(201);
  return response.body.data as { id: string; version: number };
};
const createPackage = async (
  suffix: string,
  categoryId: string,
  isPublished = true,
) => {
  const response = await request(app)
    .post("/api/v1/admin/packages")
    .set(admin)
    .send({
      categoryId,
      name: `Paket ${tag} ${suffix}`,
      slug: slug(`pkg-${suffix}`),
      description: "Deskripsi paket uji",
      routeScope: "Semarang – Yogyakarta PP",
      inclusions: ["Driver", "BBM"],
      isPublished,
    });
  expect(response.status).toBe(201);
  return response.body.data as { id: string; version: number };
};
const putTariff = (
  packageId: string,
  busId: string,
  body: Record<string, unknown>,
) =>
  request(app)
    .put(`/api/v1/admin/packages/${packageId}/tariffs/${busId}`)
    .set(admin)
    .send(body);

describe("AC-02 access control", () => {
  it.each([
    ["get", "/api/v1/admin/buses"],
    ["post", "/api/v1/admin/categories"],
    ["get", "/api/v1/admin/booking-policy"],
  ] as const)("forbids customers: %s %s", async (method, path) => {
    const response = await request(app)[method](path).set(customer).send({});
    expect(response.status).toBe(403);
  });

  it("requires a token for admin routes but not for the public catalog", async () => {
    expect((await request(app).get("/api/v1/admin/buses")).status).toBe(401);
    expect((await request(app).get("/api/v1/buses")).status).toBe(200);
    expect((await request(app).get("/api/v1/categories")).status).toBe(200);
  });
});

describe("AC-M03-01/03 fleet master", () => {
  it("creates a bus with its schedule guard, unique code claim and audit", async () => {
    const bus = await createBus("A", { plateNumber: "h 1234 ab" });
    expect(bus).toMatchObject({
      code: code("A"),
      plateNumber: "H1234AB",
      operationalStatus: "ACTIVE",
      version: 1,
    });
    expect(await guardVersion(db, bus.id)).toBe(1);
    const claim = await db.firestore
      .collection(COLLECTIONS.uniqueKeys)
      .doc(uniqueKeyDocId("busCode", code("A")))
      .get();
    expect(claim.get("ownerPath")).toBe(`buses/${bus.id}`);
    expect((await auditRows(db, bus.id)).map((r) => r.action)).toEqual([
      "bus.create",
    ]);
  });

  it("rejects duplicate code (case-insensitive) and plate; concurrent creates yield one bus", async () => {
    await createBus("DUP", {
      plateNumber: `K${tag.replace(/[^0-9A-Z]/g, "")}`,
    });
    const sameCode = await request(app)
      .post("/api/v1/admin/buses")
      .set(admin)
      .send(busBody("dup".toUpperCase(), { code: code("dup").toLowerCase() }));
    expect(sameCode.status).toBe(409);
    expect(sameCode.body.error.code).toBe("DUPLICATE_KEY");
    const samePlate = await request(app)
      .post("/api/v1/admin/buses")
      .set(admin)
      .send(
        busBody("DUP2", { plateNumber: `K${tag.replace(/[^0-9A-Z]/g, "")}` }),
      );
    expect(samePlate.status).toBe(409);

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post("/api/v1/admin/buses")
          .set(admin)
          .send(busBody("RACE")),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
  });

  it.each([
    ["unknown field", { id: "x" }],
    ["zero capacity", { capacity: 0 }],
    ["duplicate facility", { facilities: ["AC", "ac"] }],
    ["bad status", { operationalStatus: "MAINTENANCE" }],
  ])("rejects %s with 422", async (_label, over) => {
    const response = await request(app)
      .post("/api/v1/admin/buses")
      .set(admin)
      .send(busBody(`V${randomUUID().slice(0, 4)}`, over));
    expect(response.status).toBe(422);
  });

  it("updates with expectedVersion, swaps the code claim and bumps the guard only for eligibility", async () => {
    const bus = await createBus("B");
    const rename = await request(app)
      .patch(`/api/v1/admin/buses/${bus.id}`)
      .set(admin)
      .send({ expectedVersion: 1, name: "Nama Baru" });
    expect(rename.body.data.version).toBe(2);
    expect(await guardVersion(db, bus.id)).toBe(1);

    const recode = await request(app)
      .patch(`/api/v1/admin/buses/${bus.id}`)
      .set(admin)
      .send({
        expectedVersion: 2,
        code: code("B2"),
        operationalStatus: "INACTIVE",
      });
    expect(recode.status).toBe(200);
    expect(await guardVersion(db, bus.id)).toBe(2);
    // The old code is free again and the new one is taken.
    await createBus("B");
    expect(
      (
        await request(app)
          .post("/api/v1/admin/buses")
          .set(admin)
          .send(busBody("B2"))
      ).status,
    ).toBe(409);

    const stale = await request(app)
      .patch(`/api/v1/admin/buses/${bus.id}`)
      .set(admin)
      .send({ expectedVersion: 2, name: "X" });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({
      code: "VERSION_CONFLICT",
      details: { currentVersion: 3 },
    });
    const audit = (await auditRows(db, bus.id)).find(
      (r) => r.after?.operationalStatus === "INACTIVE",
    );
    expect(audit?.before).toEqual({
      code: code("B"),
      operationalStatus: "ACTIVE",
    });
  });

  it("AC-M03-04 hides unpublished/INACTIVE buses and the plate number from customers", async () => {
    const visible = await createBus("PUB", {
      plateNumber: `P${tag.replace(/[^0-9A-Z]/g, "")}`,
    });
    const hidden = await createBus("HID", { isPublished: false });
    const inactive = await createBus("INA", { operationalStatus: "INACTIVE" });
    const list = await request(app).get("/api/v1/buses");
    const ids = list.body.data.items.map((b: { id: string }) => b.id);
    expect(ids).toContain(visible.id);
    expect(ids).not.toContain(hidden.id);
    expect(ids).not.toContain(inactive.id);
    const detail = await request(app).get(`/api/v1/buses/${visible.id}`);
    expect(detail.body.data).not.toHaveProperty("plateNumber");
    expect(detail.body.data).not.toHaveProperty("isPublished");
    expect((await request(app).get(`/api/v1/buses/${hidden.id}`)).status).toBe(
      404,
    );
  });
});

describe("AC-M04-01/02/03 catalog and tariffs", () => {
  it("manages categories with unique slugs; public list shows only published", async () => {
    const shown = await createCategory("show");
    const draft = await createCategory("draft", false);
    const dup = await request(app)
      .post("/api/v1/admin/categories")
      .set(admin)
      .send({ name: "Dup", slug: slug("show") });
    expect(dup.status).toBe(409);
    const ids = (
      await request(app).get("/api/v1/categories")
    ).body.data.items.map((c: { id: string }) => c.id);
    expect(ids).toContain(shown.id);
    expect(ids).not.toContain(draft.id);
    const publish = await request(app)
      .patch(`/api/v1/admin/categories/${draft.id}`)
      .set(admin)
      .send({ expectedVersion: 1, isPublished: true });
    expect(publish.body.data).toMatchObject({ isPublished: true, version: 2 });
  });

  it("validates package category and hides packages of unpublished categories", async () => {
    const missing = await request(app)
      .post("/api/v1/admin/packages")
      .set(admin)
      .send({
        categoryId: "no-such-category",
        name: "X",
        slug: slug("x"),
        description: "d",
        routeScope: "r",
      });
    expect(missing.status).toBe(422);
    const open = await createCategory("open");
    const closed = await createCategory("closed", false);
    const pkgOpen = await createPackage("open", open.id);
    const pkgClosed = await createPackage("closed", closed.id);
    const list = await request(app)
      .get("/api/v1/packages")
      .query({ q: `paket ${tag.toLowerCase()}` });
    const ids = list.body.data.items.map((p: { id: string }) => p.id);
    expect(ids).toContain(pkgOpen.id);
    expect(ids).not.toContain(pkgClosed.id);
    expect(
      (await request(app).get(`/api/v1/packages/${pkgClosed.id}`)).status,
    ).toBe(404);
  });

  it("versions tariffs, keeps history immutable and derives the starting price", async () => {
    const category = await createCategory("tariff");
    const pkg = await createPackage("tariff", category.id);
    const busA = await createBus("TA");
    const busB = await createBus("TB");
    const fees = [
      {
        feeId: "toll",
        name: "Tol",
        amount: "100000",
        basis: "PER_TRIP",
        mandatory: true,
      },
    ];

    const created = await putTariff(pkg.id, busA.id, {
      expectedVersion: null,
      dailyRate: "500000",
      fees,
      isActive: true,
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      id: `${pkg.id}_${busA.id}`,
      dailyRate: "500000",
      version: 1,
    });
    expect(created.body.data.fees[0].amount).toBe("100000");
    await putTariff(pkg.id, busB.id, {
      expectedVersion: null,
      dailyRate: "450000",
      fees: [],
      isActive: true,
    });

    const updated = await putTariff(pkg.id, busA.id, {
      expectedVersion: 1,
      dailyRate: "550000",
      fees,
      isActive: true,
    });
    expect(updated.body.data.version).toBe(2);
    expect(
      (
        await putTariff(pkg.id, busA.id, {
          expectedVersion: 1,
          dailyRate: "1",
          fees,
          isActive: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await putTariff(pkg.id, busA.id, {
          expectedVersion: null,
          dailyRate: "1",
          fees,
          isActive: true,
        })
      ).status,
    ).toBe(409);

    const history = await request(app)
      .get(`/api/v1/admin/packages/${pkg.id}/tariffs/${busA.id}/versions`)
      .set(admin);
    expect(
      history.body.data.items.map(
        (v: { version: number; dailyRate: string }) => [v.version, v.dailyRate],
      ),
    ).toEqual([
      [2, "550000"],
      [1, "500000"],
    ]);
    const v1 = await db.firestore
      .doc(
        `${COLLECTIONS.tariffs}/${pkg.id}_${busA.id}/${SUBCOLLECTIONS.tariffVersions}/1`,
      )
      .get();
    expect(v1.get("dailyRate")).toBe(500_000);

    let detail = await request(app)
      .get(`/api/v1/admin/packages/${pkg.id}`)
      .set(admin);
    expect(detail.body.data.startingDailyRate).toBe("450000");
    await putTariff(pkg.id, busB.id, {
      expectedVersion: 1,
      dailyRate: "450000",
      fees: [],
      isActive: false,
    });
    detail = await request(app)
      .get(`/api/v1/admin/packages/${pkg.id}`)
      .set(admin);
    expect(detail.body.data.startingDailyRate).toBe("550000");
    expect(detail.body.data.version).toBe(1);
  });

  it.each([
    ["number amount", { dailyRate: 500000 }],
    ["zero daily rate", { dailyRate: "0" }],
    ["decimal amount", { dailyRate: "500000.50" }],
    [
      "negative fee",
      {
        fees: [
          {
            feeId: "x",
            name: "X",
            amount: "-1",
            basis: "PER_TRIP",
            mandatory: true,
          },
        ],
      },
    ],
    [
      "duplicate fee id",
      {
        fees: [1, 2].map(() => ({
          feeId: "x",
          name: "X",
          amount: "1",
          basis: "PER_TRIP",
          mandatory: true,
        })),
      },
    ],
    [
      "unknown basis",
      {
        fees: [
          {
            feeId: "x",
            name: "X",
            amount: "1",
            basis: "PER_HOUR",
            mandatory: true,
          },
        ],
      },
    ],
  ])("rejects tariff with %s (422)", async (_label, over) => {
    const category = await createCategory(`inv-${randomUUID().slice(0, 4)}`);
    const pkg = await createPackage(
      `inv-${randomUUID().slice(0, 4)}`,
      category.id,
    );
    const bus = await createBus(`I${randomUUID().slice(0, 4).toUpperCase()}`);
    const response = await putTariff(pkg.id, bus.id, {
      expectedVersion: null,
      dailyRate: "500000",
      fees: [],
      isActive: true,
      ...over,
    });
    expect(response.status).toBe(422);
  });

  it("public package detail lists only bookable buses with active tariffs, money as strings", async () => {
    const category = await createCategory("detail");
    const pkg = await createPackage("detail", category.id);
    const ok = await createBus("DOK");
    const inactiveBus = await createBus("DIN", {
      operationalStatus: "INACTIVE",
    });
    const noTariff = await createBus("DNT");
    const inactiveTariff = await createBus("DIT");
    await putTariff(pkg.id, ok.id, {
      expectedVersion: null,
      dailyRate: "600000",
      fees: [],
      isActive: true,
    });
    await putTariff(pkg.id, inactiveBus.id, {
      expectedVersion: null,
      dailyRate: "400000",
      fees: [],
      isActive: true,
    });
    await putTariff(pkg.id, inactiveTariff.id, {
      expectedVersion: null,
      dailyRate: "300000",
      fees: [],
      isActive: false,
    });
    const response = await request(app).get(`/api/v1/packages/${pkg.id}`);
    expect(response.status).toBe(200);
    const options = response.body.data.busOptions as Array<{
      bus: { id: string };
      tariff: { dailyRate: string };
    }>;
    expect(options.map((o) => o.bus.id)).toEqual([ok.id]);
    expect(options[0].tariff.dailyRate).toBe("600000");
    expect(options.map((o) => o.bus.id)).not.toContain(noTariff.id);
    expect(response.body.data).not.toHaveProperty("isPublished");
  });

  it("blocks moving a package to another category once a booking references it", async () => {
    const first = await createCategory("move-a");
    const second = await createCategory("move-b");
    const pkg = await createPackage("move", first.id);
    // Minimal reference marker; full bookings arrive in PH-04.
    await db.firestore
      .collection(COLLECTIONS.bookings)
      .doc(`test-ref-${randomUUID()}`)
      .set({ catalogSnapshot: { packageId: pkg.id } });
    const response = await request(app)
      .patch(`/api/v1/admin/packages/${pkg.id}`)
      .set(admin)
      .send({ expectedVersion: 1, categoryId: second.id });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("RESOURCE_CHANGED");
    const rename = await request(app)
      .patch(`/api/v1/admin/packages/${pkg.id}`)
      .set(admin)
      .send({ expectedVersion: 1, name: `Paket ${tag} moved` });
    expect(rename.status).toBe(200);
  });
});

describe("AD-11 booking policy (values from PO, DEC-05/06)", () => {
  const policyBody = (expectedActivePolicyVersionId: string | null) => ({
    expectedActivePolicyVersionId,
    note: "Uji emulator — bukan policy PO",
    holdMinutes: 60,
    bufferBeforeMinutes: 60,
    bufferAfterMinutes: 60,
    minLeadTimeHours: 24,
    dpRule: { type: "PERCENT", percent: 30, roundingUnit: "1000" },
    balanceDueRule: { hoursBeforeDeparture: 72 },
    cancellationRule: { note: "pending DEC-06" },
  });

  it("creates immutable versions and moves the pointer with a conflict check", async () => {
    const before = await request(app)
      .get("/api/v1/admin/booking-policy")
      .set(admin);
    const activeId = (before.body.data.active?.id ?? null) as string | null;
    const created = await request(app)
      .post("/api/v1/admin/booking-policy/versions")
      .set(admin)
      .send(policyBody(activeId));
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      dayCountingMode: "CALENDAR_WIB",
      dpRule: { roundingUnit: "1000" },
    });
    const stale = await request(app)
      .post("/api/v1/admin/booking-policy/versions")
      .set(admin)
      .send(policyBody(activeId));
    expect(stale.status).toBe(409);
    const after = await request(app)
      .get("/api/v1/admin/booking-policy")
      .set(admin);
    expect(after.body.data.active.id).toBe(created.body.data.id);
    expect(after.body.data.history.map((p: { id: string }) => p.id)).toContain(
      created.body.data.id,
    );
  });

  it.each([
    [
      "percent 100",
      { dpRule: { type: "PERCENT", percent: 100, roundingUnit: "1000" } },
    ],
    ["zero hold", { holdMinutes: 0 }],
    ["day mode override", { dayCountingMode: "HOURS_24" }],
  ])("rejects %s with 422", async (_label, over) => {
    const response = await request(app)
      .post("/api/v1/admin/booking-policy/versions")
      .set(admin)
      .send({ ...policyBody(null), ...over });
    expect(response.status).toBe(422);
  });
});
