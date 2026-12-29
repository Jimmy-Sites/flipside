#!/bin/sh
# Runs both browser engines side by side: sh tests/browser/both.sh [same options as run.js]
# More than two parts at once overloads a 16 GB computer and causes false failures.
out=$(mktemp -d)
node tests/browser/run.js webkit "$@" > "$out/webkit" 2>&1 & a=$!
node tests/browser/run.js chromium "$@" > "$out/chromium" 2>&1 & b=$!
bad=0; wait $a || bad=1; wait $b || bad=1
cat "$out/webkit" "$out/chromium"
rm -r "$out"
exit $bad
