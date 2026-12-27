import "dotenv/config";
import { z } from "zod";

const localHost = z
  .string()
  .regex(/^(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/);
// String kosong di .env berarti "tidak diatur".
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
    // DEC-R05: batas bayar Pending; nilai sementara sampai PO menetapkan.
    PAYMENT_DEADLINE_HOURS: z.coerce.number().int().min(1).max(720).default(24),
    // BR-TIME-04
    MAX_RENTAL_DAYS: z.coerce.number().int().min(1).max(60).default(14),
    // DEC-R03 (disetujui): skema DP aktif; flag tetap tersedia untuk mematikan DP.
    ENABLE_DP: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    // DP = persentase dari total (BR-PAY-09).
    DP_PERCENT: z.coerce.number().int().min(1).max(99).default(30),
    // Pelunasan paling lambat H-[n] sebelum berangkat (BR-PAY-10).
    FULL_PAYMENT_LEAD_DAYS: z.coerce.number().int().min(1).max(60).default(7),
    // Bucket privat bukti bayar (R2); kosong = upload menjawab 503.
    PROOF_STORAGE_BUCKET: optionalSecret(z.string().min(3).max(222)),
    // Fallback tanpa Cloud Storage (Spark): bukti disimpan di folder disk server.
    PROOF_LOCAL_DIR: optionalSecret(z.string().min(1)),
    // Pemicu kedaluwarsa dalam proses API (menit); 0 = nonaktif. Pengganti Cloud Scheduler di mode Spark.
    EXPIRE_JOB_INTERVAL_MINUTES: z.coerce
      .number()
      .int()
      .min(0)
      .max(1440)
      .default(0),
    // App Check (F-01/NF-01): off = tidak diperiksa; monitor = hanya dicatat; enforce = ditolak 403.
    APP_CHECK_MODE: z.enum(["off", "monitor", "enforce"]).default("off"),
    // Rahasia job terjadwal /internal/jobs/* (R2); kosong = endpoint nonaktif.
    JOB_SECRET: optionalSecret(z.string().min(16)),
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
      if (env.APP_CHECK_MODE !== "off") {
        ctx.addIssue({
          code: "custom",
          message: "Emulator tidak memakai App Check; APP_CHECK_MODE harus off",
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
