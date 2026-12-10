import { z } from "zod";
import type { UserDoc } from "../../db/schemas/index.js";
import { limitSchema } from "../security/pagination.js";

export const listCustomersQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(100).optional(),
  limit: limitSchema,
  cursor: z.string().max(1000).optional(),
});
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

export const customerUidSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export interface CustomerSummaryDto {
  uid: string;
  name: string;
  email: string;
  phone: string | null;
  institution: string | null;
  isActive: boolean;
  createdAt: string;
}

export const toCustomerSummaryDto = (
  uid: string,
  user: UserDoc,
): CustomerSummaryDto => ({
  uid,
  name: user.name,
  email: user.email,
  phone: user.phone,
  institution: user.institution,
  isActive: user.isActive,
  createdAt: user.createdAt.toDate().toISOString(),
});
