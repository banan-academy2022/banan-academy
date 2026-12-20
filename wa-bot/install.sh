#!/data/data/com.termux/files/usr/bin/bash
# تثبيت مُرسِل واتساب أكاديمية بنان الإبداعية على Termux
set -e
pkg update -y && pkg install -y nodejs-lts curl
mkdir -p ~/banan-wa && cd ~/banan-wa
B=https://raw.githubusercontent.com/banan-academy2022/banan-academy/main/wa-bot
for f in package.json bot.js start.sh; do curl -fsSL "$B/$f" -o "$f"; done
chmod +x start.sh
npm install --omit=dev --no-audit --no-fund
mkdir -p ~/.termux/boot
printf '#!/data/data/com.termux/files/usr/bin/bash\ntermux-wake-lock\nbash ~/banan-wa/start.sh > ~/banan-wa/log.txt 2>&1\n' > ~/.termux/boot/banan-wa.sh
chmod +x ~/.termux/boot/banan-wa.sh
echo ""
echo "✓ تم التثبيت. للتشغيل الآن اكتب:  bash ~/banan-wa/start.sh"
