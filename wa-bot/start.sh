#!/data/data/com.termux/files/usr/bin/bash
# تشغيل دائم لمُرسِل واتساب بنان: يعيد التشغيل وحده إذا توقف، ويأخذ آخر نسخة عند كل تشغيل
cd ~/banan-wa
termux-wake-lock 2>/dev/null
B=https://banan-academy.com/wa-bot
update() {
  curl -fsSL -m 60 "$B/bot.js" -o new.mjs && node --check new.mjs 2>/dev/null && mv new.mjs bot.js
  curl -fsSL -m 60 "$B/package.json" -o new.json || return
  if ! cmp -s new.json package.json; then cp package.json old.json; mv new.json package.json; npm install --omit=dev --no-audit --no-fund </dev/null || mv old.json package.json; fi
  rm -f new.json new.mjs old.json
}
while true; do
  update
  node bot.js
  code=$?
  if [ $code -eq 2 ]; then echo "انفصل الربط. يبدأ من جديد"; rm -rf wa-auth; fi
  sleep 10
done
