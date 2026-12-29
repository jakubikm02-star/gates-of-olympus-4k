#!/usr/bin/env bash
# Vytvorí nový kľúč ovládača mimo repozitára a vypíše SQL príkaz len s jeho SHA-256.
# Postup výmeny: 1) admin-android/new-token.sh  2) admin-android/build.sh  3) spusti vypísané SQL  4) nainštaluj nové APK.
set -euo pipefail
SEC="${PARK_SECRETS:-/workspace/ult184-admin/keystore}"
umask 077
mkdir -p "$SEC"
[ -f "$SEC/admin-token" ] && mv "$SEC/admin-token" "$SEC/admin-token.old"
openssl rand -hex 32 | tr -d '\n' > "$SEC/admin-token"
echo "select park_admin.set_token_hash('$(sha256sum < "$SEC/admin-token" | cut -d' ' -f1)');"
