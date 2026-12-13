#!/bin/bash
# Menjalankan kedua klien Flutter (mode debug, emulator) pada port 7001 (customer) dan 7002 (admin).
R="$(cd "$(dirname "$0")/../.." && pwd)"
W="${BB_WORK:-$R/tools/blackbox/.work}"
D="--no-web-resources-cdn --web-hostname 127.0.0.1 --no-pub --dart-define=USE_FIREBASE_EMULATOR=true"
(cd "$R/apps/customer-mobile" && nohup flutter run -d web-server $D --web-port 7001 --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1 > "$W/cust.log" 2>&1 &)
(cd "$R/apps/admin-flutter" && nohup flutter run -d web-server $D --web-port 7002 > "$W/adm.log" 2>&1 &)
