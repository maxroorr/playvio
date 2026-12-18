#!/bin/bash
# Fetches the unmodified mpv + FFmpeg libraries from the mpv-android project.
set -e
cd "$(dirname "$0")/.."; T=2026-09-17; D=$(mktemp -d)
gh release download $T -R mpv-android/mpv-android -p '*universal*.apk' -D $D
A=$(ls $D/*default*universal*.apk 2>/dev/null | head -1); A=${A:-$(ls $D/*.apk | head -1)}; sha256sum $A
mkdir -p android/libs; unzip -qo $A 'lib/*/*.so' -d $D; cp -r $D/lib/{arm64-v8a,armeabi-v7a,x86_64} android/libs/; ls -R android/libs | head -40
