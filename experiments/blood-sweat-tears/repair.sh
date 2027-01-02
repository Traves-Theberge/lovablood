#!/bin/sh
# repair.sh compile|rounding [RUNS]: puts the bug in a fresh app, lets Sweat drive Claude Code until the check
# passes, and has Tears seal the result. It uses your Claude account. Each run adds a line to work/results.csv.
set -eu
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/env.sh"
bug=${1:-}; runs=${2:-1}
case $bug in compile|rounding) ;; *) sed -n '2,3p' "$0"; exit 2 ;; esac
have=$(claude --version 2>/dev/null | cut -d' ' -f1)
[ "$have" = "$CLAUDE_VERSION" ] || { echo "This needs Claude Code $CLAUDE_VERSION, and found: ${have:-none}" >&2; exit 1; }
start_studio
csv=$WORK/results.csv
[ -f "$csv" ] || echo "bug,status,claude_tries,claude_s,seals,seal_s,total_s,cost_usd" > "$csv"
sum() { [ -f "$1" ] && awk '{s+=$1} END {printf "%.1f", s/1000}' "$1" || echo 0; }

failed=0
for i in $(seq "$runs"); do
  name=$bug-$(date +%s)
  run=$WORK/runs/$name; mkdir -p "$run"
  new_app "$name"
  goal="The last change to the Lovablood app \\\"$name\\\" broke it. Find what is wrong in the app and repair it. Use only the lovablood tools. Keep what the app does for people the same otherwise, and keep its tests."
  cat > "$run/plan.json" <<JSON
{
  "package": "$APP",
  "agent": ["sh", "$DIR/agent.sh", "$name", "$bug", "$run", "{brief_file}"],
  "tears": ["sh", "$DIR/seal.sh", "$run"],
  "hydration": 5,
  "minutes": 8,
  "steps": [{ "id": "$bug", "goal": "$goal", "check": ["sh", "$DIR/check.sh", "$name"], "drips": 4 }]
}
JSON
  start=$(date +%s%N)
  "$SWEAT" run "$run/plan.json" | tee "$run/sweat.txt" || true
  total=$((($(date +%s%N) - start) / 1000000))
  status=$(sed -n 's/^status: //p' "$run/sweat.txt")
  tries=$(cat "$run/claude-ms" 2>/dev/null | wc -l)
  # A seal counts as a repair only if the bug was in, the check noticed it, and Claude Code ran.
  [ "$tries" -gt 0 ] && grep -q "^$bug: drip 1 of .* failed$" "$run/sweat.txt" || status="nothing-repaired"
  [ -f "$run/bug-is-in" ] || status="bug-not-in"
  [ ! -f "$run/other-tools" ] || status=other-tools
  [ "$status" = sealed ] || failed=$((failed + 1))
  cost=$(cat "$run"/claude-*.jsonl 2>/dev/null | grep -o '"total_cost_usd":[0-9.e-]*' | cut -d: -f2 | awk '{s+=$1} END {printf "%.3f", s}')
  seals=$(cat "$run/seal-ms" 2>/dev/null | wc -l)
  echo "$bug,${status:-no-status},$tries,$(sum "$run/claude-ms"),$seals,$(sum "$run/seal-ms"),$(echo $total | awk '{printf "%.1f", $1/1000}'),$cost" | tee -a "$csv"
done
echo "$((runs - failed)) of $runs runs sealed"
[ $failed = 0 ]
