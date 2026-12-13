import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS, SETTINGS_DOCS } from "../../db/collections.js";
import {
  MAX_EXTRA_PAYMENT_ACCOUNTS,
  paymentAccountSchema,
  paymentCashSchema,
  paymentInstructionsSchema,
  paymentQrisSchema,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import type { Actor } from "../fleet/fleet.service.js";
import { writeAudit } from "../security/audit.js";

const nullableNote = z
  .string()
  .trim()
  .max(300)
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const putInstructionsSchema = z.strictObject({
  /** null saat pertama kali dibuat. */
  expectedVersion: z.number().int().min(1).nullable(),
  bankName: z.string().trim().min(1).max(60),
  accountNumber: z
    .string()
    .trim()
    .regex(
      /^[0-9 -]{5,40}$/,
      "Nomor rekening hanya angka, spasi atau tanda hubung",
    ),
  accountHolder: z.string().trim().min(1).max(100),
  /** PUT menggantikan seluruh dokumen: field yang dihilangkan dikosongkan. */
  extraAccounts: z
    .array(paymentAccountSchema)
    .max(MAX_EXTRA_PAYMENT_ACCOUNTS)
    .optional()
    .default([]),
  qris: paymentQrisSchema.nullable().optional().default(null),
  cash: paymentCashSchema.nullable().optional().default(null),
  note: nullableNote.optional().default(null),
});
export type PutInstructionsInput = z.infer<typeof putInstructionsSchema>;

type InstructionsDoc = z.infer<typeof paymentInstructionsSchema>;

export const toInstructionsDto = (d: InstructionsDoc, admin: boolean) => ({
  bankName: d.bankName,
  accountNumber: d.accountNumber,
  accountHolder: d.accountHolder,
  /** Semua rekening, utama lebih dulu; pilihan "Transfer Bank" di halaman pembayaran. */
  accounts: [
    {
      bankName: d.bankName,
      accountNumber: d.accountNumber,
      accountHolder: d.accountHolder,
    },
    ...d.extraAccounts,
  ],
  qris: d.qris,
  cash: d.cash,
  note: d.note,
  version: d.version,
  ...(admin ? { updatedAt: d.updatedAt.toDate().toISOString() } : {}),
});

/** Tidak ada nilai bawaan: sebelum admin mengisi, customer melihat "belum tersedia" (null). */
export function createInstructionsService(
  firestore: Firestore,
  now: () => Date,
) {
  const ref = firestore
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOCS.paymentInstructions);
  return {
    async get() {
      const snapshot = await ref.get();
      return snapshot.exists
        ? paymentInstructionsSchema.parse(snapshot.data())
        : null;
    },

    async put(input: PutInstructionsInput, actor: Actor) {
      return runDomainTransaction(firestore, async (tx) => {
        const snapshot = await tx.get(ref);
        const current = snapshot.exists
          ? paymentInstructionsSchema.parse(snapshot.data())
          : null;
        if ((current?.version ?? null) !== input.expectedVersion)
          throw new AppError(
            "VERSION_CONFLICT",
            "Data rekening sudah berubah, muat ulang lalu coba lagi",
            { version: current?.version ?? null },
          );
        const at = now();
        const next = paymentInstructionsSchema.parse({
          bankName: input.bankName,
          accountNumber: input.accountNumber,
          accountHolder: input.accountHolder,
          extraAccounts: input.extraAccounts,
          qris: input.qris,
          cash: input.cash,
          note: input.note,
          updatedBy: actor.uid,
          updatedAt: Timestamp.fromDate(at),
          version: (current?.version ?? 0) + 1,
        });
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "paymentInstructions",
            resourceId: SETTINGS_DOCS.paymentInstructions,
            action: "paymentInstructions.update",
            before: current
              ? {
                  accountHolder: current.accountHolder,
                  version: current.version,
                }
              : null,
            after: { accountHolder: next.accountHolder, version: next.version },
            correlationId: actor.correlationId,
          },
          at,
        );
        return next;
      });
    },
  };
}
