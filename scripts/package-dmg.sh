#!/usr/bin/env bash
# Requires macOS, Swift and dmgbuild 2.0.0 on PATH.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
app="${1:-$root/build/AirTrackpad.app}"
command -v dmgbuild >/dev/null || { echo 'Install dmgbuild==2.0.0 in a virtual environment first.' >&2; exit 1; }
codesign --verify --strict --deep "$app"
info="$app/Contents/Info.plist"
[[ "$(plutil -extract CFBundleIdentifier raw "$info")" == com.airtrackpad.app ]]
[[ "$(lipo -archs "$app/Contents/MacOS/AirTrackpad")" == arm64 ]]
version="$(plutil -extract CFBundleShortVersionString raw "$info")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
name="AirTrackpad-v$version-macOS-arm64.dmg"
stage="$(mktemp -d)"
mount="$stage/mounted"
device=""
cleanup() {
    if [[ -n "$device" ]]; then
        hdiutil detach "$device" || return 1
    fi
    rm -rf "$stage"
}
trap cleanup EXIT
ditto "$app" "$stage/AirTrackpad.app"
cd "$stage"
swift "$root/scripts/dmg/background.swift"
dmgbuild -s "$root/scripts/dmg/layout.py" AirTrackpad "$name"
hdiutil verify "$name" >/dev/null
mkdir "$mount"
hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "$mount" -plist "$name" > attached.plist
device="$mount"
[[ "$(readlink "$mount/Applications")" == /Applications ]]
[[ -f "$mount/.DS_Store" && -s "$mount/AirTrackpad.app/Contents/Resources/web/connection-monitor.js" ]]
codesign --verify --strict --deep "$mount/AirTrackpad.app"
ditto "$mount/AirTrackpad.app" "$stage/test/AirTrackpad.app"
codesign --verify --strict --deep "$stage/test/AirTrackpad.app"
diff -qr AirTrackpad.app test/AirTrackpad.app
hdiutil detach "$device"
device=""
mkdir -p "$root/build"
cp "$name" "$root/build/"
cd "$root/build"
shasum -a 256 "$name" > "$name.sha256"
shasum -a 256 -c "$name.sha256"
