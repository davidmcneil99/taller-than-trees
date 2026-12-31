#!/usr/bin/env bash
# Builds the Android app: app/build/TallerThanTrees.apk
#   bash app/build_apk.sh              (run from the project folder)
# Needs: a JDK, and from Ubuntu's archive: aapt apksigner zipalign android-sdk-platform-23 dalvik-exchange
set -euo pipefail
cd "$(dirname "$0")"
AJAR=/usr/lib/android-sdk/platforms/android-23/android.jar
SRC=android; OUT=build; KS=keystore/taller-than-trees.jks; KP=keystore/password.txt
python3 build_www.py
rm -rf "$OUT/gen" "$OUT/classes" "$OUT/stubs" "$OUT/dex" "$OUT"/*.apk; mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/stubs" "$OUT/dex" keystore
# the key that signs the app: made once and kept, because Android only installs an update over an app signed with the same key
if [ ! -f "$KS" ]; then
  head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24 > "$KP"; chmod 600 "$KP"
  keytool -genkeypair -keystore "$KS" -storetype PKCS12 -alias taller -keyalg RSA -keysize 2048 -validity 10950 -storepass "$(cat "$KP")" -keypass "$(cat "$KP")" -dname "CN=Taller Than Trees" >/dev/null 2>&1
  chmod 600 "$KS"
fi
aapt package -f -m -J "$OUT/gen" -M "$SRC/AndroidManifest.xml" -S "$SRC/res" -I "$AJAR"
# names that joined Android after the library this is built against: compiled apart, and left out of the app
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$AJAR" -d "$OUT/stubs" $(find "$SRC/stubs" -name '*.java') 2>&1 | grep -v "^Picked up\|^Note:" || true
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$AJAR" -classpath "$OUT/stubs" -d "$OUT/classes" $(find "$SRC/java" "$OUT/gen" -name '*.java') 2>&1 | grep -v "^Picked up\|^Note:" || true
test ! -e "$OUT/classes/android"
test -f "$OUT/classes/app/tallerthantrees/game/MainActivity.class"
dalvik-exchange --dex --min-sdk-version=26 --output="$OUT/dex/classes.dex" "$OUT/classes" 2>&1 | grep -v "^Picked up" || true
test -s "$OUT/dex/classes.dex"
aapt package -f -M "$SRC/AndroidManifest.xml" -S "$SRC/res" -A www -I "$AJAR" -F "$OUT/unaligned.apk"
(cd "$OUT/dex" && aapt add ../unaligned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/unaligned.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KS" --ks-key-alias taller --ks-pass "file:$KP" --min-sdk-version 26 --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$OUT/TallerThanTrees.apk" "$OUT/aligned.apk" 2>&1 | grep -v "^Picked up" || true
rm -f "$OUT/unaligned.apk" "$OUT/aligned.apk" "$OUT"/*.idsig
apksigner verify --verbose --min-sdk-version 26 "$OUT/TallerThanTrees.apk" 2>&1 | grep -v "^Picked up" | head -8
ls -la "$OUT/TallerThanTrees.apk" | awk '{print $5 " bytes  " $9}'
