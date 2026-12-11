#!/bin/sh
set -eu
export HOME=/tmp NEXT_TELEMETRY_DISABLED=1 CI=1
mkdir -p /work/source
cp -R /source/. /work/source/
cd /work/source
if [ "$1" = frontend ]; then
  cp -R /dependencies/node_modules .
  pattern='tests/*.test.mjs'
  include='src/**/*.{ts,tsx,mjs,js}'
else
  ln -s /dependencies/node_modules node_modules
  npm run build > /results/typecheck.log 2>&1
  pattern='test/*.test.mjs'
  include='dist/**/*.js'
fi
test_result=0
node --test --experimental-test-coverage --test-coverage-include="$include" \
  --test-reporter=tap --test-reporter-destination=/results/test.tap \
  --test-reporter=lcov --test-reporter-destination=/results/coverage.lcov $pattern || test_result=$?
echo "$test_result" > /results/test.exit
if [ "$1" = frontend ]; then
  build_result=0
  node node_modules/next/dist/bin/next build > /results/build.log 2>&1 || build_result=$?
  echo "$build_result" > /results/build.exit
  type_result=0
  node node_modules/typescript/bin/tsc --noEmit > /results/typecheck.log 2>&1 || type_result=$?
  echo "$type_result" > /results/typecheck.exit
fi
