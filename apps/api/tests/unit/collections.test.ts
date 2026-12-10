import { describe, expect, it } from "vitest";
import {
  assertIdSegment,
  canonicalJson,
  generateBookingCode,
  idempotencyKeyDocId,
  invoiceDocId,
  merchantRef,
  receiptDocId,
  requestHash,
  tariffDocId,
  uniqueKeyDocId,
} from "../../src/db/collections.js";

describe("deterministic document IDs", () => {
  it("builds IDs that enforce uniqueness by construction", () => {
    expect(tariffDocId("pkg1", "bus1")).toBe("pkg1_bus1");
    expect(invoiceDocId("bk1", "DP")).toBe("bk1_DP");
    expect(merchantRef("INV-MB-261210-7KQ4XZ-DP", 1)).toBe(
      "INV-MB-261210-7KQ4XZ-DP-1",
    );
    expect(receiptDocId("sandbox", "a1b2-c3")).toBe("midtrans_sandbox_a1b2-c3");
    expect(uniqueKeyDocId("busCode", "BUS-01")).toBe("busCode_BUS-01");
  });
  it.each(["a/b", "..", "__id__", "", "spasi ada"])(
    "rejects unsafe segment %j",
    (value) => {
      expect(() => assertIdSegment(value)).toThrow(RangeError);
    },
  );
  it("hashes idempotency keys instead of storing them raw", () => {
    const id = idempotencyKeyDocId("uid1", "booking.submit", "key-12345678");
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toContain("key-12345678");
  });
  it("hashes payloads independent of key order", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(
      '{"a":[2,{"c":2,"d":1}],"b":1}',
    );
    expect(requestHash({ a: 1, b: 2 })).toBe(requestHash({ b: 2, a: 1 }));
    expect(requestHash({ a: 1 })).not.toBe(requestHash({ a: 2 }));
  });
  it("generates booking codes from the WIB date", () => {
    const code = generateBookingCode(new Date("2026-12-09T18:00:00Z"));
    expect(code).toMatch(/^MB-261210-[0-9A-HJKMNP-TV-Z]{6}$/);
  });
});
