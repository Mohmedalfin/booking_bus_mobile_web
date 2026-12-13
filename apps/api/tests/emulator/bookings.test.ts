import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionAdmin } from "../../scripts/provision-admin.js";
import {
  COLLECTIONS,
  invoiceDocId,
  SUBCOLLECTIONS,
  uniqueKeyDocId,
} from "../../src/db/collections.js";
import { auditRows, bearer, createTestApp, signUp } from "./api-helpers.js";
import {
  guardVersion,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

// Controllable server clock: lets tests pass hold deadlines without waiting.
let clock = new Date();
const now = () => clock;
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: Record<string, string>;
let customer: Record<string, string>;
let customerUid: string;
let otherCustomer: Record<string, string>;
let packageId: string;
const tag = randomUUID().slice(0, 6).toUpperCase();
let busSeq = 0;

const HOUR = 3_600_000;
const WIB = 7 * HOUR;
/** WIB wall-clock time `days` after today (WIB), at `hour`:00, as an ISO instant with offset. */
function wibAt(days: number, hour: number) {
  const wibMidnight =
    Math.floor((clock.getTime() + WIB) / (24 * HOUR)) * 24 * HOUR - WIB;
  return new Date(wibMidnight + (days * 24 + hour) * HOUR).toISOString();
}

beforeAll(async () => {
  db = openTestDatabase();
  const { limits } = {
    limits: { windowMs: 60_000, globalMax: 10_000, bootstrapMax: 10_000 },
  };
  app = createTestApp(db, limits, now);
  const adminAccount = await signUp();
  await provisionAdmin(db.firestore, db.auth, {
    email: adminAccount.email,
    now: new Date(),
  });
  admin = bearer(adminAccount.token);
  for (const which of ["main", "other"] as const) {
    const account = await signUp();
    await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send({
        name: `Pelanggan ${which}`,
        phone: "081233334444",
        institution: "SMA Uji",
      });
    if (which === "main") {
      customer = bearer(account.token);
      customerUid = account.uid;
    } else otherCustomer = bearer(account.token);
  }
  // Policy values are TEST data, not PO policy (DEC-05/06 pending).
  const current = await request(app)
    .get("/api/v1/admin/booking-policy")
    .set(admin);
  const policy = await request(app)
    .post("/api/v1/admin/booking-policy/versions")
    .set(admin)
    .send({
      expectedActivePolicyVersionId: current.body.data.active?.id ?? null,
      note: "Uji emulator PH-04 — bukan policy PO",
      holdMinutes: 60,
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
      minLeadTimeHours: 24,
      dpRule: { type: "PERCENT", percent: 30, roundingUnit: "1000" },
      balanceDueRule: { hoursBeforeDeparture: 72 },
      cancellationRule: { note: "pending DEC-06" },
    });
  expect(policy.status).toBe(201);
  const category = await request(app)
    .post("/api/v1/admin/categories")
    .set(admin)
    .send({
      name: "Kategori booking",
      slug: `bk-${tag.toLowerCase()}`,
      isPublished: true,
    });
  const pkg = await request(app)
    .post("/api/v1/admin/packages")
    .set(admin)
    .send({
      categoryId: category.body.data.id,
      name: `Paket booking ${tag}`,
      slug: `bk-pkg-${tag.toLowerCase()}`,
      description: "Paket uji booking",
      routeScope: "Semarang – Yogyakarta PP",
      inclusions: ["Driver", "BBM"],
      isPublished: true,
    });
  packageId = pkg.body.data.id;
});
afterAll(async () => db.close());

/** Fresh bus + active tariff per test so schedules never interfere. */
async function newBus(capacity = 45) {
  busSeq += 1;
  const bus = await request(app)
    .post("/api/v1/admin/buses")
    .set(admin)
    .send({
      code: `K${tag}-${busSeq}`,
      name: `Bus ${busSeq}`,
      type: "Big Bus",
      capacity,
      isPublished: true,
    });
  expect(bus.status).toBe(201);
  const tariff = await request(app)
    .put(`/api/v1/admin/packages/${packageId}/tariffs/${bus.body.data.id}`)
    .set(admin)
    .send({
      expectedVersion: null,
      dailyRate: "500000",
      isActive: true,
      fees: [
        {
          feeId: "toll",
          name: "Tol",
          amount: "100000",
          basis: "PER_TRIP",
          mandatory: true,
        },
        {
          feeId: "meal",
          name: "Konsumsi kru",
          amount: "50000",
          basis: "PER_RENTAL_DAY",
          mandatory: false,
        },
      ],
    });
  expect(tariff.status).toBe(201);
  return bus.body.data.id as string;
}

const tripInput = (
  busId: string,
  startDay = 10,
  startHour = 6,
  endDay = startDay + 1,
  endHour = 22,
) => ({
  packageId,
  busId,
  tripStart: wibAt(startDay, startHour),
  tripEnd: wibAt(endDay, endHour),
  participants: 40,
  selectedFeeIds: [] as string[],
});

async function quoteFor(input: ReturnType<typeof tripInput>, token = customer) {
  const response = await request(app)
    .post("/api/v1/bookings/quote")
    .set(token)
    .send(input);
  expect(response.status).toBe(200);
  return response.body.data;
}

async function submit(
  input: ReturnType<typeof tripInput>,
  key = randomUUID(),
  token = customer,
) {
  const quote = await quoteFor(input, token);
  return request(app)
    .post("/api/v1/bookings")
    .set(token)
    .set("Idempotency-Key", key)
    .send({
      ...input,
      pickup: "SMA Uji, Semarang",
      destination: "Yogyakarta",
      expected: quote.expected,
    });
}

async function submitOk(input: ReturnType<typeof tripInput>) {
  const response = await submit(input);
  expect(response.status).toBe(201);
  return response.body.data;
}

describe("AC-M05-02 quote", () => {
  it("prices tariff × WIB days + mandatory fees with DP from policy", async () => {
    const busId = await newBus();
    const quote = await quoteFor(tripInput(busId));
    expect(quote).toMatchObject({
      dayCount: 2,
      subtotalBus: "1000000",
      feesTotal: "100000",
      total: "1100000",
      dpAmount: "330000",
      balanceAmount: "770000",
    });
    const withMeal = await quoteFor({
      ...tripInput(busId),
      selectedFeeIds: ["meal"],
    });
    expect(withMeal.total).toBe("1200000");
    expect(quote.expected).toMatchObject({
      total: "1100000",
      tariffVersion: 1,
    });
  });

  it.each([
    [
      "inside lead time",
      (busId: string) => ({
        ...tripInput(busId),
        tripStart: wibAt(0, 23),
        tripEnd: wibAt(1, 23),
      }),
      422,
      "INVALID_INTERVAL",
    ],
    [
      "end before start",
      (busId: string) => ({
        ...tripInput(busId),
        tripStart: wibAt(10, 10),
        tripEnd: wibAt(10, 9),
      }),
      422,
      "INVALID_INTERVAL",
    ],
    [
      "over capacity",
      (busId: string) => ({ ...tripInput(busId), participants: 46 }),
      422,
      "VALIDATION_ERROR",
    ],
    [
      "unknown fee",
      (busId: string) => ({ ...tripInput(busId), selectedFeeIds: ["hack"] }),
      422,
      "VALIDATION_ERROR",
    ],
    [
      "no timezone",
      (busId: string) => ({
        ...tripInput(busId),
        tripStart: "2027-01-01T06:00",
      }),
      422,
      "INVALID_INTERVAL",
    ],
  ])("rejects %s", async (_label, build, status, code) => {
    const busId = await newBus();
    const response = await request(app)
      .post("/api/v1/bookings/quote")
      .set(customer)
      .send(build(busId));
    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
  });

  it("rejects an unpublished bus and requires a customer token", async () => {
    const busId = await newBus();
    await request(app)
      .patch(`/api/v1/admin/buses/${busId}`)
      .set(admin)
      .send({ expectedVersion: 1, isPublished: false });
    const response = await request(app)
      .post("/api/v1/bookings/quote")
      .set(customer)
      .send(tripInput(busId));
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({
      code: "RESOURCE_CHANGED",
      details: { reason: "BUS_UNAVAILABLE" },
    });
    expect(
      (await request(app).post("/api/v1/bookings/quote").send(tripInput(busId)))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/v1/bookings/quote")
          .set(admin)
          .send(tripInput(busId))
      ).status,
    ).toBe(403);
  });
});

