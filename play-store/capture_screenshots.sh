#!/usr/bin/env bash
# Captures Play Store phone screenshots of StegoVault on a running emulator.
# Used by .github/workflows/screenshots.yml; output goes to screenshots/.
set -euo pipefail

APK="android/app/build/outputs/apk/debug/app-debug.apk"
PKG="com.stegovault.android"
OUT="screenshots"
mkdir -p "$OUT"

adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 2; done
sleep 25   # let the launcher and system apps settle (avoids "isn't responding" popups)
# Don't show "X isn't responding" / crash popups at all on this test emulator.
adb shell settings put global hide_error_dialogs 1 || true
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
  dismiss_anr
  adb exec-out screencap -p > "$OUT/$1.png"
  echo "captured $OUT/$1.png"
}

# Tap the first on-screen element whose text (or content description) equals $1.
# Dismiss a system "X isn't responding" popup if one is covering the screen.
dismiss_anr() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null
  if grep -q "isn&apos;t responding\|isn't responding" /tmp/ui.xml; then
    local wxy
    wxy=$(python3 - <<'EOF2'
import re, xml.etree.ElementTree as ET
for n in ET.parse('/tmp/ui.xml').iter('node'):
    if n.get('text') == 'Close app':
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
EOF2
)
    [ -n "$wxy" ] && adb shell input tap $wxy && echo "dismissed a not-responding popup" && sleep 2
  fi
}

tap_text() {
  dismiss_anr
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null
  local xy
  xy=$(python3 - "$1" <<'EOF'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
for n in ET.parse('/tmp/ui.xml').iter('node'):
    labels = [n.get('text') or '', n.get('content-desc') or '']
    if want in labels or any(l.startswith(want + ',') for l in labels):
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

# 4. Hide the message in a real photo and show the "Share your photo" card.
#    Drives the system file picker and save dialog, so every step is best effort.
COVER=src/assets/images/cover_alpine_lake_1795927657840.jpg
dbg() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb pull /sdcard/ui.xml "$OUT/debug_$1.xml" >/dev/null || true; }
swipe_up() { adb shell input swipe 540 1700 540 700 400; sleep 1; }
tap_any() { for t in "$@"; do tap_text "$t" && return 0; done; return 1; }
share_shot() {
  adb push "$COVER" /sdcard/Pictures/alpine_lake.jpg >/dev/null
  adb shell content call --method scan_volume --uri content://media --arg external_primary >/dev/null 2>&1 || true
  sleep 3
  tap_text "Encode" || return 1
  tap_text "Files" || { dbg files_button; return 1; }
  sleep 3
  tap_any "alpine_lake.jpg" "alpine_lake" || {
    # Not in Recent: open the drawer and pick Images
    tap_any "Show roots" "Open navigation drawer"; tap_any "Images"; sleep 2
    tap_any "Pictures"; sleep 2
    tap_any "alpine_lake.jpg" "alpine_lake" || { dbg picker; return 1; }
  }
  sleep 4
  swipe_up
  tap_text "Personal key" || { swipe_up; tap_text "Personal key" || { dbg key; return 1; }; }
  adb shell input text "lake2026"
  adb shell input keyevent 111
  sleep 1
  local found=0
  for i in 1 2 3 4; do swipe_up; tap_text "Encode & Save PNG" && { found=1; break; }; done
  [ $found = 1 ] || { dbg encode_button; return 1; }
  sleep 4
  tap_any "SAVE" "Save" || { dbg save_dialog; return 1; }
  sleep 8
  tap_any "Done" "OK" || { dbg done_dialog; return 1; }
  sleep 2
  for i in 1 2 3 4; do grep -q "Share your photo" /tmp/ui.xml 2>/dev/null && break; swipe_up; adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null; done
  swipe_up
  shot 04_share
}
share_shot || echo "share screenshot skipped (see debug_*.xml)"

ls -la "$OUT"
