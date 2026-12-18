#!/bin/bash
# Opens the real app on an emulator, plays real files and keeps pictures and logs.
O=${1:-shots}; mkdir -p $O; P=com.nexora.playvio; S=/sdcard
shot(){ adb exec-out screencap -p > $O/$1.png; }
tap(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb exec-out cat /sdcard/u.xml > $O/u.xml; python3 - "$1" $O/u.xml <<'PY' | { read -r x y && adb shell input tap $x $y || echo "NO $1"; }
import re,sys
s=open(sys.argv[2],encoding='utf8',errors='ignore').read()
for n in re.findall(r'<node [^>]*>',s):
    t=re.search(r' text="([^"]*)"',n).group(1)+'|'+re.search(r'content-desc="([^"]*)"',n).group(1)
    if re.search(sys.argv[1],t):
        a,b,c,d=map(int,re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',n).groups())
        if c>a and d>b: print((a+c)//2,(b+d)//2); break
PY
}
adb shell settings put global window_animation_scale 0
adb shell settings put secure immersive_mode_confirmations confirmed
for i in $(seq 40); do adb shell "mkdir -p $S/Movies/PlayvioTest && touch $S/Movies/PlayvioTest/x && rm $S/Movies/PlayvioTest/x" && break; sleep 3; done; sleep 8
adb shell mkdir -p $S/Movies/PlayvioTest $S/Music/PlayvioTest; adb push media/. $S/Movies/PlayvioTest/ >/dev/null; adb push music/. $S/Music/PlayvioTest/ >/dev/null
for f in $(cd media && ls); do adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://$S/Movies/PlayvioTest/$f >/dev/null; done
for f in $(cd music && ls); do adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://$S/Music/PlayvioTest/$f >/dev/null; done
adb shell content call --uri content://media/ --method scan_volume --arg external_primary >/dev/null 2>&1; sleep 10; adb install -g app.apk || exit 1; adb logcat -c
adb shell am start -W -n $P/.MainActivity; sleep 14; shot 01-home
tap '(^|[|])Videos'; sleep 3; shot 02-videos; tap '^Music'; sleep 3; shot 03-music; tap '^Home'; sleep 2
ID=$(adb shell content query --uri content://media/external/video/media --projection _id:_display_name | tr -d '\r' | grep -i Copper | grep -oE '_id=[0-9]+' | head -1 | cut -d= -f2); echo "video id $ID"
adb shell am start -a android.intent.action.VIEW -d content://media/external/video/media/$ID -t video/mp4 -n $P/.MainActivity --grant-read-uri-permission; sleep 9; shot 04-play
adb shell input tap 400 300; sleep 1; shot 05-controls; sleep 5; shot 06-later
adb shell dumpsys media_session | grep -A12 PLAYVIO | head -30 > $O/session.txt
adb shell input keyevent KEYCODE_MEDIA_PAUSE; sleep 2; shot 07-paused; adb shell input keyevent KEYCODE_MEDIA_PLAY; sleep 1
adb shell input keyevent KEYCODE_HOME; sleep 4; shot 08-pip
adb shell am start -n $P/.MainActivity; sleep 4; adb shell input keyevent KEYCODE_BACK; sleep 3; shot 09-back; sleep 9; shot 09b-back-later
adb shell am start -a android.intent.action.VIEW -d "https://raw.githubusercontent.com/$GITHUB_REPOSITORY/main/site/m/ocean.mp4" -n $P/.MainActivity; sleep 10; shot 10-stream
adb shell input keyevent KEYCODE_BACK; sleep 2
tap '(^|[|])Music$'; sleep 2; tap 'Golden|Paper|Slow'; sleep 6; shot 11-song
adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell cmd statusbar expand-notifications; sleep 2; shot 12-notification; adb shell cmd statusbar collapse
adb shell dumpsys media_session | grep -A12 PLAYVIO | head -30 >> $O/session.txt
adb logcat -d > $O/log.txt; grep -E "FATAL|AndroidRuntime|chromium.*(Error|error)|UnsatisfiedLink|E/mpv|F libc|F DEBUG" $O/log.txt | head -80 > $O/errors.txt
adb shell pidof $P > $O/pid.txt || echo none > $O/pid.txt; cat $O/errors.txt $O/session.txt $O/pid.txt; true
