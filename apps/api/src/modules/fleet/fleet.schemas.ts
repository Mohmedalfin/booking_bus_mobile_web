import { z } from "zod";
import type { BusDoc } from "../../db/schemas/index.js";

const text = (max: number) => z.string().trim().min(1).max(max);

// Photo upload/storage provider is not decided yet (architecture §7); the API only
// stores object-storage keys so the upload flow can be added without a data change.
const photoInput = z.strictObject({
  storageKey: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9/._-]{0,499}$/),
  caption: z.string().trim().max(200).nullable().optional(),
});

const busFields = {
  code: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(
      z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,29}$/, "Kode bus tidak valid"),
    ),
  name: text(150),
  type: text(100),
  plateNumber: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{1,20}$/, "Nomor polisi tidak valid"))
    .nullable(),
  capacity: z.number().int().positive().max(1000),
  facilities: z.array(text(60)).max(30),
  photos: z.array(photoInput).max(10),
  operationalStatus: z.enum(["ACTIVE", "INACTIVE"]),
  isPublished: z.boolean(),
};

export const createBusSchema = z.strictObject({
  ...busFields,
  plateNumber: busFields.plateNumber.optional().default(null),
  facilities: busFields.facilities.default([]),
  photos: busFields.photos.default([]),
  operationalStatus: busFields.operationalStatus.default("ACTIVE"),
  isPublished: busFields.isPublished.default(false),
});
export type CreateBusInput = z.infer<typeof createBusSchema>;

export const updateBusSchema = z
  .strictObject(busFields)
  .partial()
  .extend({ expectedVersion: z.number().int().min(1) })
  .refine(
    (v) => Object.keys(v).some((k) => k !== "expectedVersion"),
    "Minimal satu field harus diubah",
  );
export type UpdateBusInput = z.infer<typeof updateBusSchema>;

export const listBusesQuerySchema = z.strictObject({
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const busIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);

/** Customer view: no plate number, keys only for photos. */
export const toPublicBusDto = (id: string, bus: BusDoc) => ({
  id,
  code: bus.code,
  name: bus.name,
  type: bus.type,
  capacity: bus.capacity,
  facilities: bus.facilities,
  photos: bus.photos,
});

export const toAdminBusDto = (id: string, bus: BusDoc) => ({
  ...toPublicBusDto(id, bus),
  plateNumber: bus.plateNumber,
  operationalStatus: bus.operationalStatus,
  isPublished: bus.isPublished,
  version: bus.version,
  createdAt: bus.createdAt.toDate().toISOString(),
  updatedAt: bus.updatedAt.toDate().toISOString(),
});
