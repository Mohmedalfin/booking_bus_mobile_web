import { createHash } from "node:crypto";
import { AppError } from "../../common/errors.js";

/** BR-PAY-17: JPG/PNG/PDF only, at most 5 MB. */
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const SIGNATURES = [
  { type: "image/jpeg", ext: "jpg", magic: [0xff, 0xd8, 0xff] },
  { type: "image/png", ext: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
  {
    type: "application/pdf",
    ext: "pdf",
    magic: [0x25, 0x50, 0x44, 0x46, 0x2d],
  },
] as const;

export type ProofContentType = (typeof SIGNATURES)[number]["type"];

/**
 * The declared MIME type is client-controlled, so the type is decided by the file's own
 * magic bytes; a mismatch with the declaration is rejected as well.
 */
export function inspectProofFile(bytes: Buffer, declaredType: string) {
  if (bytes.length === 0)
    throw new AppError("VALIDATION_ERROR", "File bukti kosong");
  if (bytes.length > MAX_PROOF_BYTES)
    throw new AppError("FILE_TOO_LARGE", "Ukuran file maksimal 5 MB");
  const match = SIGNATURES.find((sig) =>
    sig.magic.every((byte, index) => bytes[index] === byte),
  );
  if (!match || match.type !== declaredType.toLowerCase())
    throw new AppError(
      "UNSUPPORTED_FILE_TYPE",
      "Hanya file JPG, PNG atau PDF yang diterima",
    );
  return {
    contentType: match.type,
    extension: match.ext,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