describe("AC-M05-02/05 atomic submit", () => {
  it("creates booking, HOLD slot, DP invoice, history, code claim and audit together", async () => {
    const busId = await newBus();
    const data = await submitOk(tripInput(busId));
    expect(data).toMatchObject({
      status: "AWAITING_DP",
      version: 1,
      participants: 40,
      paymentSummary: { status: "UNPAID", outstanding: "1100000" },
    });
    expect(data.code).toMatch(/^MB-\d{6}-[0-9A-Z]{6}$/);
    expect(data.pricing).toMatchObject({
      total: "1100000",
      dpAmount: "330000",
      dayCount: 2,
    });
    expect(data.contact).toMatchObject({
      name: "Pelanggan main",
      phone: "+6281233334444",
      institution: "SMA Uji",
    });
    expect(data.invoices).toEqual([
      expect.objectContaining({
        kind: "DP",
        amount: "330000",
        status: "OPEN",
        dueAt: data.holdExpiresAt,
      }),
    ]);
    expect(new Date(data.holdExpiresAt).getTime() - clock.getTime()).toBe(HOUR);
    expect(data.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      "AWAITING_DP",
    ]);

    const booking = (
      await db.firestore.collection(COLLECTIONS.bookings).doc(data.id).get()
    ).data();
    // Every WIB date of the occupied interval is a HOLD busDays document (laporan).
    const dayDocs = await Promise.all(
      (booking?.busDayIds as string[]).map((id) =>
        db.firestore.collection(COLLECTIONS.busDays).doc(id).get(),
      ),
    );
    expect(dayDocs.length).toBeGreaterThan(0);
    for (const day of dayDocs) {
      expect(day.data()).toMatchObject({
        state: "HOLD",
        bookingId: data.id,
        busId,
      });
    }
    // Occupied interval = trip + 60 min buffers (BR-SCH-01).
    expect(booking?.occupied.start.toMillis()).toBe(
      new Date(data.trip.start).getTime() - HOUR,
    );
    expect(booking?.occupied.end.toMillis()).toBe(
      new Date(data.trip.end).getTime() + HOUR,
    );
    expect(await guardVersion(db, busId)).toBe(2);
    const claim = await db.firestore
      .collection(COLLECTIONS.uniqueKeys)
      .doc(uniqueKeyDocId("bookingCode", data.code))
      .get();
    expect(claim.get("ownerPath")).toBe(`bookings/${data.id}`);
    expect((await auditRows(db, data.id)).map((r) => r.action)).toEqual([
      "booking.submit",
    ]);
  });

  it("is idempotent per Idempotency-Key and refuses key reuse for another payload", async () => {
    const busId = await newBus();
    const input = tripInput(busId);
    const quote = await quoteFor(input);
    const body = {
      ...input,
      pickup: "A",
      destination: "B",
      expected: quote.expected,
    };
    const key = randomUUID();
    const send = (payload: object, k = key) =>
      request(app)
        .post("/api/v1/bookings")
        .set(customer)
        .set("Idempotency-Key", k)
        .send(payload);
    const first = await send(body);
    const replay = await send(body);
    expect([first.status, replay.status]).toEqual([201, 200]);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(replay.body.meta.replayed).toBe(true);
    const conflict = await send({ ...body, pickup: "C" });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(
      (await request(app).post("/api/v1/bookings").set(customer).send(body))
        .status,
    ).toBe(422);
  });

  it("rejects tampered totals, stale tariff versions and client-supplied price fields", async () => {
    const busId = await newBus();
    const input = tripInput(busId);
    const quote = await quoteFor(input);
    const base = { ...input, pickup: "A", destination: "B" };
    const post = (payload: object) =>
      request(app)
        .post("/api/v1/bookings")
        .set(customer)
        .set("Idempotency-Key", randomUUID())
        .send(payload);

    const tampered = await post({
      ...base,
      expected: { ...quote.expected, total: "1" },
    });
    expect(tampered.status).toBe(409);
    expect(tampered.body.error.code).toBe("PRICE_CHANGED");
    expect(tampered.body.error.details.quote.total).toBe("1100000");
    expect(
      (await post({ ...base, expected: quote.expected, total: "1" })).status,
    ).toBe(422);

    await request(app)
      .put(`/api/v1/admin/packages/${packageId}/tariffs/${busId}`)
      .set(admin)
      .send({
        expectedVersion: 1,
        dailyRate: "600000",
        fees: [],
        isActive: true,
      });
    const stale = await post({ ...base, expected: quote.expected });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("RESOURCE_CHANGED");
    const days = await db.firestore
      .collection(COLLECTIONS.busDays)
      .where("busId", "==", busId)
      .get();
    expect(days.empty).toBe(true);
  });
});

