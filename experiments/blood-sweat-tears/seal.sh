#!/bin/sh
# seal.sh RUN ARGUMENTS: Tears, with the time of each seal written down.
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/env.sh"
run=$1; shift
start=$(date +%s%N)
"$TEARS" "$@"; code=$?
[ "$1" != seal ] || echo $((($(date +%s%N) - start) / 1000000)) >> "$run/seal-ms"
exit $code
