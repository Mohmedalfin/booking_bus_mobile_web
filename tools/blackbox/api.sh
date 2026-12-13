#!/bin/bash
# (Re)start API emulator-only. Jam server dapat digeser: BB_CLOCK_OFFSET_MINUTES=<menit> ./api.sh
R="$(cd "$(dirname "$0")/../.." && pwd)"
SP="${BB_WORK:-$R/tools/blackbox/.work}"; mkdir -p "$SP"
pkill -f "blackbox-server.ts"; sleep 1
cd $R/apps/api
export NODE_ENV=development FIREBASE_MODE=emulator FIREBASE_PROJECT_ID=demo-mahendra-booking FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 PAYMENT_METHOD=manual MANUAL_PROOF_GRACE_MINUTES=0 PORT=4000 CORS_ORIGINS="http://127.0.0.1:7001,http://127.0.0.1:7002,http://localhost:7001,http://localhost:7002"
(nohup npx tsx scripts/blackbox-server.ts > $SP/api.log 2>&1 &)
for i in $(seq 1 20); do curl -s localhost:4000/api/v1/health/ready | grep -q ready && { echo "API ready (offset ${BB_CLOCK_OFFSET_MINUTES:-0} menit)"; exit 0; }; sleep 1; done
echo "API gagal start"; tail -n 5 $SP/api.log; exit 1