describe("AC-M06-03 concurrency on one bus", () => {
  it("parallel submits for overlapping periods: exactly one wins", async () => {
    const busId = await newBus();
    const input = tripInput(busId);
    const quote = await quoteFor(input);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/v1/bookings")
          .set(customer)
          .set("Idempotency-Key", randomUUID())
          .send({
            ...input,
            pickup: "A",
            destination: "B",
            expected: quote.expected,
          }),
      ),
    );
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(
      responses
        .filter((r) => r.status === 409)
        .every((r) => r.body.error.code === "SCHEDULE_CONFLICT"),
    ).toBe(true);
    const holds = await db.firestore
      .collection(COLLECTIONS.busDays)
      .where("busId", "==", busId)
      .where("state", "==", "HOLD")
      .get();
    // All held days belong to the single winning booking.
    expect(holds.size).toBeGreaterThan(0);
    expect(new Set(holds.docs.map((d) => d.get("bookingId"))).size).toBe(1);
  });

  it("submit racing a maintenance block: exactly one wins", async () => {
    const busId = await newBus();
    const input = tripInput(busId);
    const quote = await quoteFor(input);
    const [booking, maintenance] = await Promise.all([
      request(app)
        .post("/api/v1/bookings")
        .set(customer)
        .set("Idempotency-Key", randomUUID())
        .send({
          ...input,
          pickup: "A",
          destination: "B",
          expected: quote.expected,
        }),
      request(app)
        .post(`/api/v1/admin/buses/${busId}/maintenance`)
        .set(admin)
        .send({
          start: input.tripStart,
          end: input.tripEnd,
          reason: "Servis mesin",
        }),
    ]);
    expect([booking.status, maintenance.status].sort()).toEqual([201, 409]);
  });

  it("occupies whole WIB dates, with policy buffers counted into the dates", async () => {
    const busId = await newBus();
    await submitOk(tripInput(busId, 10, 6, 10, 12));
    // One bus per WIB date (busDays): different hours on the same date still conflict.
    expect((await submit(tripInput(busId, 10, 14, 10, 20))).status).toBe(409);
    // 00:00 minus the 60 min buffer reaches back into the 10th → conflict.
    expect((await submit(tripInput(busId, 11, 0, 11, 8))).status).toBe(409);
    // 02:00 minus the buffer stays on the 11th → free.
    expect((await submit(tripInput(busId, 11, 2, 11, 8))).status).toBe(201);
  });
});

