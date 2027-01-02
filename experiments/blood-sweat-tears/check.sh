#!/bin/sh
# check.sh NAME: what Sweat runs after each try. It passes when no broken change is waiting, and the independent
# check passes on the app.
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/env.sh"
# Lovablood keeps a change that doesn't compile aside, so the folder alone wouldn't show it. An edit that changes
# nothing makes Lovablood prove the waiting change again and print its errors.
case $(waiting "$1") in
  no) ;;
  yes)
    echo "Lovablood refused the last change to $1, and it is still waiting:"
    change "$1" nothing
    exit 1 ;;
  *) echo "Lovablood did not say whether a change to $1 is waiting."; exit 1 ;;
esac
cd "$LOVABLOOD_HOME/$1" && blood test -k accept.
