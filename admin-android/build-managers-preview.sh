#!/usr/bin/env bash
# Samostatný náhľad Ovládača s dielňou manažérov. Inštaluje sa vedľa ostrej verzie (balík sk.parkizmus.admin.managers).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$HERE/.build-preview.sh"
trap 'rm -f "$TMP"' EXIT
python3 - "$HERE/build.sh" "$TMP" <<'EOF'
import sys
s = open(sys.argv[1], encoding="utf-8").read()
a = 'cp "$HERE/AndroidManifest.xml" "$WORK/AndroidManifest.xml"'
assert a in s
b = """sed -e 's/package="sk.parkizmus.admin"/package="sk.parkizmus.admin.managers"/' -e 's/sk.parkizmus.admin.camera/sk.parkizmus.admin.managers.camera/' -e 's/"[.]MainActivity"/"sk.parkizmus.admin.MainActivity"/' -e 's|@string/app_name|Ovládač Manažéri|' "$HERE/AndroidManifest.xml" > "$WORK/AndroidManifest.xml" """
open(sys.argv[2], "w", encoding="utf-8").write(s.replace(a, b))
EOF
PARK_VERSION_NAME="${PARK_VERSION_NAME:-1.4-preview-managers}" bash "$TMP" "$@"
