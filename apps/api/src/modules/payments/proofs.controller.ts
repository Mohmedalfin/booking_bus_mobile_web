import busboy from "busboy";
import type { Request, RequestHandler } from "express";
import { AppError } from "../../common/errors.js";
import { adminActor, sendData } from "../../common/http.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import { bookingIdParam } from "../bookings/booking.schemas.js";
import { MAX_PROOF_BYTES } from "./proof-file.js";
import { invoiceKindParam } from "./payments.schemas.js";
import {
  approveProofSchema,
  listProofsQuerySchema,
  proofFieldsSchema,
  proofIdParam,
  rejectProofSchema,
  toProofDto,
} from "./proofs.schemas.js";
import type { createProofsService } from "./proofs.service.js";

type ProofsService = ReturnType<typeof createProofsService>;

/** Reads one multipart file (hard 5 MB cap while streaming) plus the text fields. */
function readUpload(req: Request) {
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

export function createProofsController(service: ProofsService) {
  const upload: RequestHandler = async (req, res) => {
    const bookingId = bookingIdParam.parse(req.params.bookingId);
    const kind = invoiceKindParam.parse(req.params.kind);
    const parsed = await readUpload(req);
    const fields = proofFieldsSchema.parse(parsed.fields);
    const auth = getAuthContext(res);
    const result = await service.upload(
      bookingId,
      kind,
      {
        bytes: parsed.bytes,
        declaredType: parsed.declaredType,
        declaredAmount: fields.amount,
        senderName: fields.senderName || null,
      },
      {
        uid: auth.uid,
        role: auth.profile.role,
        correlationId: res.locals.requestId as string,
      },
    );
    sendData(res, toProofDto(result.id, result.proof), 201);
  };

  const listOwn: RequestHandler = async (req, res) => {
    const auth = getAuthContext(res);
    const items = await service.listForBooking(
      bookingIdParam.parse(req.params.bookingId),
      {
        uid: auth.uid,
        role: auth.profile.role,
        correlationId: res.locals.requestId as string,
      },
    );
    sendData(res, { items: items.map(({ id, data }) => toProofDto(id, data)) });
  };

  const list: RequestHandler = async (req, res) => {
    const result = await service.list(listProofsQuerySchema.parse(req.query));
    sendData(
      res,
      { items: result.items.map(({ id, data }) => toProofDto(id, data)) },
      200,
      { nextCursor: result.nextCursor },
    );
  };

  const file: RequestHandler = async (req, res) => {
    const result = await service.readFile(
      proofIdParam.parse(req.params.proofId),
    );
    // Never cacheable, never sniffed, never inlined as active content.
    res
      .status(200)
      .set({
        "Content-Type": result.contentType,
        "Content-Length": String(result.bytes.length),
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "attachment",
      })
      .end(result.bytes);
  };

  const approve: RequestHandler = async (req, res) => {
    const body = approveProofSchema.parse(req.body);
    const result = await service.approve(
      proofIdParam.parse(req.params.proofId),
      body,
      adminActor(res),
    );
    sendData(res, toProofDto(result.id, result.proof), 200, {
      outcome: result.outcome,
      reasonCode: result.reasonCode,
    });
  };

  const reject: RequestHandler = async (req, res) => {
    const result = await service.reject(
      proofIdParam.parse(req.params.proofId),
      rejectProofSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toProofDto(result.id, result.proof));
  };

  return { upload, listOwn, list, file, approve, reject };
}
