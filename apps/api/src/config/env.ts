import "dotenv/config";
import { z } from "zod";

const localHost = z
  .string()
  .regex(/^(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/);
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
// Empty strings in .env mean "not set".
const optionalSecret = <T extends z.ZodType>(inner: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), inner.optional());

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
    // DEC-09: sandbox only. Keys are optional so the API can run without payments;
    // payment routes then answer 503 PROVIDER_UNAVAILABLE instead of faking success.
    MIDTRANS_ENV: z.literal("sandbox").default("sandbox"),
    MIDTRANS_MERCHANT_ID: optionalSecret(z.string().regex(/^[A-Z0-9]{4,20}$/)),
    MIDTRANS_SERVER_KEY: optionalSecret(
      z.string().startsWith("SB-Mid-server-", "Server Key harus key sandbox"),
    ),
    MIDTRANS_CLIENT_KEY: optionalSecret(
      z.string().startsWith("SB-Mid-client-", "Client Key harus key sandbox"),
    ),
    MIDTRANS_SIGNATURE_SECRET_KEY: optionalSecret(z.string().min(10)),
    PAYMENT_FINISH_REDIRECT_URL: optionalSecret(z.url()),
    // BR-PAY-17 / DEC-15: manual transfer proof is the default; Midtrans stays OFF unless
    // explicitly switched to "gateway" (sandbox only, DEC-09).
    PAYMENT_METHOD: z.enum(["manual", "gateway"]).default("manual"),
    // Extra hold after a proof is uploaded; 0 until the PO sets the production value.
    MANUAL_PROOF_GRACE_MINUTES: z.coerce
      .number()
      .int()
      .min(0)
      .max(1440)
      .default(0),
    // Private bucket for proof files; unset = uploads answer 503.
    PROOF_STORAGE_BUCKET: optionalSecret(z.string().min(3).max(222)),
    FEATURE_NOTIFICATIONS: flag,
    FEATURE_GPS: flag,
  })
  .superRefine((env, ctx) => {
    const midtrans = [
      env.MIDTRANS_SERVER_KEY,
      env.MIDTRANS_SIGNATURE_SECRET_KEY,
      env.MIDTRANS_MERCHANT_ID,
    ];
    if (midtrans.some(Boolean) && !midtrans.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        message:
          "MIDTRANS_SERVER_KEY, MIDTRANS_SIGNATURE_SECRET_KEY dan MIDTRANS_MERCHANT_ID harus diisi bersama",
      });
    }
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
