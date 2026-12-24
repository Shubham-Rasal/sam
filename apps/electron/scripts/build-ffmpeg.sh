#!/bin/bash
# Builds the ffmpeg and ffprobe that ship inside the Mac app, from the official source.
# LGPL only: no --enable-gpl and no --enable-nonfree, so the result may be redistributed.
# (The ffmpeg-static and Remotion binaries are nonfree builds.)
set -euo pipefail
VERSION=7.1.1
OUT="$(cd "$(dirname "$0")/.." && pwd)/.release/bin"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
curl -fsSL --retry 5 --retry-all-errors -o "$WORK/src.tar.gz" "https://github.com/FFmpeg/FFmpeg/archive/refs/tags/n$VERSION.tar.gz"
tar xzf "$WORK/src.tar.gz" -C "$WORK"
cd "$WORK/FFmpeg-n$VERSION"
export MACOSX_DEPLOYMENT_TARGET=12.0
./configure --arch=arm64 --cc=clang --disable-autodetect --disable-doc --disable-debug --disable-ffplay \
  --enable-videotoolbox --enable-audiotoolbox --enable-zlib --enable-securetransport >/dev/null
nice make -j6 ffmpeg ffprobe >/dev/null 2>&1
mkdir -p "$OUT"
strip ffmpeg ffprobe
cp ffmpeg ffprobe "$OUT/"
cp COPYING.LGPLv2.1 "$OUT/LICENSE.ffmpeg"
"$OUT/ffmpeg" -hide_banner -L | head -5
