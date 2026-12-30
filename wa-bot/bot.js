// مُرسِل واتساب أكاديمية بنان الإبداعية
// يرتبط برقم واتساب الأكاديمية كـ«جهاز مرتبط»، ويسحب الرسائل المعلّقة من نظام بنان ويرسلها نصًّا عاديًّا.
// لا يحوي أي كلمة سر: المفتاح أدناه مفتاح عام (نفس مفتاح الموقع)، والصلاحية تأتي من موافقة الإدارة على الجهاز.
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from '@whiskeysockets/baileys'
import pino from 'pino'
import fs from 'node:fs'
import http from 'node:http'
import { spawn } from 'node:child_process'
import QRCode from 'qrcode'
import { randomUUID } from 'node:crypto'

const SB = 'https://ftplbjqgbqoqajiovwbz.supabase.co'
const KEY = 'sb_publishable_nZCIZoJakH3WDECS1j1uuw_ekVW_HtC'
const CFG = './banan-config.json'
const POLL = 20_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const now = () => new Date().toLocaleTimeString('en-GB')
const log = (...a) => console.log(`[${now()}]`, ...a)

let cfg = fs.existsSync(CFG) ? JSON.parse(fs.readFileSync(CFG, 'utf8')) : {}
const saveCfg = () => fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2))
if (!cfg.deviceId) { cfg.deviceId = randomUUID(); saveCfg() }

async function rpc(fn, args) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  })
  const t = await r.text()
  if (!r.ok) throw new Error(JSON.parse(t || '{}').message || `HTTP ${r.status}`)
  return t ? JSON.parse(t) : null
}

/** 059/056 → 970، باقي 05 → 972؛ الأرقام الدولية كما هي */
function intl(raw) {
  let p = String(raw || '').replace(/[^\d+]/g, '')
  if (p.startsWith('+')) p = p.slice(1)
  else if (p.startsWith('00')) p = p.slice(2)
  else if (p.startsWith('05')) p = (p.startsWith('059') || p.startsWith('056') ? '970' : '972') + p.slice(1)
  return /^\d{10,15}$/.test(p) ? p : null
}
/** أرقام 059 و056 قد تكون مسجّلة في واتساب بـ970 أو 972 */
const twins = (to) => { const m = to.match(/^97([02])(5[69]\d{7})$/); return m ? [to, `97${m[1] === '0' ? 2 : 0}${m[2]}`] : [to] }
const text = (m) => [m.name ? `مرحبًا ${m.name.split(' ')[0]}،` : null, `*${m.title}*`, m.body || null, '', '— أكاديمية بنان الإبداعية'].filter((x) => x !== null).join('\n')

let sock = null, waState = 'starting', busy = false

