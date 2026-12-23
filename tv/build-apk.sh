#!/usr/bin/env bash
# APK universel de HNet TV (ARM 32 + 64 bits). NE PAS lancer sans l'accord du propriétaire.
#   tv/build-apk.sh [--aab]     variables : API_BASE_URL (défaut : site en ligne)
set -euo pipefail
cd "$(dirname "$0")/app"
api="${API_BASE_URL:-https://hnetmedia.vercel.app}"
[[ "$api" =~ ^https:// ]] || { echo "API_BASE_URL doit être en https" >&2; exit 2; }
args=(--release --target-platform android-arm,android-arm64 --dart-define=API_BASE_URL="$api")
if [ "${1:-}" = "--aab" ]; then flutter build appbundle "${args[@]}"; else flutter build apk "${args[@]}"; fi
