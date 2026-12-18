#!/bin/bash
# Cloudflare Pages build: adds the download parts, kept on the downloads branch, to the website.
set -e
cd "$(dirname "$0")/.."
rm -rf /tmp/dlb site/dl
git clone -q --depth 1 -b downloads https://github.com/maxroorr/playvio /tmp/dlb
mv /tmp/dlb/dl site/dl
ls -la site/dl
