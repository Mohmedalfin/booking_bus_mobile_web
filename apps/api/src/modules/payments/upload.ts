import busboy from "busboy";
import type { Request } from "express";
import { AppError } from "../../common/errors.js";
import { MAX_PROOF_BYTES } from "./proof-file.js";

/** Membaca satu file multipart (batas 5 MB saat streaming) beserta field teksnya. */
export function readUpload(req: Request) {
  return new Promise<{
    bytes: Buffer;
    declaredType: string;
    fields: Record<string, string>;
  }>((resolve, reject) => {
    if (!req.is("multipart/form-data")) {
      reject(new AppError("VALIDATION_ERROR", "Gunakan multipart/form-data"));
      return;
    }
    const fields: Record<string, string> = {};
    const chunks: Buffer[] = [];
    let declaredType = "";
    let hasFile = false;
    let tooLarge = false;
    let parser: ReturnType<typeof busboy>;
    try {
      parser = busboy({
        headers: req.headers,
        limits: {
          fileSize: MAX_PROOF_BYTES,
          files: 1,
          fields: 4,
          fieldSize: 1024,
          parts: 6,
        },
      });
    } catch {
      reject(new AppError("VALIDATION_ERROR", "Multipart tidak valid"));
      return;
    }
    parser.on("field", (name, value) => {
      fields[name] = value;
    });
    parser.on("file", (name, stream, info) => {
      if (name !== "file") {
        stream.resume();
        return;
      }
      hasFile = true;
      declaredType = info.mimeType;
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("limit", () => {
        tooLarge = true;
      });
    });
    parser.on("error", () =>
      reject(new AppError("VALIDATION_ERROR", "Multipart tidak valid")),
    );
    parser.on("filesLimit", () =>
      reject(new AppError("VALIDATION_ERROR", "Hanya satu file diperbolehkan")),
    );
    parser.on("close", () => {
      if (tooLarge)
        reject(new AppError("FILE_TOO_LARGE", "Ukuran file maksimal 5 MB"));
      else if (!hasFile)
        reject(new AppError("VALIDATION_ERROR", "Field file wajib diisi"));
      else resolve({ bytes: Buffer.concat(chunks), declaredType, fields });
    });
    req.pipe(parser);
  });
}
