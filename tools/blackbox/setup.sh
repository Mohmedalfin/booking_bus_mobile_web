#!/bin/bash
# Menyiapkan fixture bukti dan bundel Firebase JS lokal (sandbox/CI tanpa akses www.gstatic.com).
set -e
R="$(cd "$(dirname "$0")/../.." && pwd)"
W="${BB_WORK:-$R/tools/blackbox/.work}"
mkdir -p "$W/bb/fixtures" "$W/bb/shots" "$W/fbjs"
python3 - "$W/bb/fixtures" <<'PY'
import struct, zlib, os, sys
d = sys.argv[1]
def png(w, h, color=(30, 100, 200)):
    raw = b''.join(b'\x00' + bytes(color) * w for _ in range(h))
    def ch(t, data):
        c = struct.pack('>I', len(data)) + t + data
        return c + struct.pack('>I', zlib.crc32(t + data) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
open(d + '/bukti-transfer.png', 'wb').write(png(300, 200))
open(d + '/bukti-palsu.jpg', 'wb').write(b'ini bukan gambar, hanya teks biasa')
open(d + '/bukti-terlalu-besar.png', 'wb').write(png(40, 40) + os.urandom(5 * 1024 * 1024 + 1024))
PY
# firebase_core_web memuat SDK dari gstatic; versi harus sama dengan yang diminta firebase_core_web (lihat log "Failed to fetch ... firebasejs/<versi>").
V="${FIREBASE_JS_VERSION:-13.3.0}"
cd "$W/fbjs"
[ -f package.json ] || npm init -y >/dev/null
npm i "firebase@$V" >/dev/null
echo "export * from 'firebase/app';" > firebase-app.js
echo "export * from 'firebase/auth';" > firebase-auth.js
echo "export * from 'firebase/app-check';" > firebase-app-check.js
"$R/node_modules/.bin/esbuild" firebase-app.js firebase-auth.js firebase-app-check.js --bundle --splitting --format=esm --outdir=dist --minify
