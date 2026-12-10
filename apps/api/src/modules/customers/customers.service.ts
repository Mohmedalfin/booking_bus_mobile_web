import {
  FieldPath,
  type Firestore,
  type Query,
} from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS } from "../../db/collections.js";
import { userSchema } from "../../db/schemas/index.js";
import { normalizePhone } from "../auth/auth.schemas.js";
import { decodeCursor, encodeCursor } from "../security/pagination.js";
import type { ListCustomersQuery } from "./customers.schemas.js";

type SearchMode = "all" | "name" | "email" | "phone";

const PREFIX_END = "";

/** D5: prefix search on name/email, exact phone; Firestore has no full-text search. */
function searchPlan(q: string | undefined): {
  mode: SearchMode;
  field: string;
  term?: string;
} {
  if (!q) return { mode: "all", field: "nameLower" };
  if (/^[+0-9][0-9\s().-]{6,}$/.test(q))
    return { mode: "phone", field: "phone", term: normalizePhone(q) };
  if (q.includes("@"))
    return { mode: "email", field: "emailLower", term: q.toLowerCase() };
  return { mode: "name", field: "nameLower", term: q.toLowerCase() };
}

export function createCustomersService(firestore: Firestore) {
  const users = firestore.collection(COLLECTIONS.users);

  return {
    async list(query: ListCustomersQuery) {
      const plan = searchPlan(query.q);
      const cursorMode = `${plan.mode}:${plan.term ?? ""}`;
      let ref: Query = users.where("role", "==", "CUSTOMER");
      if (plan.mode === "phone") {
        ref = ref
          .where("phone", "==", plan.term)
          .orderBy(FieldPath.documentId());
      } else {
        if (plan.term) {
          ref = ref
            .where(plan.field, ">=", plan.term)
            .where(plan.field, "<", plan.term + PREFIX_END);
        }
        ref = ref.orderBy(plan.field).orderBy(FieldPath.documentId());
      }
      if (query.cursor) {
        const cursor = decodeCursor(query.cursor, cursorMode);
        ref =
          plan.mode === "phone"
            ? ref.startAfter(cursor.id)
            : ref.startAfter(cursor.value, cursor.id);
      }
      const snapshot = await ref.limit(query.limit + 1).get();
      const docs = snapshot.docs.slice(0, query.limit);
      const items = docs.map((doc) => ({
        uid: doc.id,
        user: userSchema.parse(doc.data()),
      }));
      const last = docs.at(-1);
      const nextCursor =
        snapshot.docs.length > query.limit && last
          ? encodeCursor({
              mode: cursorMode,
              value: String(last.get(plan.field) ?? ""),
              id: last.id,
            })
          : null;
      return { items, nextCursor };
    },

    async get(uid: string) {
      const snapshot = await users.doc(uid).get();
      const user = snapshot.exists ? userSchema.parse(snapshot.data()) : null;
      if (!user || user.role !== "CUSTOMER") {
        throw new AppError("NOT_FOUND", "Customer tidak ditemukan");
      }
      return user;
    },
  };
}
