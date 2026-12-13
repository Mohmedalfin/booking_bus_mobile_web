import type { getStorage } from "firebase-admin/storage";

type Bucket = ReturnType<ReturnType<typeof getStorage>["bucket"]>;

/** Private byte store for payment proofs. Objects are never exposed by URL (BR-PAY-17). */
export interface ProofStorage {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  read(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  remove(key: string): Promise<void>;
}

/** Firebase/GCS bucket; the bucket must stay private (no public ACL, no signed URLs). */
export function createBucketProofStorage(bucket: Bucket): ProofStorage {
  return {
    async put(key, bytes, contentType) {
      await bucket.file(key).save(bytes, { contentType, resumable: false });
    },
    async read(key) {
      const file = bucket.file(key);
      const [exists] = await file.exists();
      if (!exists) return null;
      const [[bytes], [meta]] = await Promise.all([
        file.download(),
        file.getMetadata(),
      ]);
      return {
        bytes,
        contentType: String(meta.contentType ?? "application/octet-stream"),
      };
    },
    async remove(key) {
      await bucket.file(key).delete({ ignoreNotFound: true });
    },
  };
}

/** In-memory byte store for tests only; Firestore stays real in the same tests. */
export function createMemoryProofStorage(): ProofStorage & {
  keys(): string[];
} {
  const objects = new Map<string, { bytes: Buffer; contentType: string }>();
  return {
    put: (key, bytes, contentType) => {
      objects.set(key, { bytes: Buffer.from(bytes), contentType });
      return Promise.resolve();
    },
    read: (key) => Promise.resolve(objects.get(key) ?? null),
    remove: (key) => {
      objects.delete(key);
      return Promise.resolve();
    },
    keys: () => [...objects.keys()],
  };
}
