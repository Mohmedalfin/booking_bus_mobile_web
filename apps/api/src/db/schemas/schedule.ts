import { z } from "zod";
import { dateOnly, timestamp } from "./common.js";

export const maintenanceSchema = z.strictObject({
  busId: z.string().min(1),
  mulai: dateOnly,
  selesai: dateOnly,
  keterangan: z.string().min(1).max(300),
  dibuatOleh: z.string().min(1),
  dibuatPada: timestamp,
});
export type MaintenanceDoc = z.infer<typeof maintenanceSchema>;
