#!/usr/bin/env sh
# Builds the demo, then checks Blood Oath through the real server from an empty database:
# sign-up, the confirmation letter, sign-out, a refused wrong password, sign-in, and sign-out again.
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$DIR"

BLOOD_BIN="${BLOOD:-}"
if [ -z "$BLOOD_BIN" ]; then
    if [ -x "$HOME/.blood/toolchains/v0.0.30/blood" ]; then
        BLOOD_BIN="$HOME/.blood/toolchains/v0.0.30/blood"
    else
        BLOOD_BIN="blood"
    fi
fi
export BLOOD_TOOLCHAIN="${BLOOD_TOOLCHAIN:-local}"

PORT="${PORT:-8787}"
BASE="http://localhost:$PORT"
EMAIL="ada@example.com"
PASSWORD="correct horse battery"
WORK=$(mktemp -d "${TMPDIR:-/tmp}/blood-oath-demo.XXXXXX")
DATA="$WORK/data"
LOG="$WORK/server.log"
JAR="$WORK/cookies.txt"
BODY="$WORK/body"
PID=""

cleanup() {
    if [ -n "$PID" ]; then kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true; fi
    rm -rf "$WORK"
}
trap cleanup EXIT INT TERM

say() { printf '%s\n' "$*"; }

fail() {
    say "FAIL: $*" >&2
    if [ -f "$LOG" ]; then
        say "--- server log (tail) ---" >&2
        tail -n 30 "$LOG" >&2 || true
    fi
    exit 1
}

expect_status() {
    desc="$1"
    want="$2"
    got="$3"
    [ "$got" = "$want" ] || fail "$desc: expected HTTP $want, got $got"
    say "  ok: $desc (HTTP $got)"
}

post() {
    curl -sS -o "$BODY" -w '%{http_code}' -c "$JAR" -b "$JAR" \
        -H 'Content-Type: application/json' -H "Origin: $BASE" -H 'Sec-Fetch-Site: same-origin' \
        --data-binary "$2" "$BASE$1"
}

get() {
    curl -sS -o "$BODY" -w '%{http_code}' -c "$JAR" -b "$JAR" "$BASE$1"
}

if [ "${SKIP_BUILD:-0}" != "1" ]; then
    say "==> Building (BLOOD=$BLOOD_BIN)"
    BLOOD="$BLOOD_BIN" ./build.sh >"$WORK/build.log" 2>&1 || {
        tail -n 40 "$WORK/build.log" >&2 || true
        fail "build failed"
    }
    say "  ok: build"
fi

[ -x ./dist/server ] || fail "dist/server is missing, run ./build.sh first"
[ -f ./dist/public/app.wasm ] || fail "dist/public/app.wasm is missing, run ./build.sh first"

say "==> Starting the server with an empty database on $BASE"
if curl -sS -o /dev/null --max-time 1 "$BASE/api/auth/session" 2>/dev/null; then
    fail "something is already answering on $BASE; set PORT to a free port, for example PORT=8788 ./check.sh"
fi
HEART_DIR="$DATA" ./dist/server "$PORT" >"$LOG" 2>&1 &
PID=$!

i=0
while [ "$i" -lt 80 ]; do
    if curl -sS -o /dev/null "$BASE/api/auth/session" 2>/dev/null; then break; fi
    kill -0 "$PID" 2>/dev/null || fail "the server stopped before answering on $BASE"
    i=$((i + 1))
    sleep 0.1
done
[ "$i" -lt 80 ] || fail "the server did not answer on $BASE (is port $PORT free?)"
say "  ok: server is up (data in a fresh temporary folder)"

say "==> Sign up as $EMAIL"
status=$(post /api/auth/sign-up/email "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"name\":\"Ada\"}")
expect_status "sign-up is accepted" 204 "$status"

i=0
TOKEN=""
while [ "$i" -lt 50 ]; do
    TOKEN=$(sed -n 's/.*#token=\([A-Za-z0-9_-]*\).*/\1/p' "$LOG" | tail -n 1)
    [ -n "$TOKEN" ] && break
    i=$((i + 1))
    sleep 0.1
done
[ -n "$TOKEN" ] || fail "the confirmation link was not printed in the server's terminal output"
grep -q "to $EMAIL: Confirm your address" "$LOG" || fail "the confirmation letter was not addressed to $EMAIL"
say "  ok: the server printed the confirmation letter for $EMAIL with a link"

say "==> Confirm the account with the token from the letter"
status=$(post /api/auth/sign-up/confirm "{\"token\":\"$TOKEN\",\"password\":\"$PASSWORD\"}")
expect_status "confirming opens a session" 200 "$status"
grep -q "$EMAIL" "$BODY" || fail "confirmation did not return $EMAIL"
status=$(get /api/auth/session)
expect_status "the session cookie answers who is signed in" 200 "$status"
grep -q "$EMAIL" "$BODY" || fail "the session did not name $EMAIL"

say "==> Sign out"
status=$(post /api/auth/sign-out '{}')
expect_status "sign-out clears the session" 204 "$status"
status=$(get /api/auth/session)
expect_status "nobody is signed in after sign-out" 401 "$status"

say "==> A wrong password is refused"
status=$(post /api/auth/sign-in/email "{\"email\":\"$EMAIL\",\"password\":\"wrong password!\"}")
expect_status "wrong password is refused" 401 "$status"
grep -q '"InvalidCredentials"' "$BODY" || fail "refusal was not InvalidCredentials: $(cat "$BODY")"
status=$(get /api/auth/session)
expect_status "a refused sign-in leaves nobody signed in" 401 "$status"

say "==> Sign in again with the right password"
status=$(post /api/auth/sign-in/email "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")
expect_status "the right password signs in" 200 "$status"
grep -q "$EMAIL" "$BODY" || fail "sign-in did not return $EMAIL"
status=$(get /api/auth/session)
expect_status "the new session cookie answers who is signed in" 200 "$status"
grep -q "$EMAIL" "$BODY" || fail "the session did not name $EMAIL"

say "==> Sign out again"
status=$(post /api/auth/sign-out '{}')
expect_status "the second sign-out clears the session" 204 "$status"
status=$(get /api/auth/session)
expect_status "nobody is signed in after the second sign-out" 401 "$status"

say "PASS: Blood Oath sign-up, confirmation, sign-in, sign-out and wrong-password refusal all worked."
