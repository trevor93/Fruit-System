#!/usr/bin/env bash
# The app's own classes on Android's framework, without a phone (Robolectric): android/app/src/test.
# Needs the SDK (local.properties) and Java 17. Google's public mirror of Maven Central is asked first: Central answers 429 on shared addresses.
set -euo pipefail
cd "$(dirname "$0")"
init=$(mktemp --suffix=.gradle); trap 'rm -f "$init"' EXIT
cat > "$init" <<'G'
def mirror = 'https://maven-central.storage-download.googleapis.com/maven2'
gradle.beforeSettings { s ->
    s.pluginManagement { repositories { maven { url mirror }; google(); gradlePluginPortal() } }
    s.dependencyResolutionManagement { repositories { maven { url mirror } } }
}
allprojects { tasks.withType(Test).configureEach { systemProperty 'robolectric.dependency.repo.url', mirror } }
G
./gradlew --no-daemon -q -I "$init" testDebugUnitTest
python3 - <<'P'
import glob, sys, xml.etree.ElementTree as E
n = bad = 0
for f in glob.glob('app/build/test-results/testDebugUnitTest/*.xml'):
    for t in E.parse(f).getroot().iter('testcase'):
        no = t.find('failure') is not None or t.find('error') is not None
        n += 1; bad += no; print('FAIL' if no else 'PASS', t.get('name'))
print(f'{n - bad} PASS, {bad} FAIL'); sys.exit(1 if bad or not n else 0)
P
