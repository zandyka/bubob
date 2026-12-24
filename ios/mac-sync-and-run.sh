#!/usr/bin/env bash
set -euo pipefail

# Bubob iOS — Mac Helper Script (for both Owner & Mac AI Agent)
# Usage:
#   ./ios/mac-sync-and-run.sh test     # Compile & run BubobTests on iOS Simulator
#   ./ios/mac-sync-and-run.sh deploy   # Build, install & launch on connected iPhone XS Max
#   ./ios/mac-sync-and-run.sh open     # Open ios/Bubob.xcodeproj in Xcode
#
# Optional env overrides (when using a different Mac Apple ID):
#   TEAM_ID=XXXXXXXXXX BUNDLE_ID=com.yourname.bubob ./ios/mac-sync-and-run.sh deploy

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$REPO_ROOT/ios/Bubob.xcodeproj"
SCHEME="Bubob"
DERIVED="$REPO_ROOT/ios/.build-derived"
MODE="${1:-test}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: script ini harus dijalankan di macOS (dengan Xcode terinstall)."
  exit 1
fi

echo "==> Xcode version:"
xcodebuild -version

find_simulator() {
  xcrun simctl list devices available iPhone | grep -E "iPhone .*\([A-F0-9-]+\)" | tail -n 1 | sed -E 's/.*\(([A-F0-9-]+)\).*/\1/'
}

find_physical_iphone() {
  if xcrun devicectl list devices >/dev/null 2>&1; then
    xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /connected|available/ { for (i=1;i<=NF;i++) if ($i ~ /^[A-F0-9-]{20,}$/) { print $i; exit } }'
  fi
}

case "$MODE" in
  test)
    SIM_ID="$(find_simulator || true)"
    if [[ -z "$SIM_ID" ]]; then
      echo "Error: Tidak ditemukan iOS Simulator iPhone. Install iOS Simulator runtime di Xcode → Settings → Platforms."
      exit 1
    fi
    echo "==> Menjalankan build + BubobTests di iOS Simulator ($SIM_ID)..."
    xcodebuild \
      -project "$PROJECT" \
      -scheme "$SCHEME" \
      -destination "platform=iOS Simulator,id=$SIM_ID" \
      -derivedDataPath "$DERIVED" \
      CODE_SIGNING_ALLOWED=NO \
      test
    echo "✅ Build & BubobTests LOLOS!"
    ;;

  deploy)
    DEV_ID="$(find_physical_iphone || true)"
    if [[ -z "$DEV_ID" ]]; then
      echo "⚠️  Tidak ada iPhone terdeteksi lewat USB. Membuka Xcode..."
      open "$PROJECT"
      exit 0
    fi
    echo "==> iPhone terdeteksi: $DEV_ID"
    EXTRA_FLAGS=()
    if [[ -n "${TEAM_ID:-}" ]]; then
      EXTRA_FLAGS+=("DEVELOPMENT_TEAM=$TEAM_ID")
    fi
    if [[ -n "${BUNDLE_ID:-}" ]]; then
      EXTRA_FLAGS+=("PRODUCT_BUNDLE_IDENTIFIER=$BUNDLE_ID")
    fi

    echo "==> Building Bubob.app untuk iPhone ($DEV_ID)..."
    xcodebuild \
      -project "$PROJECT" \
      -scheme "$SCHEME" \
      -destination "id=$DEV_ID" \
      -derivedDataPath "$DERIVED" \
      -allowProvisioningUpdates \
      "${EXTRA_FLAGS[@]}" \
      build

    APP_PATH="$DERIVED/Build/Products/Debug-iphoneos/Bubob.app"
    if [[ ! -d "$APP_PATH" ]]; then
      echo "Error: Bubob.app tidak ditemukan di $APP_PATH"
      exit 1
    fi

    echo "==> Menginstall Bubob.app ke iPhone..."
    xcrun devicectl device install app --device "$DEV_ID" "$APP_PATH"

    FINAL_BUNDLE="${BUNDLE_ID:-com.zandyka.bubob}"
    echo "==> Menjalankan Bubob ($FINAL_BUNDLE) di iPhone..."
    xcrun devicectl device process launch --device "$DEV_ID" "$FINAL_BUNDLE" || true
    echo "✅ Bubob terinstall di iPhone XS Max! Scan QR dari PC Windows (Control Center → Phone)."
    ;;

  open)
    open "$PROJECT"
    ;;

  *)
    echo "Usage: $0 {test|deploy|open}"
    exit 1
    ;;
esac
