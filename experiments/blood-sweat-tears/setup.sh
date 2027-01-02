#!/bin/sh
# Gets the pinned Blood, Lovablood, Sweat and Tears, and builds them, all in work/.
set -eu
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/env.sh"
umask 022
[ "$(uname -s)-$(uname -m)" = Linux-x86_64 ] || { echo "This was only tried on Linux x86_64." >&2; exit 1; }
for c in git curl clang wasm-ld bwrap perl; do command -v $c >/dev/null || { echo "Missing: $c. See the README." >&2; exit 1; }; done

get() { # get FOLDER ADDRESS COMMIT
  [ -d "$WORK/$1/.git" ] || git init -q "$WORK/$1"
  git -C "$WORK/$1" fetch -q --depth 1 "$2" "$3"
  git -C "$WORK/$1" checkout -q --force "$3"
}
mkdir -p "$WORK"
get lovablood https://github.com/adirbenyossef/lovablood "$LOVABLOOD_COMMIT"
get sweat https://github.com/hgenix20/sweat "$SWEAT_COMMIT"
get tears https://github.com/hgenix20/tears "$TEARS_COMMIT"

# A home of its own, because the installer also makes its version the default one.
mkdir -p "$WORK/home"
[ -x "$LOVABLOOD_TOOLCHAIN/blood" ] || HOME=$WORK/home sh "$WORK/lovablood/scripts/install-blood.sh" > /dev/null
(cd "$WORK/sweat/src" && blood build sweat.main -o ../sweat)
(cd "$WORK/tears/src" && blood build tears.main -o ../tears)
BLOOD=$LOVABLOOD_TOOLCHAIN/blood sh "$WORK/lovablood/scripts/build.sh"
echo "Ready. Next: ./demo.sh, which needs no AI."
