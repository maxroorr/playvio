#!/bin/bash
# Rewrites the interface so WebView 70 and newer can run it.
set -e
cd "$(dirname "$0")/.."; rm -rf android/webui; mkdir -p android/webui
for f in app logo icons; do npx -y esbuild@0.25.0 ui/$f.js --target=chrome70 --charset=utf8 --outfile=android/webui/$f.js --log-level=warning; done
npx -y esbuild@0.25.0 ui/app.css --target=chrome70 --charset=utf8 --outfile=android/webui/app.css --log-level=warning
cp ui/index.html ui/*.woff2 android/webui/
