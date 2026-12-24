#!/bin/bash
# Builds out/SAM-arm64.dmg. The file name never changes: the website links to it in the latest release.
# Not signed with an Apple Developer ID, so macOS asks people to allow it the first time.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -x .release/bin/ffmpeg ] || scripts/build-ffmpeg.sh
npx electron-forge package
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -cR out/SAM-darwin-arm64/SAM.app "$STAGE/"
ln -s /Applications "$STAGE/Applications"
rm -f out/SAM-arm64.dmg
hdiutil create -volname SAM -srcfolder "$STAGE" -fs HFS+ -format ULMO -quiet out/SAM-arm64.dmg
hdiutil verify -quiet out/SAM-arm64.dmg
ls -lh out/SAM-arm64.dmg
shasum -a 256 out/SAM-arm64.dmg