describe("AC-M06-02 hold expiry (server clock)", () => {
  it("shows a lapsed hold as EXPIRED without mutating, then the next writer expires it", async () => {
    const busId = await newBus();
    const first = await submitOk(tripInput(busId));
    const realClock = clock;
    try {
      clock = new Date(clock.getTime() + 61 * 60_000);
      const view = await request(app)
        .get(`/api/v1/bookings/${first.id}`)
        .set(customer);
      expect(view.body.data).toMatchObject({
        status: "AWAITING_DP",
        effectiveStatus: "EXPIRED",
      });

      const second = await submit(tripInput(busId));
      expect(second.status).toBe(201);
      const old = await request(app)
        .get(`/api/v1/bookings/${first.id}`)
        .set(customer);
      expect(old.body.data.status).toBe("EXPIRED");
      expect(old.body.data.invoices[0].status).toBe("EXPIRED");
      expect(
        old.body.data.history.map((h: { toStatus: string; source: string }) => [
          h.toStatus,
          h.source,
        ]),
      ).toEqual([
        ["AWAITING_DP", "CUSTOMER"],
        ["EXPIRED", "SYSTEM"],
      ]);
      // Expiry frees the bus: the booking's busDays are deleted (laporan).
      const days = await db.firestore
        .collection(COLLECTIONS.busDays)
        .where("bookingId", "==", first.id)
        .get();
      expect(days.empty).toBe(true);
    } finally {
      clock = realClock;
    }
  });

  it("the sweep job expires lapsed holds and is safe to re-run", async () => {
    const busId = await newBus();
    const booking = await submitOk(tripInput(busId));
    const realClock = clock;
    try {
      clock = new Date(clock.getTime() + 2 * HOUR);
      const sweep = await request(app)
        .post("/api/v1/admin/jobs/expire-holds")
        .set(admin)
        .send({ limit: 500 });
      expect(sweep.status).toBe(200);
      expect(sweep.body.data.expired).toBeGreaterThanOrEqual(1);
      const after = (
        await db.firestore
          .collection(COLLECTIONS.bookings)
          .doc(booking.id)
          .get()
      ).data();
      expect(after?.status).toBe("EXPIRED");
      const again = await request(app)
        .post("/api/v1/admin/jobs/expire-holds")
        .set(admin)
        .send({});
      expect(again.status).toBe(200);
      const history = await db.firestore
        .collection(COLLECTIONS.bookings)
        .doc(booking.id)
        .collection(SUBCOLLECTIONS.bookingHistory)
        .get();
      expect(history.size).toBe(2);
      expect(
        (
          await request(app)
            .post("/api/v1/admin/jobs/expire-holds")
            .set(customer)
            .send({})
        ).status,
      ).toBe(403);
    } finally {
      clock = realClock;
    }
  });
});

