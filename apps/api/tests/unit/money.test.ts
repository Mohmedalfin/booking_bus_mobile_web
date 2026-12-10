import { describe, expect, it } from "vitest";
import {
  MAX_IDR,
  assertIdr,
  idrFromApi,
  idrToApi,
  multiplyIdr,
  sumIdr,
} from "../../src/common/money.js";

describe("money (BR-PRC-05)", () => {
  it("keeps rupiah exact as integers", () => {
    expect(multiplyIdr(500_000, 2)).toBe(1_000_000);
    expect(sumIdr([1_000_000, 100_000])).toBe(1_100_000);
  });
  it.each([-1, 0.5, Number.NaN, MAX_IDR + 1])("rejects %s", (value) => {
    expect(() => assertIdr(value)).toThrow(
      expect.objectContaining({ code: "INVALID_AMOUNT" }),
    );
  });
  it("rejects overflow from multiplication and sums", () => {
    expect(() => multiplyIdr(MAX_IDR, 2)).toThrow(
      expect.objectContaining({ code: "INVALID_AMOUNT" }),
    );
    expect(() => sumIdr([MAX_IDR, 1])).toThrow(
      expect.objectContaining({ code: "INVALID_AMOUNT" }),
    );
    expect(() => multiplyIdr(1000, 1.5)).toThrow();
  });
  it("uses decimal strings at the API boundary", () => {
    expect(idrToApi(1_100_000)).toBe("1100000");
    expect(idrFromApi("1100000")).toBe(1_100_000);
    for (const bad of ["1.5", "-1", "01", "1e6", "", " 1", "1000000000000"]) {
      expect(() => idrFromApi(bad)).toThrow(
        expect.objectContaining({ code: "INVALID_AMOUNT" }),
      );
    }
  });
});
