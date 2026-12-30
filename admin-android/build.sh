#!/usr/bin/env bash
# Zostaví podpísané APK Parkizmus Ovládač bez Gradle (aapt2 + javac + d8 + apksigner).
# Kľúč ovládača a podpisový kľúč ležia mimo repozitára v PARK_SECRETS.
#   admin-android/build.sh [výstup.apk]
#   PARK_TEST_API=http://10.0.2.2:8184 PARK_TEST_TOKEN=... admin-android/build.sh test.apk   (len test)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
SDK="${PARK_SDK:-/home/box/android-sdk}"
export JAVA_HOME="${PARK_JAVA:-/mnt/bot/box/jdk17}"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$SDK/build-tools/${PARK_BUILD_TOOLS:-35.0.0}"
JAR="$SDK/platforms/android-35/android.jar"
SEC="${PARK_SECRETS:-/workspace/ult184-admin/keystore}"
OUT="$(realpath -m "${1:-$HERE/dist/Parkizmus-Ovladac.apk}")"
CODE="${PARK_VERSION_CODE:-$(( ($(date +%s) - 1767225600) / 60 ))}"
NAME="${PARK_VERSION_NAME:-1.4.1}"
# PARK_PREVIEW=1: náhľadové APK, ktoré číta produkciu, ale nič do nej nezapíše.
PREVIEW=false
if [ "${PARK_PREVIEW:-}" = 1 ]; then PREVIEW=true; NAME="${PARK_VERSION_NAME:-1.4.1-preview}"; export PARK_PREVIEW=1; else unset PARK_PREVIEW; fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
umask 077
mkdir -p "$WORK/assets" "$WORK/gen/sk/parkizmus/admin" "$WORK/cls" "$WORK/dex"

cp "$HERE/AndroidManifest.xml" "$WORK/AndroidManifest.xml"
DEBUG=()
if [ -n "${PARK_TEST_API:-}" ]; then
  API="$PARK_TEST_API"; TOKEN="$PARK_TEST_TOKEN"; TEST=true; DEBUG=(--debug-mode)
  sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/' "$WORK/AndroidManifest.xml"
else
  unset PARK_TEST_API
  API="https://xgpnmxkquxzbhgktjipa.supabase.co"; TEST=false
  TOKEN="$(tr -d '\n' < "$SEC/admin-token")"
fi
[[ "$TOKEN" =~ ^[0-9a-f]{64}$ ]] || { echo "Neplatný kľúč ovládača" >&2; exit 1; }
cat > "$WORK/gen/sk/parkizmus/admin/Keys.java" <<EOF
package sk.parkizmus.admin;
final class Keys { static final String API = "$API"; static final String TOKEN = "$TOKEN"; static final boolean TEST = $TEST; static final boolean PREVIEW = $PREVIEW; }
EOF

(cd "$ROOT" && PARK_WEB_OUT="$WORK/assets/web" npx vite build -c admin-android/vite.config.ts --logLevel error)
node "$HERE/collect-assets.mjs" "$WORK/assets/web"
if [ "$TEST" = false ] && ! grep -q "$API" "$WORK/assets/web/assets/"*.js; then echo "Build nemieri na produkciu" >&2; exit 1; fi

"$BT/aapt2" compile --dir "$HERE/res" -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/base.apk" -I "$JAR" --manifest "$WORK/AndroidManifest.xml" -A "$WORK/assets" \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$CODE" --version-name "$NAME" \
  -0 flac -0 m4a "${DEBUG[@]}" "$WORK/res.zip"
javac -nowarn -source 11 -target 11 -encoding UTF-8 -cp "$JAR" -d "$WORK/cls" $(find "$HERE/src" "$WORK/gen" -name '*.java') 2>&1 | grep -v 'warning' || true
[ -f "$WORK/cls/sk/parkizmus/admin/MainActivity.class" ] || exit 1
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$WORK/dex" $(find "$WORK/cls" -name '*.class')
python3 -c 'import sys,zipfile; zipfile.ZipFile(sys.argv[1],"a",zipfile.ZIP_DEFLATED).write(sys.argv[2],"classes.dex")' "$WORK/base.apk" "$WORK/dex/classes.dex"
"$BT/zipalign" -f -p 4 "$WORK/base.apk" "$WORK/aligned.apk"
mkdir -p "$(dirname "$OUT")"
"$BT/apksigner" sign --ks "$SEC/parkizmus-ovladac.p12" --ks-key-alias ovladac --ks-pass "file:$SEC/keystore.pass" --v4-signing-enabled false --out "$OUT" "$WORK/aligned.apk"
"$BT/apksigner" verify "$OUT"
echo "Hotovo: $OUT"
