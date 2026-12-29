#!/bin/sh
# Runs both browser engines side by side: sh tests/browser/both.sh [same options as run.js]
out=$(mktemp -d)
node tests/browser/run.js webkit "$@" > "$out/webkit" 2>&1 & a=$!
node tests/browser/run.js chromium "$@" > "$out/chromium" 2>&1 & b=$!
wait $a; x=$?; wait $b; y=$?
cat "$out/webkit" "$out/chromium"
rm -r "$out"
exit $((x + y))
