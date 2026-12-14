import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { COLLECTIONS } from "../../src/db/collections.js";
import { userSchema } from "../../src/db/schemas/index.js";
import { Timestamp } from "firebase-admin/firestore";
import type { BookingConfig } from "../../src/modules/bookings/booking.service.js";
import { registerApiRoutes, type ApiDependencies } from "../../src/routes.js";
import type { RateLimitSettings } from "../../src/modules/security/rate-limit.js";
import { PROJECT_ID, type TestDatabase } from "./helpers.js";

const AUTH_EMULATOR = "http://127.0.0.1:9099";

// Tests exercise auth for real; the limiter gets its own dedicated test.
const RELAXED_LIMITS: RateLimitSettings = {
  windowMs: 60_000,
  globalMax: 10_000,
  bootstrapMax: 10_000,
};

export function createTestApp(
  db: TestDatabase,
  rateLimit: RateLimitSettings = RELAXED_LIMITS,
  now?: () => Date,
  booking?: BookingConfig,
  extra: Pick<ApiDependencies, "payments" | "jobSecret"> = {},
) {
  return createApp({
    origins: ["http://localhost:5173"],
    checkDatabase: async () => {},
    registerRoutes: (app) =>
      registerApiRoutes(app, {
        firestore: db.firestore,
        auth: db.auth,
        rateLimit,
        now,
        booking,
        ...extra,
      }),
  });
}

/** Creates a real Auth-emulator account and returns its (unsigned) ID token. */
export async function signUp(email = `user-${randomUUID()}@test.local`) {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: "test-password-123",
        returnSecureToken: true,
      }),
    },
  );
  if (!response.ok)
    throw new Error(`Auth emulator signUp gagal: ${response.status}`);
  const body = (await response.json()) as { idToken: string; localId: string };
  return { email, uid: body.localId, token: body.idToken };
}

export async function signIn(email: string) {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: "test-password-123",
        returnSecureToken: true,
      }),
    },
  );
  if (!response.ok)
    throw new Error(`Auth emulator signIn gagal: ${response.status}`);
  return ((await response.json()) as { idToken: string }).idToken;
}

/** Unsigned token with chosen claims, to prove project/expiry checks are enforced. */
export function forgeToken(claims: {
  uid: string;
  aud?: string;
  exp?: number;
}) {
  const now = Math.floor(Date.now() / 1000);
  const aud = claims.aud ?? PROJECT_ID;
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none", typ: "JWT" })}.${encode({
    iss: `https://securetoken.google.com/${aud}`,
    aud,
    sub: claims.uid,
    user_id: claims.uid,
    auth_time: now - 60,
    iat: now - 60,
    exp: claims.exp ?? now + 3600,
    firebase: { sign_in_provider: "password" },
  })}.`;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Menulis profil admin langsung (fixture); produksi memakai provision-admin. */
export async function makeAdmin(db: TestDatabase, uid: string, email: string) {
  const at = Timestamp.fromDate(new Date("2026-12-01T00:00:00Z"));
  await db.firestore
    .collection(COLLECTIONS.users)
    .doc(uid)
    .create(
      userSchema.parse({
        uid,
        nama: "Admin Uji",
        email,
        noHp: null,
        instansi: null,
        alamat: null,
        role: "admin",
        aktif: true,
        dibuatPada: at,
        diubahPada: at,
        version: 1,
      }),
    );
}

export async function auditRows(db: TestDatabase, entitasId: string) {
  const snapshot = await db.firestore
    .collection(COLLECTIONS.auditLogs)
    .where("entitasId", "==", entitasId)
    .get();
  return snapshot.docs.map((doc) => doc.data());
}

/** Akun customer lengkap: sign-up Auth emulator + bootstrap profil lewat API. */
export async function registerCustomer(
  app: ReturnType<typeof createTestApp>,
  nama = "Budi Santoso",
) {
  const account = await signUp();
  const res = await request(app)
    .post("/api/v1/auth/bootstrap")
    .set(bearer(account.token))
    .send({ nama, noHp: "081234567890" });
  if (res.status !== 201) throw new Error(`bootstrap gagal: ${res.status}`);
  return account;
}
