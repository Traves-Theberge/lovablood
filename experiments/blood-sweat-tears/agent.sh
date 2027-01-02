#!/bin/sh
# agent.sh NAME BUG RUN BRIEF: what Sweat starts for each drip. The first drip puts the bug in, always the same
# one. Every later drip is Claude Code, with Sweat's brief, which has the output of the failed check.
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/env.sh"
name=$1 bug=$2 run=$3 brief=$4
n=$(($(cat "$run/drips" 2>/dev/null || echo 0) + 1)); echo $n > "$run/drips"
if [ $n = 1 ]; then
  change "$name" "$bug" > "$run/bug.txt" 2>&1; code=$?
  # The bug is in when Lovablood took the wrong rounding, or keeps the change that doesn't compile.
  case $bug-$code-$(waiting "$name") in rounding-0-no|compile-1-yes) touch "$run/bug-is-in" ;; esac
  exit 0
fi
# Without the bug there is nothing to repair, and repair.sh counts the run as failed.
[ -f "$run/bug-is-in" ] || exit 0

# Lovablood's server doesn't need the sign-in, so it is not passed on.
cat > "$run/mcp.json" <<JSON
{"mcpServers":{"lovablood":{"command":"env","args":["-u","CLAUDE_CODE_OAUTH_TOKEN","-u","ANTHROPIC_API_KEY","LOVABLOOD_HOME=$LOVABLOOD_HOME","LOVABLOOD_PORT=$LOVABLOOD_PORT","LOVABLOOD_TOOLCHAIN=$LOVABLOOD_TOOLCHAIN","$LOB","mcp"]}}}
JSON
T=mcp__lovablood__
start=$(date +%s%N)
# --tools ""            none of Claude Code's own tools: no shell, no files, no web
# --strict-mcp-config   no MCP server but the one in mcp.json
# --setting-sources ""  no settings, hooks or permissions of yours
# --allowedTools        five of Lovablood's tools. With -p nobody can say yes to another one
claude -p --model "$MODEL" --tools "" --strict-mcp-config --mcp-config "$run/mcp.json" --setting-sources "" \
  --allowedTools "${T}blood_guide,${T}blood_lookup,${T}read_app,${T}change_app,${T}app_status" \
  --max-budget-usd 1 --output-format stream-json --verbose < "$brief" > "$run/claude-$n.jsonl" 2> "$run/claude-$n.err"
echo $((($(date +%s%N) - start) / 1000000)) >> "$run/claude-ms"
# What Claude Code itself says it had. Anything but Lovablood's tools ends the run as a failure.
tools=$(grep -m1 '"subtype":"init"' "$run/claude-$n.jsonl" | grep -o '"tools":\[[^]]*\]')
if [ -z "$tools" ] || echo "$tools" | sed 's/"tools"://' | grep -o '"[^"]*"' | grep -qv "^\"$T"; then
  echo "$tools" > "$run/other-tools"
fi
