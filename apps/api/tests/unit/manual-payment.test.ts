import { describe, expect, it } from "vitest";
import { AppError } from "../../src/common/errors.js";
import {
  displayStatus,
  type DisplayStatus,
} from "../../src/modules/bookings/booking.schemas.js";
import {
  MAX_PROOF_BYTES,
  inspectProofFile,
} from "../../src/modules/payments/proof-file.js";
import type { BookingDoc } from "../../src/db/schemas/index.js";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof AppError ? error.code : "other";
  }
  return null;
};

describe("proof file inspection (BR-PAY-17)", () => {
  it("accepts JPG/PNG/PDF by magic bytes and hashes the content", () => {
    const file = inspectProofFile(jpeg, "image/jpeg");
    expect(file).toMatchObject({ contentType: "image/jpeg", extension: "jpg" });
    expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(
      inspectProofFile(Buffer.from("%PDF-1.7 x"), "application/pdf").extension,
    ).toBe("pdf");
    expect(
      inspectProofFile(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]), "image/png")
        .extension,
    ).toBe("png");
  });
  it("rejects spoofed, unknown, empty and oversize content", () => {
    expect(code(() => inspectProofFile(jpeg, "image/png"))).toBe(
      "UNSUPPORTED_FILE_TYPE",
    );
    expect(
      code(() => inspectProofFile(Buffer.from("MZ.."), "image/jpeg")),
    ).toBe("UNSUPPORTED_FILE_TYPE");
    expect(code(() => inspectProofFile(Buffer.alloc(0), "image/jpeg"))).toBe(
      "VALIDATION_ERROR",
    );
    expect(
      code(() =>
        inspectProofFile(
          Buffer.concat([jpeg, Buffer.alloc(MAX_PROOF_BYTES)]),
          "image/jpeg",
        ),
      ),
    ).toBe("FILE_TOO_LARGE");
  });
});

describe("displayStatus (BR-ST-11)", () => {
  const at = new Date("2026-12-13T00:00:00Z");
  const make = (
    status: BookingDoc["status"],
    payment: BookingDoc["paymentSummary"]["status"],
    holdOffsetMs = 3_600_000,
  ) =>
    ({
      status,
      holdExpiresAt: { toMillis: () => at.getTime() + holdOffsetMs },
      paymentSummary: { status: payment },
    }) as unknown as BookingDoc;
  const label = (...args: Parameters<typeof make>): DisplayStatus =>
    displayStatus(make(...args), at);

  it("maps lifecycle + payment to the four customer labels", () => {
    expect(label("AWAITING_DP", "UNPAID")).toBe("Pending");
    expect(label("CONFIRMED", "DP_PAID")).toBe("DP Dibayar");
    expect(label("CONFIRMED", "PAID")).toBe("Lunas");
    expect(label("COMPLETED", "PAID")).toBe("Selesai");
  });
  it("keeps terminal bookings out of Lunas and shows a lapsed hold as expired", () => {
    expect(label("CANCELLED", "PAID")).toBe("Dibatalkan");
    expect(label("EXPIRED", "DP_PAID")).toBe("Kedaluwarsa");
    expect(label("AWAITING_DP", "UNPAID", -1)).toBe("Kedaluwarsa");
  });
});
