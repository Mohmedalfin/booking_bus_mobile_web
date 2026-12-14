import { describe, expect, it } from "vitest";
import { hitungHarga } from "../../src/domain/pricing.js";

const base = {
  namaPaket: "Dieng 2 Hari",
  hargaPaket: 1_550_000,
  namaBus: "Big Bus",
  tarifPerhari: 4_500_000,
  kapasitas: 50,
  jumlahPeserta: 20,
  jumlahHari: 3,
};

describe("hitungHarga (BR-PRC-02)", () => {
  it("total = hargaPaket × peserta + tarifPerhari × hari, dengan rincian", () => {
    expect(hitungHarga(base)).toEqual({
      namaPaket: "Dieng 2 Hari",
      namaBus: "Big Bus",
      hargaPaket: 1_550_000,
      jumlahPeserta: 20,
      subtotalPaket: 31_000_000,
      tarifPerhari: 4_500_000,
      jumlahHari: 3,
      subtotalBus: 13_500_000,
      totalHarga: 44_500_000,
    });
  });

  it("menolak peserta di atas kapasitas atau kurang dari 1", () => {
    expect(() => hitungHarga({ ...base, jumlahPeserta: 51 })).toThrow(
      /kapasitas/,
    );
    expect(() => hitungHarga({ ...base, jumlahPeserta: 0 })).toThrow();
    expect(() => hitungHarga({ ...base, jumlahPeserta: 1.5 })).toThrow();
  });

  it("menolak jumlah hari tidak valid", () => {
    expect(() => hitungHarga({ ...base, jumlahHari: 0 })).toThrow();
  });

  it("menerima peserta tepat sebesar kapasitas", () => {
    expect(hitungHarga({ ...base, jumlahPeserta: 50 }).subtotalPaket).toBe(
      77_500_000,
    );
  });
});