// صفحة الربط: تعمل داخل هذا الجوال وحده (127.0.0.1)، وفيها رمز QR يُصوَّر من جوال واتساب الأكاديمية
const PORT = 8765
let qr = null, code6 = null, opened = false, why = ''
const PAGE = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ربط واتساب</title>
<style>body{margin:0;padding:22px 16px;background:#eef0ee;color:#3a374b;font:18px/1.7 system-ui;text-align:center}img{width:min(92vw,420px);background:#fff;border-radius:16px;padding:10px;box-sizing:border-box}h1{font-size:23px;margin:0 0 10px}b.n{display:block;font-size:40px;letter-spacing:6px;direction:ltr}.k{background:#fff;border-radius:16px;padding:16px;margin-top:16px}</style>
<body><h1 id="h">لحظة، يتصل بواتساب…</h1><div id="q"></div><div class="k" id="k" hidden></div><script>
let last='';async function f(){try{const s=await(await fetch('/state')).json();const j=JSON.stringify(s);if(j!==last){last=j;h.textContent=s.on?'✓ واتساب متصل':s.qr?'صوّر هذا الرمز من جوال واتساب':'لحظة، يتصل بواتساب…';q.innerHTML=s.on||!s.qr?'':'<img alt="رمز الربط" src="'+s.qr+'">';if(!s.on&&s.why)q.insertAdjacentHTML('beforeend','<p>'+s.why+'</p>');k.hidden=!s.code;k.innerHTML=s.code?'رمز الجهاز، يُكتب في نظام بنان ← الإعدادات ← واتساب الأكاديمية<b class="n">'+s.code+'</b>':''}}catch{h.textContent='البرنامج متوقف. ارجع إلى Termux.'}setTimeout(f,1500)}
const h=document.getElementById('h'),q=document.getElementById('q'),k=document.getElementById('k');f()</script></body></html>`
http.createServer((req, res) => {
  if (req.url === '/state') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ on: waState === 'connected', qr, code: code6, why })) }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGE)
}).on('error', (e) => log('صفحة الربط لم تعمل:', e.message)).listen(PORT, '127.0.0.1')
const openPage = () => { if (opened) return; opened = true; spawn('termux-open-url', [`http://127.0.0.1:${PORT}`], { stdio: 'ignore' }).on('error', () => {}) }

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState('./wa-auth')
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))
  sock = makeWASocket({ auth: state, version, logger: pino({ level: 'silent' }), browser: Browsers.ubuntu('Chrome'), markOnlineOnConnect: false, syncFullHistory: false })
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr: raw }) => {
    if (raw) {
      qr = await QRCode.toDataURL(raw, { margin: 2, width: 640 }).catch(() => null); why = ''
      if (waState !== 'qr') { waState = 'qr'; log(`رمز QR جاهز. افتح في متصفح هذا الجوال:  127.0.0.1:${PORT}`) }
      openPage()
    }
    if (connection === 'open') { waState = 'connected'; qr = null; why = ''; log('✓ متصل بواتساب') }
    if (connection === 'close') {
      qr = null
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        waState = 'logged_out'; log('✗ انفصل الجهاز من واتساب. يبدأ الربط من جديد.')
        process.exit(2)
      }
      waState = `reconnecting ${code ?? ''}`.trim(); why = code === DisconnectReason.restartRequired ? 'تم التصوير، يكمل الربط…' : ''
      log(`…انقطع الاتصال (${code ?? '؟'})، إعادة المحاولة`); setTimeout(connect, code === DisconnectReason.restartRequired ? 1500 : 8000)
    }
  })
}

async function tick() {
  if (busy) return
  busy = true
  try {
    const h = await rpc('wa_device_hello', { p_id: cfg.deviceId, p_info: 'Termux', p_wa: waState })
    code6 = h.approved ? null : h.code
    if (!h.approved) { log(`بانتظار موافقة الإدارة — رمز الجهاز: ${h.code}  (يُدخل بنظام بنان ← واتساب الأكاديمية)`); return }
    if (waState !== 'connected') return
    const list = await rpc('wa_device_pull', { p_id: cfg.deviceId, p_limit: 10, p_wa: waState })
    for (const m of list || []) {
      const to = intl(m.phone)
      if (!to) { await rpc('wa_device_ack', { p_id: cfg.deviceId, p_msg: m.id, p_ok: false, p_err: 'رقم غير صالح' }); continue }
      try {
        let res
        for (const x of twins(to)) { [res] = (await sock.onWhatsApp(x + '@s.whatsapp.net')) ?? []; if (res?.exists) break }
        if (!res?.exists) throw new Error('الرقم ليس على واتساب')
        await sock.sendMessage(res.jid, { text: text(m) })
        await rpc('wa_device_ack', { p_id: cfg.deviceId, p_msg: m.id, p_ok: true })
        log('✓ أُرسلت إلى', to)
      } catch (e) {
        await rpc('wa_device_ack', { p_id: cfg.deviceId, p_msg: m.id, p_ok: false, p_err: String(e.message || e) }).catch(() => {})
        log('✗', to, e.message || e)
      }
      await sleep(4000 + Math.random() * 5000) // بطء مقصود: رسالة كل بضع ثوانٍ
    }
  } catch (e) { log('خطأ:', e.message || e) } finally { busy = false }
}

console.log('مُرسِل واتساب — أكاديمية بنان الإبداعية')
// ربط بدأ ولم يكتمل: نبدأ من جديد
try { const c = JSON.parse(fs.readFileSync('./wa-auth/creds.json', 'utf8')); if (!c.account) fs.rmSync('./wa-auth', { recursive: true, force: true }) } catch { /* أول مرة */ }
await connect()
setInterval(tick, POLL)
// يعيد التشغيل مرة كل ليلة، فيأخذ start.sh آخر نسخة من البرنامج
const born = Date.now()
setInterval(() => { if (new Date().getHours() === 3 && Date.now() - born > 7_200_000 && !busy) process.exit(0) }, 60_000)
setTimeout(tick, 4000)