describe("AC-M05-09 cancel", () => {
  it("customer cancels own pending booking: slot released, DP invoice void, idempotent repeat", async () => {
    const busId = await newBus();
    const booking = await submitOk(tripInput(busId));
    const cancel = (body: object, token = customer) =>
      request(app)
        .post(`/api/v1/bookings/${booking.id}/cancel`)
        .set(token)
        .send(body);
    expect(
      (await cancel({ expectedVersion: 1, reason: "x" }, otherCustomer)).status,
    ).toBe(404);
    expect((await cancel({ expectedVersion: 9, reason: "x" })).status).toBe(
      409,
    );
    const ok = await cancel({
      expectedVersion: 1,
      reason: "Jadwal sekolah berubah",
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({
      status: "CANCELLED",
      version: 2,
      cancellation: { source: "CUSTOMER", reason: "Jadwal sekolah berubah" },
    });
    expect((await cancel({ expectedVersion: 1, reason: "lagi" })).status).toBe(
      200,
    );
    const invoice = await db.firestore
      .collection(COLLECTIONS.invoices)
      .doc(invoiceDocId(booking.id, "DP"))
      .get();
    expect(invoice.get("status")).toBe("VOID");
    // The period is free again.
    expect((await submit(tripInput(busId))).status).toBe(201);
    expect((await auditRows(db, booking.id)).map((r) => r.action)).toContain(
      "booking.cancel",
    );
  });

  it("a lapsed hold cannot be cancelled: it expires (409 HOLD_EXPIRED)", async () => {
    const busId = await newBus();
    const booking = await submitOk(tripInput(busId));
    const realClock = clock;
    try {
      clock = new Date(clock.getTime() + 2 * HOUR);
      const response = await request(app)
        .post(`/api/v1/bookings/${booking.id}/cancel`)
        .set(customer)
        .send({ expectedVersion: 1, reason: "x" });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("HOLD_EXPIRED");
      expect(
        (
          await db.firestore
            .collection(COLLECTIONS.bookings)
            .doc(booking.id)
            .get()
        ).get("status"),
      ).toBe("EXPIRED");
    } finally {
      clock = realClock;
    }
  });

  it("admin can cancel; cancelling after DP waits for DEC-06", async () => {
    const busId = await newBus();
    const booking = await submitOk(tripInput(busId));
    const adminCancel = await request(app)
      .post(`/api/v1/admin/bookings/${booking.id}/cancel`)
      .set(admin)
      .send({ expectedVersion: 1, reason: "Permintaan PO" });
    expect(adminCancel.body.data.cancellation.source).toBe("ADMIN");

    const confirmed = await submitOk(tripInput(busId, 20));
    await db.firestore
      .collection(COLLECTIONS.bookings)
      .doc(confirmed.id)
      .update({ status: "CONFIRMED" });
    const response = await request(app)
      .post(`/api/v1/bookings/${confirmed.id}/cancel`)
      .set(customer)
      .send({ expectedVersion: 1, reason: "x" });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("POLICY_NOT_CONFIGURED");
  });
});

describe("AC-M05-03/06 ownership and listing", () => {
  it("customers see only their own bookings; admins see and filter all", async () => {
    const busId = await newBus();
    const mine = await submitOk(tripInput(busId));
    expect(
      (await request(app).get(`/api/v1/bookings/${mine.id}`).set(otherCustomer))
        .status,
    ).toBe(404);
    const otherList = await request(app)
      .get("/api/v1/bookings")
      .set(otherCustomer);
    expect(
      otherList.body.data.items.map((b: { id: string }) => b.id),
    ).not.toContain(mine.id);
    const ownList = await request(app)
      .get("/api/v1/bookings")
      .query({ limit: 50 })
      .set(customer);
    expect(
      ownList.body.data.items.every(
        (b: { customerUid: string }) => b.customerUid === customerUid,
      ),
    ).toBe(true);

    const byCode = await request(app)
      .get("/api/v1/admin/bookings")
      .query({ code: mine.code })
      .set(admin);
    expect(byCode.body.data.items.map((b: { id: string }) => b.id)).toEqual([
      mine.id,
    ]);
    const byBus = await request(app)
      .get("/api/v1/admin/bookings")
      .query({ busId })
      .set(admin);
    expect(byBus.body.data.items.map((b: { id: string }) => b.id)).toEqual([
      mine.id,
    ]);
    expect(
      (
        await request(app)
          .get("/api/v1/admin/bookings")
          .query({ busId, status: "CONFIRMED" })
          .set(admin)
      ).status,
    ).toBe(422);
    expect(
      (await request(app).get("/api/v1/admin/bookings").set(customer)).status,
    ).toBe(403);
    const detail = await request(app)
      .get(`/api/v1/admin/bookings/${mine.id}`)
      .set(admin);
    expect(detail.body.data.history).toHaveLength(1);
  });

  it("paginates own bookings with a stable cursor", async () => {
    const busId = await newBus();
    for (const day of [11, 13, 15])
      await submitOk(tripInput(busId, day, 6, day, 20));
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await request(app)
        .get("/api/v1/bookings")
        .query({ limit: 2, ...(cursor ? { cursor } : {}) })
        .set(customer);
      expect(page.status).toBe(200);
      seen.push(...page.body.data.items.map((b: { id: string }) => b.id));
      cursor = page.body.meta.nextCursor ?? undefined;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe("AC-M05-08 trip start and completion", () => {
  async function confirmedBooking() {
    const busId = await newBus();
    const booking = await submitOk(tripInput(busId, 3));
    const doc = await db.firestore
      .collection(COLLECTIONS.bookings)
      .doc(booking.id)
      .get();
    // PH-05 will confirm via payment; here the effect of DP + full payment is staged directly.
    const total = doc.get("pricingSnapshot.total") as number;
    await doc.ref.update({
      status: "CONFIRMED",
      paymentSummary: {
        status: "PAID",
        obligation: total,
        receivedVerified: total,
        refundVerified: 0,
        appliedNet: total,
        outstanding: 0,
        unapplied: 0,
        hasOpenReconciliation: false,
      },
    });
    for (const dayId of doc.get("busDayIds") as string[]) {
      await db.firestore
        .collection(COLLECTIONS.busDays)
        .doc(dayId)
        .update({ state: "ALLOCATED", holdExpiresAt: null });
    }
    return {
      busId,
      id: booking.id as string,
      tripStart: booking.trip.start as string,
    };
  }

  it("starts after departure window opens, blocks a second trip, then completes", async () => {
    const { busId, id, tripStart } = await confirmedBooking();
    const early = await request(app)
      .post(`/api/v1/admin/bookings/${id}/start`)
      .set(admin)
      .send({ expectedVersion: 1 });
    expect(early.body.error).toMatchObject({
      code: "INVALID_TRANSITION",
      details: { reason: "TOO_EARLY" },
    });
    const realClock = clock;
    try {
      clock = new Date(new Date(tripStart).getTime() - 30 * 60_000);
      const started = await request(app)
        .post(`/api/v1/admin/bookings/${id}/start`)
        .set(admin)
        .send({ expectedVersion: 1 });
      expect(started.status).toBe(200);
      expect(started.body.data).toMatchObject({
        status: "IN_PROGRESS",
        version: 2,
      });
      const guard = (
        await db.firestore
          .collection(COLLECTIONS.scheduleGuards)
          .doc(busId)
          .get()
      ).data();
      expect(guard?.activeTrip?.bookingId).toBe(id);
      expect(
        (
          await request(app)
            .post(`/api/v1/bookings/${id}/cancel`)
            .set(customer)
            .send({ expectedVersion: 2, reason: "x" })
        ).status,
      ).toBe(409);

      clock = new Date(clock.getTime() + 40 * HOUR);
      const done = await request(app)
        .post(`/api/v1/admin/bookings/${id}/complete`)
        .set(admin)
        .send({ expectedVersion: 2 });
      expect(done.body.data).toMatchObject({ status: "COMPLETED", version: 3 });
      expect(done.body.data.actualEnd).not.toBeNull();
      const after = (
        await db.firestore
          .collection(COLLECTIONS.scheduleGuards)
          .doc(busId)
          .get()
      ).data();
      expect(after?.activeTrip).toBeNull();
      const again = await request(app)
        .post(`/api/v1/admin/bookings/${id}/complete`)
        .set(admin)
        .send({ expectedVersion: 3 });
      expect(again.status).toBe(409);
    } finally {
      clock = realClock;
    }
  });

  it("refuses to start an unpaid or unconfirmed booking", async () => {
    const busId = await newBus();
    const pending = await submitOk(tripInput(busId));
    const response = await request(app)
      .post(`/api/v1/admin/bookings/${pending.id}/start`)
      .set(admin)
      .send({ expectedVersion: 1 });
    expect(response.body.error).toMatchObject({
      code: "INVALID_TRANSITION",
      details: { reason: "STATUS" },
    });
    await db.firestore
      .collection(COLLECTIONS.bookings)
      .doc(pending.id)
      .update({ status: "CONFIRMED" });
    const unpaid = await request(app)
      .post(`/api/v1/admin/bookings/${pending.id}/start`)
      .set(admin)
      .send({ expectedVersion: 1 });
    expect(unpaid.body.error.details.reason).toBe("BALANCE_UNPAID");
  });
});

describe("AC-M06-01/04 availability, calendar and maintenance", () => {
  it("reports availability with reasons, never the other customer", async () => {
    const busId = await newBus(30);
    const input = tripInput(busId, 12, 6, 12, 18);
    const check = (query: object) =>
      request(app).get(`/api/v1/buses/${busId}/availability`).query(query);
    const free = await check({ start: input.tripStart, end: input.tripEnd });
    expect(free.body.data).toMatchObject({ available: true, reasons: [] });
    expect(
      (
        await check({
          start: input.tripStart,
          end: input.tripEnd,
          participants: 31,
        })
      ).body.data.reasons,
    ).toEqual(["CAPACITY_INSUFFICIENT"]);
    await submitOk({ ...input, participants: 20 });
    const taken = await check({ start: input.tripStart, end: input.tripEnd });
    expect(taken.body.data).toMatchObject({
      available: false,
      reasons: ["SCHEDULE_CONFLICT"],
    });
    expect(JSON.stringify(taken.body)).not.toContain("Pelanggan");
    expect(
      (await check({ start: wibAt(0, 23), end: wibAt(1, 2) })).body.data
        .reasons,
    ).toContain("TOO_SOON");
  });

  it("maintenance cannot overlap a hold, shows on the calendar and can be released", async () => {
    const busId = await newBus();
    const booking = await submitOk(tripInput(busId, 14, 6, 14, 18));
    const overlap = await request(app)
      .post(`/api/v1/admin/buses/${busId}/maintenance`)
      .set(admin)
      .send({ start: wibAt(14, 10), end: wibAt(14, 12), reason: "Servis" });
    expect(overlap.status).toBe(409);
    const block = await request(app)
      .post(`/api/v1/admin/buses/${busId}/maintenance`)
      .set(admin)
      .send({
        start: wibAt(16, 0),
        end: wibAt(17, 0),
        reason: "Servis berkala",
      });
    expect(block.status).toBe(201);

    const month = wibAt(14, 6).slice(0, 7);
    const months = [
      ...new Set(
        [wibAt(14, 6), wibAt(16, 0)].map((iso) =>
          new Date(new Date(iso).getTime() + WIB).toISOString().slice(0, 7),
        ),
      ),
    ];
    const calendars = await Promise.all(
      months.map((m) =>
        request(app)
          .get("/api/v1/admin/schedule")
          .query({ month: m, busId })
          .set(admin),
      ),
    );
    const items = calendars.flatMap((c) => c.body.data.items);
    expect(
      items.find((i: { kind: string }) => i.kind === "BOOKING"),
    ).toMatchObject({
      display: "HOLD",
      booking: { id: booking.id, code: booking.code },
    });
    expect(
      items.find((i: { kind: string }) => i.kind === "MAINTENANCE"),
    ).toMatchObject({ display: "MAINTENANCE", reason: "Servis berkala" });
    expect(month).toMatch(/^\d{4}-\d{2}$/);
    expect(
      (
        await request(app)
          .get("/api/v1/admin/schedule")
          .query({ month: months[0] })
          .set(customer)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get("/api/v1/admin/schedule")
          .query({ month: "2026-13" })
          .set(admin)
      ).status,
    ).toBe(422);

    const release = await request(app)
      .post(
        `/api/v1/admin/buses/${busId}/maintenance/${block.body.data.maintenanceId}/release`,
      )
      .set(admin)
      .send({ reason: "Selesai" });
    expect(release.body.data.alreadyReleased).toBe(false);
    expect((await submit(tripInput(busId, 16, 6, 16, 18))).status).toBe(201);
  });

  it("a trip spanning two WIB months appears in both monthly calendars", async () => {
    const busId = await newBus();
    // Find the next WIB month boundary at least 2 days ahead.
    let day = 3;
    while (new Date(new Date(wibAt(day, 0)).getTime() + WIB).getUTCDate() !== 1)
      day += 1;
    await submitOk(tripInput(busId, day - 1, 6, day, 20));
    const months = [wibAt(day - 1, 6), wibAt(day, 6)].map((iso) =>
      new Date(new Date(iso).getTime() + WIB).toISOString().slice(0, 7),
    );
    for (const month of months) {
      const response = await request(app)
        .get("/api/v1/admin/schedule")
        .query({ month, busId })
        .set(admin);
      expect(response.body.data.items).toHaveLength(1);
    }
  });
});
