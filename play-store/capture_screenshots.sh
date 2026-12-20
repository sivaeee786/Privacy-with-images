#!/usr/bin/env bash
# Captures Play Store phone screenshots of StegoVault on a running emulator.
# Used by .github/workflows/screenshots.yml; output goes to screenshots/.
set -euo pipefail

APK="android/app/build/outputs/apk/debug/app-debug.apk"
PKG="com.stegovault.android"
OUT="screenshots"
mkdir -p "$OUT"

adb wait-for-device
# Clean status bar for store screenshots (demo mode: full battery, fixed clock, no notifications).
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter >/dev/null
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 1000 >/dev/null
adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false >/dev/null
adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4 >/dev/null
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false >/dev/null

adb install -r "$APK"
adb shell am start -W -n "$PKG/.MainActivity"
sleep 6

shot() {
  adb exec-out screencap -p > "$OUT/$1.png"
  echo "captured $OUT/$1.png"
}

# Tap the first on-screen element whose text (or content description) equals $1.
tap_text() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null
  local xy
  xy=$(python3 - "$1" <<'EOF'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
for n in ET.parse('/tmp/ui.xml').iter('node'):
    if n.get('text') == want or n.get('content-desc') == want:
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
EOF
)
  if [ -z "$xy" ]; then echo "text not found on screen: $1"; return 1; fi
  adb shell input tap $xy
  sleep 2
}

# 1. Encode tab as it opens
shot 01_encode

# 2. Encode with a secret message typed in
if tap_text "Message"; then
  tap_text "Secret Message" || true
  adb shell input text "Meet%sat%sthe%slake%sat%s6pm"
  adb shell input keyevent 111   # Escape: hide the keyboard
  sleep 2
  shot 02_encode_message
fi

# 3. Decode tab
tap_text "Decode" && shot 03_decode

ls -la "$OUT"
