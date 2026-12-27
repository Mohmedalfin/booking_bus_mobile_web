import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFileProofStorage } from "../../src/integrations/storage/proof-storage.js";

describe("createFileProofStorage", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "proof-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("menyimpan, membaca dan menghapus bukti", async () => {
    const storage = createFileProofStorage(dir);
    const key = "payments/b1/p1-abc.pdf";
    await storage.put(key, Buffer.from("isi"), "application/pdf");
    const read = await storage.read(key);
    expect(read?.contentType).toBe("application/pdf");
    expect(read?.bytes.toString()).toBe("isi");
    await storage.remove(key);
    expect(await storage.read(key)).toBeNull();
  });

  it("menolak kunci yang keluar dari folder penyimpanan", async () => {
    const storage = createFileProofStorage(dir);
    await expect(
      storage.put("../escape.txt", Buffer.from("x"), "text/plain"),
    ).rejects.toThrow();
    await expect(storage.read("../../etc/passwd")).rejects.toThrow();
  });
});
