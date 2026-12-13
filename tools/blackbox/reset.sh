#!/bin/bash
# Reset total lingkungan emulator lokal: Auth+Firestore kosong -> seed -> admin uji -> API.
R="$(cd "$(dirname "$0")/../.." && pwd)"
SP="${BB_WORK:-$R/tools/blackbox/.work}"
mkdir -p "$SP"
pkill -f "tsx src/server.ts"; pkill -f "firebase-tools/lib/bin/firebase.js emulators"; pkill -f "cloud-firestore-emulator"; sleep 3
cd $R && (nohup node node_modules/firebase-tools/lib/bin/firebase.js emulators:start --project demo-mahendra-booking --only auth,firestore > $SP/emu.log 2>&1 &)
for i in $(seq 1 40); do curl -s localhost:9099 >/dev/null && curl -s localhost:8085 >/dev/null && break; sleep 2; done
curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x" -H 'content-type: application/json' -d '{"email":"admin.uji@example.test","password":"UjiAdmin#2026"}' >/dev/null
cd $R/apps/api
export NODE_ENV=development FIREBASE_MODE=emulator FIREBASE_PROJECT_ID=demo-mahendra-booking FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 PAYMENT_METHOD=manual MANUAL_PROOF_GRACE_MINUTES=0 PORT=4000 CORS_ORIGINS="http://127.0.0.1:7001,http://127.0.0.1:7002,http://localhost:7001,http://localhost:7002"
npx tsx scripts/seed-emulator.ts 2>&1 | tail -1
npx tsx scripts/provision-admin.ts --email admin.uji@example.test 2>&1 | tail -1
(nohup npx tsx src/server.ts > $SP/api.log 2>&1 &)
sleep 6; curl -s localhost:4000/api/v1/health/ready
