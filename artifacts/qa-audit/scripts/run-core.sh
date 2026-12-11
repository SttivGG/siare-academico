#!/bin/sh
set -eu
export HOME=/tmp MALLOC_ARENA_MAX=2
mkdir /tmp/work
cp -R /source/pom.xml /source/src /tmp/work/
cd /tmp/work
set +e
mvn -B -ntp -o -Dmaven.repo.local=/root/.m2/repository \
  '-DargLine=-javaagent:/tool/jacoco-agent.jar=destfile=/tmp/work/jacoco.exec -XX:ActiveProcessorCount=2 -Xmx430m' \
  -Dproject.build.outputTimestamp=2026-12-03T00:00:00Z verify
status=$?
set -e
for report in target/surefire-reports/TEST-*.xml; do
  [ ! -f "$report" ] || cp "$report" /results/
done
if [ -f jacoco.exec ]; then
  java -jar /tool/jacoco-cli.jar report jacoco.exec --classfiles target/classes \
    --sourcefiles src/main/java --xml /results/jacoco.xml --csv /results/jacoco.csv
fi
if [ -f target/siare-core-0.0.1-SNAPSHOT.jar ]; then
  cp target/siare-core-0.0.1-SNAPSHOT.jar /results/
elif [ "$status" != 0 ]; then
  mvn -B -ntp -o -Dmaven.repo.local=/root/.m2/repository -Dmaven.test.skip=true package
  cp target/siare-core-0.0.1-SNAPSHOT.jar /results/
fi
exit "$status"
