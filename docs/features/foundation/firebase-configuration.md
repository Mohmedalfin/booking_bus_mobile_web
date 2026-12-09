# Firebase Configuration — initial setup

| Item | Status |
| --- | --- |
| Project cloud | mahendra-booking-dev |
| Android package | com.example.booking_bus_mobile |
| Admin web / Flutter web | Registered app IDs supplied by developer; kept separate |
| Node local | 24.12.0; global Node unchanged |
| SDK | Firebase Admin 14.6.0, Web 13.4.0, Flutter Core 5.2.0/Auth 7.1.0 |
| Android build tooling | Gradle wrapper 9.3.1 bin / AGP 9.1.1, minimum required by installed Flutter |
| Scope | SDK/config/bootstrap/health/emulator; no business collection or payment enabled |

## Configuration source

Client configuration lives in exactly one place per app. These are public client
identifiers (API keys are restricted per app, see roadmap §7 "R2-20"), not server
credentials. No Analytics SDK is initialized.

| App | Registered App ID | Source of truth in repo |
| --- | --- | --- |
| Android (customer) | `1:889505810063:android:d41bf31816c0ef099bd2fa` | `apps/customer-mobile/android/app/google-services.json` + `lib/firebase_options.dart` |
| Customer web (Flutter preview) | `1:889505810063:web:fefbef74901c07f69bd2fa` | `apps/customer-mobile/lib/firebase_options.dart` |
| Admin web (React) | `1:889505810063:web:4eb11eb9d2cc73819bd2fa` | `apps/admin-web/.env` (local, not committed); values below |
| API (Express) | — (Admin SDK, ADC) | `apps/api/.env` → `GOOGLE_APPLICATION_CREDENTIALS` |

Admin web `.env` values for project `mahendra-booking-dev` (copy into
`apps/admin-web/.env` next to the other keys from `.env.example`):

```text
VITE_FIREBASE_API_KEY=AIzaSyCj74-KZ8tDY-j__-UzCH3869QkmcDGQqc
VITE_FIREBASE_AUTH_DOMAIN=mahendra-booking-dev.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=mahendra-booking-dev
VITE_FIREBASE_STORAGE_BUCKET=mahendra-booking-dev.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=889505810063
VITE_FIREBASE_APP_ID=1:889505810063:web:4eb11eb9d2cc73819bd2fa
```

The original Console snippets (root `arsitek_dir.md`) and the duplicate root
`google-services.json` were removed after these values were moved here; they remain
in Git history. When Firebase config changes, download `google-services.json` into
`apps/customer-mobile/android/app/` only and update this section.

Flutter FirebaseOptions covers Android and customer web preview.
API and React initialize Auth instances; Flutter bootstrap selects cloud or a separate
emulator app. Full login/role/profile features remain PH-02.

The [Authentication audit](firebase-auth-audit.md) records current PASS/FAIL/NOT VERIFIED
results. Auth cloud ADC/provider/app metadata and the complete emulator lifecycle
pass. Android native default-app project isolation fails a conditional SDK probe;
actual Android/browser Auth runtime and signed cloud user-token verification remain
NOT VERIFIED. Do not treat the emulator command below as proven Android isolation
until that finding is fixed and tested. Runtime dependency audit also remains unresolved.

Runtime npm audit reports a high advisory in the Firestore client SDK's bundled
gRPC 1.9.16 (four affected package entries). An npm override did not replace that
bundled copy and was reverted. The admin browser uses Auth only; the Firestore
client is used by the local Rules smoke test. This is not a claim of a clean
dependency audit; review the upstream SDK fix before production acceptance.

## API and cloud credentials

The API adapter (`apps/api/src/db/client.ts`) uses Firebase Admin/Firestore only.
The legacy PostgreSQL/Prisma schema, dependencies, DATABASE_URL and Compose file were
removed (roadmap §7 "Pensiun PostgreSQL/Prisma").

apps/api/.env selects cloud mode and mahendra-booking-dev. The client config cannot
authenticate Admin SDK. Cloud readiness requires server Application Default Credentials
with authorized IAM for this project. The developer supplied a service-account key
for mahendra-booking-dev. It was validated and moved from root mahendra-dev-server.json
to C:\Users\LENOVO\secrets\mahendra-dev-server.json. File permissions are restricted
to the current Windows user and SYSTEM. Local apps/api/.env now contains only its
path in GOOGLE_APPLICATION_CREDENTIALS, so normal workspace startup loads ADC:

```powershell
. .\scripts\use-node.ps1
npm.cmd run dev:api
```

On 9 December 2026, an authenticated cloud read through the actual API adapter
succeeded and /api/v1/health/ready returned HTTP 200 with status ready. Verification
used a temporary loopback HTTP port and then closed the server. It did not create
documents, list customer data, write users, deploy Rules/indexes, or change IAM.
This proves current read access/readiness; business writes and authorization still
need their own implementation and tests.

