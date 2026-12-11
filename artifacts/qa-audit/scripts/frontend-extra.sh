#!/bin/sh
set -eu
export HOME=/tmp NEXT_TELEMETRY_DISABLED=1 CI=1
cd /work/source
if [ "$1" = build ]; then
  result=0
  node node_modules/next/dist/bin/next build > /results/build.log 2>&1 || result=$?
  echo "$result" > /results/build.exit
  checked=0
  node node_modules/typescript/bin/tsc --noEmit > /results/typecheck.log 2>&1 || checked=$?
  echo "$checked" > /results/typecheck.exit
  exit "$result"
fi
test "$(cat /results/build.exit)" = 0
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
if [ "$1" = nexo ]; then
  result=0
  timeout 150s node --test --test-reporter=tap tests/integration/nexo-states.mjs > /results/integration-nexo.tap 2>&1 || result=$?
  echo "$result" > /results/integration-nexo.exit
  exit "$result"
fi
for name in activities oidc nexo; do
  case "$name" in
    activities) file=activities-bff.mjs ;;
    oidc) file=oidc-bff.mjs ;;
    nexo) file=nexo-states.mjs ;;
  esac
  result=0
  timeout 100s node --test --test-reporter=tap "tests/integration/$file" > "/results/integration-$name.tap" 2>&1 || result=$?
  echo "$result" > "/results/integration-$name.exit"
done
result=0
export PLAYWRIGHT_JSON_OUTPUT_FILE=/results/e2e.json
timeout 300s node node_modules/@playwright/test/cli.js test --config playwright.release.config.ts --workers 1 --reporter json > /results/e2e.log 2>&1 || result=$?
echo "$result" > /results/e2e.exit
