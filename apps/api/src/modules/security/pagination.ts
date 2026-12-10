import { z } from "zod";
import { AppError } from "../../common/errors.js";

export const PAGE_LIMIT_DEFAULT = 20;
export const PAGE_LIMIT_MAX = 50;

export const limitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(PAGE_LIMIT_MAX)
  .default(PAGE_LIMIT_DEFAULT);

const cursorPayload = z.strictObject({
  mode: z.string(),
  value: z.string(),
  id: z.string(),
});
export type CursorPayload = z.infer<typeof cursorPayload>;

/** Opaque cursor: last sort value + document ID as tie-break (stable pagination). */
export const encodeCursor = (payload: CursorPayload) =>
  Buffer.from(JSON.stringify(payload)).toString("base64url");

export function decodeCursor(
  cursor: string,
  expectedMode: string,
): CursorPayload {
  try {
    const payload = cursorPayload.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    if (payload.mode !== expectedMode) throw new Error("mode mismatch");
    return payload;
  } catch {
    throw new AppError(
      "VALIDATION_ERROR",
      "Cursor tidak valid untuk pencarian ini",
    );
  }
}
