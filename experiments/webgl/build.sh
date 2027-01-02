#!/bin/sh
# Checks, tests, and builds the WebGL cube experiment using this repo's `vein/` and `starter/`.
# Needs Blood 0.0.30 (https://blood-lang.org), clang 16+, and wasm-ld. No AI key is needed.
set -eu
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
BLOOD=${BLOOD:-blood}
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT

# The app is a normal Lovablood app. The one extra package, `webroot`, is the browser build root:
# it is the only package that declares the wasm-only `--allow-undefined` flag, so the shared
# `web` package can still be tested natively (clang doesn't know that flag).
cp -R "$ROOT/starter/." "$STAGE/"
rm -rf "$STAGE/app" "$STAGE/webroot"
cp -R "$DIR/app" "$STAGE/app"
cp -R "$ROOT/vein" "$STAGE/vein"
mkdir -p "$STAGE/webroot"
cat > "$STAGE/webroot/package.blood" <<'EOF'
Package {
    name: "webroot"
    deps: [
        Dep { name: "app" }
        Dep { name: "vein" }
        Dep { name: "webgl", source: .Git { url: "https://github.com/yusakman/blood-webgl", tag: "v0.2.0" }, allow_ffi: true }
    ]
    ffi: Ffi { symbols: ["vein_*", "gl_*"], common: Link { ld_flags: ["--allow-undefined"] } }
}
EOF
sed 's/^namespace web$/namespace webroot/' "$STAGE/web/web.blood" > "$STAGE/webroot/web.blood"
sed 's/^namespace web$/namespace webroot/' "$DIR/web/paint.blood" > "$STAGE/webroot/paint.blood"
sed 's/members: \[/members: ["webroot", /' "$STAGE/workspace.blood" > "$STAGE/workspace.blood.new"
mv "$STAGE/workspace.blood.new" "$STAGE/workspace.blood"

cd "$STAGE"
"$BLOOD" pkg lock
"$BLOOD" pkg fetch
"$BLOOD" check
"$BLOOD" test

rm -rf "$DIR/dist"
mkdir -p "$DIR/dist/public"
"$BLOOD" build webroot --cdylib --target wasm32-unknown-unknown -o "$DIR/dist/public/app.wasm"
cp "$STAGE/vein/host.js" "$STAGE/app/style.css" "$DIR/dist/public/"
cp "$DIR/index.html" "$DIR/dist/public/index.html"

echo "PASS: experiments/webgl checked, tested, and built into experiments/webgl/dist/"
echo "Start it with: node experiments/webgl/serve.mjs"
