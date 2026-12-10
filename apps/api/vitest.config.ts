import { configDefaults, defineConfig } from "vitest/config";

// Emulator suites need a running Firestore emulator (firebase emulators:exec sets
// FIRESTORE_EMULATOR_HOST). Plain `npm test` stays fast and offline.
const withEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

export default defineConfig({
  test: {
    exclude: [
      ...configDefaults.exclude,
      ...(withEmulator ? [] : ["tests/emulator/**"]),
    ],
    // Contended transactions back off and retry; on the emulator one round can take
    // several seconds, which is expected and not a correctness signal.
    testTimeout: withEmulator ? 60_000 : 5_000,
    // Emulator suites share one database (e.g. the policy pointer); run files serially.
    fileParallelism: !withEmulator,
  },
});
