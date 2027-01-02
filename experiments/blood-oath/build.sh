#!/bin/sh
# Builds the app into dist/. It needs Blood 0.0.30 (https://blood-lang.org), clang 16+ and wasm-ld, not Lovablood.
set -eu
cd "$(dirname "$0")"
BLOOD=${BLOOD:-blood}
"$BLOOD" pkg fetch
"$BLOOD" test
mkdir -p dist/public
"$BLOOD" build web --cdylib --target wasm32-unknown-unknown -o dist/public/app.wasm
"$BLOOD" build server -o dist/server
cp vein/host.js app/style.css dist/public/
# The app's pictures, if it has any.
rm -rf dist/public/pictures
if [ -d app/pictures ]; then cp -R app/pictures dist/public/; fi
echo "Start it with: cd dist && ./server 8080"
