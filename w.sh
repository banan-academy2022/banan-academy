#!/data/data/com.termux/files/usr/bin/bash
# تثبيت مُرسِل واتساب أكاديمية بنان الإبداعية على Termux ثم تشغيله
set -e
export DEBIAN_FRONTEND=noninteractive
O="-y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confnew"
if ! command -v node >/dev/null; then
echo "== 1/3 تحديث Termux (بضع دقائق) =="
pkg update -y </dev/null
apt-get $O full-upgrade </dev/null
echo "== 2/3 تثبيت البرامج =="
apt-get $O install nodejs-lts curl </dev/null
fi
echo "== 3/3 تنزيل المُرسِل =="
mkdir -p ~/banan-wa && cd ~/banan-wa
B=https://banan-academy.com/wa-bot
for f in package.json bot.js start.sh; do curl -fsSL "$B/$f" -o "$f"; done
chmod +x start.sh
# ربط لم يكتمل: نبدأ برمز جديد
if [ -f wa-auth/creds.json ] && ! grep -Eq '"registered": *true' wa-auth/creds.json; then rm -rf wa-auth; fi
npm install --omit=dev --no-audit --no-fund </dev/null
mkdir -p ~/.termux/boot
printf '#!/data/data/com.termux/files/usr/bin/bash\ntermux-wake-lock\nbash ~/banan-wa/start.sh > ~/banan-wa/log.txt 2>&1\n' > ~/.termux/boot/banan-wa.sh
chmod +x ~/.termux/boot/banan-wa.sh
echo ""
echo "== تم التثبيت. يبدأ التشغيل الآن =="
exec bash ~/banan-wa/start.sh
