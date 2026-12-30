// مُرسِل واتساب أكاديمية بنان الإبداعية
// يرتبط برقم واتساب الأكاديمية كـ«جهاز مرتبط»، ويسحب الرسائل المعلّقة من نظام بنان ويرسلها نصًّا عاديًّا.
// لا يحوي أي كلمة سر: المفتاح أدناه مفتاح عام (نفس مفتاح الموقع)، والصلاحية تأتي من موافقة الإدارة على الجهاز.
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from '@whiskeysockets/baileys'
import pino from 'pino'
import fs from 'node:fs'
import readline from 'node:readline/promises'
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
const text = (m) => [m.name ? `مرحبًا ${m.name.split(' ')[0]}،` : null, `*${m.title}*`, m.body || null, '', '— أكاديمية بنان الإبداعية'].filter((x) => x !== null).join('\n')

let sock = null, waState = 'starting', busy = false

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState('./wa-auth')
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))
  sock = makeWASocket({ auth: state, version, logger: pino({ level: 'silent' }), browser: Browsers.ubuntu('Chrome'), /* الربط بالرمز لا يقبل إلا اسم متصفح معروف */ qrTimeout: 170_000, markOnlineOnConnect: false, syncFullHistory: false })
  const mine = sock
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') { waState = 'connected'; log('✓ متصل بواتساب') }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        waState = 'logged_out'; log('✗ انفصل الجهاز من واتساب. احذف مجلد wa-auth وشغّل البرنامج من جديد للربط.')
        process.exit(2)
      }
      waState = 'reconnecting'; log('…انقطع الاتصال، إعادة المحاولة'); setTimeout(connect, 5000)
    }
  })
  if (!state.creds.registered) {
    if (!cfg.phone) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
      const n = await rl.question('\nاكتب رقم واتساب الأكاديمية الدولي (مثلًا 970599123456): ')
      rl.close(); cfg.phone = n.replace(/\D/g, ''); saveCfg()
    }
    await sleep(3000)
    let code
    try { code = await mine.requestPairingCode(cfg.phone) } catch (e) {
      log('لم يعطِ واتساب رمزًا:', e.message || e, '— إعادة المحاولة بعد ٣ دقائق'); await sleep(180_000); try { mine.end(undefined) } catch {} ; return
    }
    console.log('\n==============================')
    console.log('  رمز ربط واتساب:  ' + code)
    console.log('==============================')
    console.log('بالواتساب: الإعدادات ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف بدلًا من ذلك، واكتب الرمز.\n')
  }
}

async function tick() {
  if (busy) return
  busy = true
  try {
    const h = await rpc('wa_device_hello', { p_id: cfg.deviceId, p_info: 'Termux', p_wa: waState })
    if (!h.approved) { log(`بانتظار موافقة الإدارة — رمز الجهاز: ${h.code}  (يُدخل بنظام بنان ← واتساب الأكاديمية)`); return }
    if (waState !== 'connected') return
    const list = await rpc('wa_device_pull', { p_id: cfg.deviceId, p_limit: 10, p_wa: waState })
    for (const m of list || []) {
      const to = intl(m.phone)
      if (!to) { await rpc('wa_device_ack', { p_id: cfg.deviceId, p_msg: m.id, p_ok: false, p_err: 'رقم غير صالح' }); continue }
      try {
        const [res] = await sock.onWhatsApp(to + '@s.whatsapp.net')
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
await connect()
setInterval(tick, POLL)
setTimeout(tick, 4000)
