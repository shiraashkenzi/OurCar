#!/usr/bin/env bash
set -euo pipefail
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Android SDK missing}}"
TOOLS="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
SRC="app/src/main"
WORK="$PWD/sdk-build"
mkdir -p "$WORK/classes" "$WORK/dex" "$PWD/dist"
rm -f "$WORK/resources.zip" "$WORK/unsigned.apk" "$WORK/aligned.apk" "$PWD/dist/OurCar.apk"
"$TOOLS/aapt2" compile --dir "$SRC/res" -o "$WORK/resources.zip"
"$TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$SRC/AndroidManifest.xml" \
  --min-sdk-version 23 --target-sdk-version 34 --version-code 11 --version-name 1.1.0 \
  -A "$SRC/assets" -o "$WORK/unsigned.apk" "$WORK/resources.zip"
javac --release 8 -classpath "$ANDROID_JAR" -d "$WORK/classes" \
  "$SRC/java/il/ourcar/family/MainActivity.java"
jar cf "$WORK/classes.jar" -C "$WORK/classes" .
"$TOOLS/d8" --min-api 23 --lib "$ANDROID_JAR" --output "$WORK/dex" "$WORK/classes.jar"
zip -j "$WORK/unsigned.apk" "$WORK/dex/classes.dex"
"$TOOLS/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
if [ ! -f "$WORK/debug.keystore" ]; then
  keytool -genkeypair -keystore "$WORK/debug.keystore" -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Android Debug,O=Android,C=US"
fi
"$TOOLS/apksigner" sign --ks "$WORK/debug.keystore" --ks-key-alias androiddebugkey \
  --ks-pass pass:android --key-pass pass:android --out "$PWD/dist/OurCar.apk" "$WORK/aligned.apk"
"$TOOLS/apksigner" verify --verbose "$PWD/dist/OurCar.apk"
"$TOOLS/aapt2" dump badging "$PWD/dist/OurCar.apk"
unzip -t "$PWD/dist/OurCar.apk"
sha256sum "$PWD/dist/OurCar.apk"
