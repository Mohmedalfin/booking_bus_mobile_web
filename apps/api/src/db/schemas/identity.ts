import { z } from "zod";
import { mutableFields, optionalText, text } from "./common.js";

export const userRoleSchema = z.enum(["CUSTOMER", "ADMIN"]);

export const userSchema = z
  .strictObject({
    role: userRoleSchema,
    isActive: z.boolean(),
    name: text(150),
    email: z.email().max(254),
    phone: z
      .string()
      .regex(/^\+?[0-9]{8,15}$/)
      .nullable(),
    institution: optionalText(200),
    address: optionalText(500),
    nameLower: z.string().max(150),
    emailLower: z.string().max(254),
    ...mutableFields,
  })
  .superRefine((user, ctx) => {
    if (user.role === "CUSTOMER" && !user.phone) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Nomor HP customer wajib",
      });
    }
    if (
      user.nameLower !== user.name.toLowerCase() ||
      user.emailLower !== user.email.toLowerCase()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["nameLower"],
        message: "Field pencarian tidak sinkron",
      });
    }
  });
export type UserDoc = z.infer<typeof userSchema>;
