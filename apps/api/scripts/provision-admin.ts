import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import type { Auth } from "firebase-admin/auth";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { loadEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";
import { COLLECTIONS } from "../src/db/collections.js";
import { userSchema } from "../src/db/schemas/index.js";
import { runDomainTransaction } from "../src/db/transaction.js";
import { writeAudit } from "../src/modules/security/audit.js";

export type ProvisionResult = {
  uid: string;
  status: "created" | "promoted" | "unchanged";
};

/**
 * BR-ID-02: ADMIN accounts are never self-registered. This promotes an EXISTING
 * Firebase Auth account (looked up by email) to an active ADMIN profile. It never
 * creates accounts or passwords, and re-running it is a no-op.
 */
export async function provisionAdmin(
  firestore: Firestore,
  auth: Auth,
  input: { email: string; now: Date; correlationId?: string },
): Promise<ProvisionResult> {
  let account;
  try {
    account = await auth.getUserByEmail(input.email);
  } catch (error) {
    if ((error as { code?: string }).code === "auth/user-not-found") {
      throw new Error(
        "Akun Firebase dengan email tersebut belum ada; buat lewat Firebase Console",
      );
    }
    throw error;
  }
  if (!account.email) throw new Error("Akun Firebase tidak memiliki email");
  const email = account.email;
  const uid = account.uid;
  const correlationId =
    input.correlationId ?? `provision-admin-${randomUUID()}`;

  return runDomainTransaction(firestore, async (tx) => {
    const ref = firestore.collection(COLLECTIONS.users).doc(uid);
    const snapshot = await tx.get(ref);
    const at = Timestamp.fromDate(input.now);
    const audit = (before: Record<string, unknown> | null) =>
      writeAudit(
        firestore,
        tx,
        {
          actorUid: null,
          source: "SYSTEM",
          resourceType: "user",
          resourceId: uid,
          action: "admin.provision",
          before,
          after: { role: "ADMIN", isActive: true },
          correlationId,
        },
        input.now,
      );

    if (!snapshot.exists) {
      const name = account.displayName?.trim() || email.split("@")[0];
      tx.create(
        ref,
        userSchema.parse({
          role: "ADMIN",
          isActive: true,
          name,
          email,
          phone: null,
          institution: null,
          address: null,
          nameLower: name.toLowerCase(),
          emailLower: email.toLowerCase(),
          createdAt: at,
          updatedAt: at,
          version: 1,
        }),
      );
      audit(null);
      return { uid, status: "created" };
    }
    const current = userSchema.parse(snapshot.data());
    if (current.role === "ADMIN" && current.isActive)
      return { uid, status: "unchanged" };
    tx.set(
      ref,
      userSchema.parse({
        ...current,
        role: "ADMIN",
        isActive: true,
        updatedAt: at,
        version: current.version + 1,
      }),
    );
    audit({ role: current.role, isActive: current.isActive });
    return { uid, status: "promoted" };
  });
}

function parseEmailArg(argv: string[]) {
  const index = argv.indexOf("--email");
  const email = index >= 0 ? argv[index + 1] : undefined;
  if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw new Error("Pemakaian: provision-admin.ts --email <email>");
  }
  return email;
}

/** Cloud writes need an explicit confirmation naming the exact target project. */
export function assertProvisionAllowed(
  env: { FIREBASE_MODE: string; FIREBASE_PROJECT_ID: string },
  confirm?: string,
) {
  if (env.FIREBASE_MODE === "cloud" && confirm !== env.FIREBASE_PROJECT_ID) {
    throw new Error(
      `Mode cloud: set CONFIRM_PROVISION_ADMIN=${env.FIREBASE_PROJECT_ID} untuk melanjutkan`,
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const email = parseEmailArg(process.argv.slice(2));
  const env = loadEnv();
  assertProvisionAllowed(env, process.env.CONFIRM_PROVISION_ADMIN);
  const database = createDatabase(env);
  try {
    const result = await provisionAdmin(database.firestore, database.auth, {
      email,
      now: new Date(),
    });
    console.log(
      `Provisioning admin ${result.status} (uid ${result.uid}) di ${env.FIREBASE_PROJECT_ID}`,
    );
  } finally {
    await database.close();
  }
}
