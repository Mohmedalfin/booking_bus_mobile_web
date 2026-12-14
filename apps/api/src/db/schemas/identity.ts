import { z } from "zod";
import { roleSchema, timestamp } from "./common.js";

export const userSchema = z.strictObject({
  uid: z.string().min(1),
  nama: z.string().min(1).max(150),
  email: z.string().min(3).max(254),
  noHp: z.string().nullable(),
  instansi: z.string().max(200).nullable(),
  alamat: z.string().max(500).nullable(),
  role: roleSchema,
  aktif: z.boolean(),
  dibuatPada: timestamp,
  diubahPada: timestamp,
  version: z.number().int().min(1),
});
export type UserDoc = z.infer<typeof userSchema>;
