import "dotenv/config";
import { z } from "zod";

const localHost = z
  .string()
  .regex(/^(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/);
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    FIREBASE_MODE: z.enum(["cloud", "emulator"]),
    FIREBASE_PROJECT_ID: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
    FIRESTORE_EMULATOR_HOST: localHost.optional(),
    FIREBASE_AUTH_EMULATOR_HOST: localHost.optional(),
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((v) => v.split(",").map((s) => s.trim())),
    FEATURE_NOTIFICATIONS: flag,
    FEATURE_GPS: flag,
  })
  .superRefine((env, ctx) => {
    if (env.FIREBASE_MODE === "emulator") {
      if (
        env.NODE_ENV === "production" ||
        !env.FIREBASE_PROJECT_ID.startsWith("demo-") ||
        !env.FIRESTORE_EMULATOR_HOST ||
        !env.FIREBASE_AUTH_EMULATOR_HOST
      ) {
        ctx.addIssue({
          code: "custom",
          message:
            "Emulator requires a demo project, local hosts and non-production environment",
        });
      }
    } else if (
      env.FIRESTORE_EMULATOR_HOST ||
      env.FIREBASE_AUTH_EMULATOR_HOST ||
      env.FIREBASE_PROJECT_ID.startsWith("demo-") ||
      env.NODE_ENV === "test"
    ) {
      ctx.addIssue({
        code: "custom",
        message:
          "Cloud mode must not use emulator hosts, demo IDs or a test environment",
      });
    }
  });
export type Environment = z.infer<typeof schema>;
export const parseEnv = (input: Record<string, unknown>) => schema.parse(input);
export const loadEnv = () => parseEnv(process.env);
