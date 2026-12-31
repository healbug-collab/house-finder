#!/usr/bin/env bash
# Capacitor 기본 틀에 이 앱의 설정을 덮어 안드로이드 프로젝트를 만든다.
set -euo pipefail
[ -d android ] || npx cap add android
A=android/app
cp android-custom/MainActivity.java $A/src/main/java/kr/site/jghouse/
cp android-custom/AndroidManifest.xml $A/src/main/AndroidManifest.xml
cp android-custom/app-build.gradle $A/build.gradle
base64 -d android-custom/keystore.b64 > $A/jghouse.keystore
R=$A/src/main/res
rm -f $R/drawable*/splash.png
cp android-custom/splash.xml $R/drawable/splash.xml
sed -i 's/#FFFFFF/#9C3520/' $R/values/ic_launcher_background.xml
cp -r android-custom/res/. $R/
npx cap sync android