Never paste private key JSON into chat or put it in VITE_* / Flutter client config.
The credential file is local to this laptop and must not enter source control or
client bundles. Firebase CLI login is not automatically an Admin SDK credential.
Missing/invalid ADC must still yield readiness 503. Fixed after auth audit Run 2
(R2-18): readiness obtains the ADC access token before touching Firestore, so a missing
credential returns 503 instead of crashing the process. Other environments require
their own approved identity/ADC configuration; this file is not a production setup.

## Running isolated emulators

From root:

```powershell
. .\scripts\use-node.ps1
npm.cmd run firebase:emulators
```

The script locates Java or Android Studio JBR in the current process, then launches
only Auth (127.0.0.1:9099) and Firestore (127.0.0.1:8085), project
demo-mahendra-booking. UI is configured on 4001. Ports avoid API 4000/admin 5173/mobile web 5174.
No cloud project is the default CLI target; alias dev names the real project.
No deployment command is provided or executed.

API emulator configuration must use all three values and both hosts:

```text
FIREBASE_MODE=emulator
FIREBASE_PROJECT_ID=demo-mahendra-booking
FIRESTORE_EMULATOR_HOST=127.0.0.1:8085
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

Use apps/api/.env.example as the isolated configuration; preserve local .env before
switching. Cloud mode rejects emulator hosts; test mode cannot target cloud.
Emulator mode requires demo project ID/local hosts and cannot run in production.
Cloud project is not silently used when emulator config is incomplete.

Admin emulator mode: VITE_USE_FIREBASE_EMULATOR=true in the local admin env;
project ID is switched to demo for Auth. Restart Vite.
Flutter emulator mode:

```powershell
cd apps/customer-mobile
C:\Users\LENOVO\flutter\bin\flutter.bat run -d chrome --no-pub --dart-define=USE_FIREBASE_EMULATOR=true
```

Flutter uses demo project ID and Android emulator host 10.0.2.2, web host 127.0.0.1.
Emulator mode runs on a separate named app (`mahendra-emulator`); use the FirebaseAuth
returned by `initializeFirebase()`, never `FirebaseAuth.instance`. Flutter web must run
with `--web-port 5174` because the web API key only allows registered localhost ports.
Physical devices require an explicitly reachable local host; localhost will refer
to the device. Do not expose emulator services publicly.

## Rules and schema boundary

firestore.rules is deny-all for direct mobile/web business access, including
authenticated users. On 9 December 2026, the active cloud Rules for
mahendra-booking-dev / (default) were retrieved and confirmed equivalent to this
file, ignoring comments/whitespace. The requested policy was already active;
no redundant deployment was performed. Ruleset 4973aa71-388f-4e17-b5c5-87e2805f7b69
and its source were backed up under
.tooling/firestore-rules-backup-420e32b2-f0d7-4a46-9b23-f33b6bec369e/before.json.

A real cloud client read without authentication returned permission-denied.
The actual API adapter still read cloud Firestore through ADC and its readiness
endpoint returned HTTP 200. The same local policy was verified on the emulator:
an authenticated client read was denied while Admin reads/token verification passed.
No cloud user/document was created and no write was attempted against cloud data.

Admin SDK requires IAM and server authorization; Rules do not replace server
role/ownership checks. See [Firebase Rules structure](https://firebase.google.com/docs/firestore/security/rules-structure).
firestore.indexes.json is empty; no business collection schema has been implemented.

## Verification

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run firebase:verify
```

firebase:verify starts isolated emulators, creates only a synthetic local Auth user,
signs out and signs in again via Email/Password, verifies its token UID/audience/issuer
via Admin SDK, reads a non-existing internal readiness path through Admin, and checks
direct authenticated client reads are denied. It deletes the user in finally and
confirms a follow-up lookup returns auth/user-not-found.
It does not seed business collections or write cloud data.

Flutter packages were downloaded, but pub add reported Windows plugin symlink support
requires Developer Mode. Enable it manually if pub get reports that error; no Windows
security/developer settings were changed automatically.
Build/test outcomes and limits are recorded in roadmap §7 after each command finishes.
Cloud read/readiness is now verified as above. Production Rules, write operations
and full business DB acceptance require separate evidence.

## Android build verification — Case 05

The developer manually completed NDK 28.2.13676358 installation. source.properties
and Clang 19.0.1 now validate successfully; project flutter.ndkVersion matches the
installed SDK. pub get succeeds with pubspec/lock unchanged. This supersedes the
earlier missing/incomplete NDK prerequisite.

The standard debug APK build failed at firebase_core:compileDebugKotlin because
incremental cache paths span C: (Pub cache) and D: (project). A separate diagnostic
build with Kotlin incremental compilation disabled only for that process succeeded,
producing build/app/outputs/flutter-apk/app-debug.apk (138.53 MiB). Config/dependency
file hashes stayed unchanged; no permanent fix or Windows security change was made.

See [Case 05 evidence and diagnostic command](android-ndk-configuration.md).
Doctor still reported old Flutter PATH, some unaccepted Android licenses and missing
Visual Studio for Windows desktop. APK integrity/package checks passed for the
diagnostic artifact; device/runtime Auth remains untested. The standard build and
Auth isolation findings must not be marked fixed from this diagnostic success.
