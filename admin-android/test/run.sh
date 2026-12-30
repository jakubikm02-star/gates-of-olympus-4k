#!/usr/bin/env bash
# Testy natívneho jadra editora na bežnej JVM, s haldou obmedzenou na 48 MB.
set -euo pipefail
H="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="${PARK_JAVA:-/mnt/bot/box/jdk17}/bin:$PATH"
O="$(mktemp -d)"; trap 'rm -rf "$O"' EXIT
javac -nowarn -encoding UTF-8 -d "$O" "$H/src/sonic/Sonic.java" "$H/src/sk/parkizmus/admin/Engine.java" "$H/test/sk/parkizmus/admin/EngineTest.java"
java -Xmx48m -cp "$O" sk.parkizmus.admin.EngineTest
