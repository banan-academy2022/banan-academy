#!/data/data/com.termux/files/usr/bin/bash
# تشغيل دائم لمُرسِل واتساب بنان (يعيد التشغيل تلقائيًا إذا توقف)
cd ~/banan-wa
termux-wake-lock 2>/dev/null
while true; do
  node bot.js
  code=$?
  if [ $code -eq 2 ]; then echo "انفصل الربط — احذف wa-auth وشغّل من جديد"; rm -rf wa-auth; fi
  sleep 10
done
