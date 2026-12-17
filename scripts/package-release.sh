#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="${ROOT_DIR}/build"
cd "${ROOT_DIR}"
"${ROOT_DIR}/scripts/build-app.sh"

APP_DIR="${BUILD_DIR}/AirTrackpad.app"
VERSION="v$(plutil -extract CFBundleShortVersionString raw "${APP_DIR}/Contents/Info.plist")"
if [[ "${1:-$VERSION}" != "$VERSION" ]]; then
  echo "Expected $VERSION from Info.plist, got $1" >&2
  exit 1
fi
if [[ "$(lipo -archs "${APP_DIR}/Contents/MacOS/AirTrackpad")" != "arm64" ]]; then
  echo "The macOS-arm64 archive requires an arm64 build." >&2
  exit 1
fi
ZIP_NAME="AirTrackpad-${VERSION}-macOS-arm64.zip"
ZIP_PATH="${BUILD_DIR}/${ZIP_NAME}"

echo "==> Creating release archive ${ZIP_PATH}..."
rm -f "${ZIP_PATH}" "${BUILD_DIR}/SHA256SUMS.txt"
ditto -c -k --sequesterRsrc --keepParent "${BUILD_DIR}/AirTrackpad.app" "${ZIP_PATH}"

echo "==> Computing SHA-256 checksum..."
(
  cd "${BUILD_DIR}"
  shasum -a 256 "${ZIP_NAME}" > SHA256SUMS.txt
)

echo "==> Copying app icon to docs/assets/icon-512.png..."
mkdir -p "${ROOT_DIR}/docs/assets"
cp "${BUILD_DIR}/AirTrackpad.app/Contents/Resources/web/icon-512.png" "${ROOT_DIR}/docs/assets/icon-512.png"

echo "==> Release artifacts ready:"
cat "${BUILD_DIR}/SHA256SUMS.txt"
