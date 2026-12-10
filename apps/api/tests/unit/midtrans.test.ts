import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMidtransGateway } from "../../src/integrations/midtrans/midtrans.client.js";
import {
  formatMidtransTime,
  mapTransactionStatus,
  parseGrossAmount,
  parseMidtransTime,
  verifySignature,
} from "../../src/integrations/midtrans/midtrans.status.js";
import {
  GatewayRejectedError,
  GatewayUnavailableError,
} from "../../src/integrations/midtrans/midtrans.types.js";
import {
  applyReceipt,
  holdUnapplied,
  withOpenReconciliation,
} from "../../src/modules/payments/ledger.js";

// Fake key for tests only; real keys live in the local, gitignored .env.
const KEY = "test-signature-key";
const sign = (order: string, code: string, gross: string, key = KEY) =>
  createHash("sha512").update(`${order}${code}${gross}${key}`).digest("hex");

describe("mapTransactionStatus (BR-PAY-07)", () => {
  it.each([
    ["settlement", undefined, "SUCCESS"],
    ["capture", "accept", "SUCCESS"],
    ["capture", "challenge", "CHALLENGE"],
    ["capture", undefined, "CHALLENGE"],
    ["pending", undefined, "PENDING"],
    ["deny", undefined, "FAILED"],
    ["cancel", undefined, "FAILED"],
    ["failure", undefined, "FAILED"],
    ["expire", undefined, "EXPIRED"],
    ["refund", undefined, "REVERSAL"],
    ["chargeback", undefined, "REVERSAL"],
    ["something-new", undefined, "UNKNOWN"],
  ])("%s / %s → %s", (status, fraud, expected) => {
    expect(mapTransactionStatus(status, fraud)).toBe(expected);
  });
});

describe("verifySignature", () => {
  const payload = {
    order_id: "INV-1",
    status_code: "200",
    gross_amount: "330000.00",
  };

  it("accepts the SHA-512 signature made with the configured key", () => {
    expect(
      verifySignature(
        { ...payload, signature_key: sign("INV-1", "200", "330000.00") },
        KEY,
      ),
    ).toBe(true);
  });

  it.each([
    ["another key", sign("INV-1", "200", "330000.00", "other-key")],
    ["tampered amount", sign("INV-1", "200", "1.00")],
    ["not hex", "z".repeat(128)],
    ["too short", "abcd"],
    ["empty", ""],
  ])("rejects %s", (_label, signature) => {
    expect(verifySignature({ ...payload, signature_key: signature }, KEY)).toBe(
      false,
    );
  });
});

describe("amount and time parsing", () => {
  it("parses whole rupiah only", () => {
    expect(parseGrossAmount("330000.00")).toBe(330000);
    expect(parseGrossAmount("330000")).toBe(330000);
    expect(parseGrossAmount("330000.50")).toBeNull();
    expect(parseGrossAmount("-1")).toBeNull();
    expect(parseGrossAmount("1e6")).toBeNull();
  });

  it("reads Midtrans times as WIB and formats Snap start_time", () => {
    expect(parseMidtransTime("2026-12-10 08:30:00")?.toISOString()).toBe(
      "2026-12-10T01:30:00.000Z",
    );
    expect(parseMidtransTime("2026-12-10T08:30:00")).toBeNull();
    expect(parseMidtransTime(undefined)).toBeNull();
    expect(formatMidtransTime(new Date("2026-12-10T01:30:00Z"))).toBe(
      "2026-12-10 08:30:00 +0700",
    );
  });
});

describe("ledger (BR-PAY-18)", () => {
  const base = {
    status: "UNPAID" as const,
    obligation: 1_100_000,
    receivedVerified: 0,
    refundVerified: 0,
    appliedNet: 0,
    outstanding: 1_100_000,
    unapplied: 0,
    hasOpenReconciliation: false,
  };

  it("applies DP then balance", () => {
    const dp = applyReceipt(base, 330_000);
    expect(dp).toMatchObject({
      status: "DP_PAID",
      outstanding: 770_000,
      unapplied: 0,
    });
    expect(applyReceipt(dp, 770_000)).toMatchObject({
      status: "PAID",
      outstanding: 0,
      appliedNet: 1_100_000,
    });
  });

  it("keeps unapplied money visible with a reconciliation flag", () => {
    const late = holdUnapplied(base, 330_000);
    expect(late).toMatchObject({
      status: "UNPAID",
      receivedVerified: 330_000,
      unapplied: 330_000,
      hasOpenReconciliation: true,
    });
    expect(withOpenReconciliation(late, false).hasOpenReconciliation).toBe(
      false,
    );
  });
});

describe("createMidtransGateway (HTTP contract, fetch stubbed)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const gateway = createMidtransGateway({ serverKey: "SB-Mid-server-FAKE" });
  const request = {
    orderId: "INV-MB-261210-ABCDEF-DP-1",
    grossAmount: 330000,
    itemId: "INV-MB-261210-ABCDEF-DP",
    itemName: "DP MB-261210-ABCDEF",
    customer: { name: "Uji", email: "uji@test.local", phone: "081200000000" },
    expiry: { start: new Date("2026-12-10T01:00:00Z"), durationMinutes: 45 },
    finishUrl: null,
  };

  it("sends Basic auth, exact amount and an expiry bounded by the hold", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            token: "tok",
            redirect_url:
              "https://app.sandbox.midtrans.com/snap/v4/redirection/tok",
          }),
          { status: 201 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(gateway.createSnapTransaction(request)).resolves.toEqual({
      token: "tok",
      redirectUrl: "https://app.sandbox.midtrans.com/snap/v4/redirection/tok",
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://app.sandbox.midtrans.com/snap/v1/transactions");
    expect((init.headers as Record<string, string>).authorization).toBe(
      `Basic ${Buffer.from("SB-Mid-server-FAKE:").toString("base64")}`,
    );
    const body = JSON.parse(init.body as string);
    expect(body.transaction_details).toEqual({
      order_id: request.orderId,
      gross_amount: 330000,
    });
    expect(body.expiry).toEqual({
      start_time: "2026-12-10 08:00:00 +0700",
      unit: "minute",
      duration: 45,
    });
    expect(body.callbacks).toBeUndefined();
  });

  it("maps 4xx to rejected and 5xx/network to unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 400 })),
    );
    await expect(gateway.createSnapTransaction(request)).rejects.toBeInstanceOf(
      GatewayRejectedError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 502 })),
    );
    await expect(gateway.createSnapTransaction(request)).rejects.toBeInstanceOf(
      GatewayUnavailableError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network");
      }),
    );
    await expect(gateway.getStatus("x")).rejects.toBeInstanceOf(
      GatewayUnavailableError,
    );
  });

  it("treats an unknown order as null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ status_code: "404" }), { status: 200 }),
      ),
    );
    await expect(gateway.getStatus("missing")).resolves.toBeNull();
  });
});
