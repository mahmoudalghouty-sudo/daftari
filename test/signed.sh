mkdir -p out; adb install Daftari.apk | tee out/log.txt; sleep 15; adb shell am start -W -n app.daftari/.MainActivity | tee -a out/log.txt; sleep 15
adb exec-out screencap -p > out/1.png; adb shell dumpsys activity activities | grep -m1 topResumed | tee -a out/log.txt; adb logcat -d -s AndroidRuntime:E | grep daftari >> out/log.txt || true
