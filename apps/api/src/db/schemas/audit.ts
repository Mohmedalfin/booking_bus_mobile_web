import { z } from "zod";
import { timestamp } from "./common.js";

export const auditLogSchema = z.strictObject({
  aksi: z.string().min(1).max(80),
  entitas: z.string().min(1).max(40),
  entitasId: z.string().min(1),
  aktorUid: z.string().nullable(),
  aktorRole: z.enum(["customer", "admin", "system"]),
  sebelum: z.record(z.string(), z.unknown()).nullable(),
  sesudah: z.record(z.string(), z.unknown()).nullable(),
  catatan: z.string().max(500).nullable(),
  correlationId: z.string().min(1),
  waktu: timestamp,
});
export type AuditLogDoc = z.infer<typeof auditLogSchema>;
