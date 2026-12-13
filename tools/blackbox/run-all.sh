#!/bin/bash
# Run bersih penuh: reset -> klien -> suite A–D dan F (jam nyata) -> suite E (jam server +11 hari).
set -e
D="$(cd "$(dirname "$0")" && pwd)"; cd "$D"
./reset.sh | grep -E "Seed|Provisioning|ready"
pkill -f "flutter_tools.snapshot run" || true; sleep 2; ./run-flutter.sh
echo "menunggu kompilasi klien..."; for i in $(seq 1 90); do curl -s -o /dev/null localhost:7001 && curl -s -o /dev/null localhost:7002 && break; sleep 3; done; sleep 20
for s in A B C D F; do node suite$s.cjs | grep -E "^TC|Error"; done
BB_CLOCK_OFFSET_MINUTES=15840 ./api.sh
node suiteE.cjs | grep -E "^TC|Error"
# Suite G: UI customer terhadap data demo realistis (seed:demo), API jam nyata.
SEED_SCRIPT=seed-demo ./reset.sh | grep -E "Seed|ready"
node suiteG.cjs | grep -E "^TC|Error"
