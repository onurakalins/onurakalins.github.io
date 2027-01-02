const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, net, safeStorage, session, shell } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { createAuth } = require('./auth.cjs')
const { cleanUrl, createCloud } = require('./bulut.cjs')
const { createAccountLog, KINDS: ACCOUNT_KINDS } = require('./hesap-gunlugu.cjs')
const { startSample } = require('./ornek.cjs')
const { createData } = require('./veri.cjs')
const { createForms } = require('./form.cjs')
const { createLog, PROGRAM } = require('./gunluk.cjs')
const { checkConfig, isEmail, sendMail } = require('./mail.cjs')

if (process.env.YAPRAK_DATA) app.setPath('userData', process.env.YAPRAK_DATA)
const dir = () => app.getPath('userData')
const file = (...p) => path.join(dir(), ...p)
const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return fallback } }
// Saat ve tarih alanları program dilinin biçiminde görünür; dil değişirse sonraki açılışta uygulanır
app.commandLine.appendSwitch('lang', readJson(file('dil.json'), {}).dil === 'en' ? 'en-GB' : 'tr')
/** Yarım kalmış yazma veriyi bozmasın diye önce geçici dosyaya yazılır. */
function writeAtomic(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  fs.writeFileSync(tmp, text, { mode: 0o600 })
  fs.renameSync(tmp, p)
}

/* ---------- Veri ---------- */
function loadState() {
  const p = file('veri.json')
  if (!fs.existsSync(p)) return { state: null }
  try { return { state: JSON.parse(fs.readFileSync(p, 'utf8')) } } catch (e) {
    // Bozuk dosyanın üzerine yazma; kenara al ve son yedeği dene
    const aside = file(`veri-bozuk-${Date.now()}.json`)
    fs.renameSync(p, aside)
    const backups = listBackups()
    const last = backups.length ? readJson(file('yedek', backups.at(-1)), null) : null
    if (last) record(PROGRAM, 'Yedekten açma', 'Bütün veri', backups.at(-1), [['Neden', '', 'Veri dosyası okunamadı']])
    return { state: last, warning: `Veri dosyası okunamadı ve ${aside} olarak saklandı. ${last ? `${backups.at(-1)} yedeği açıldı.` : 'Yedek bulunamadı.'}` }
  }
}
const listBackups = () => { try { return fs.readdirSync(file('yedek')).filter(f => /^veri-\d{4}-\d\d-\d\d\.json$/.test(f)).sort() } catch { return [] } }
function saveState(text) {
  JSON.parse(text)
  const p = file('veri.json')
  const today = file('yedek', `veri-${new Date().toISOString().slice(0, 10)}.json`)
  if (fs.existsSync(p) && !fs.existsSync(today)) {
    fs.mkdirSync(path.dirname(today), { recursive: true })
    fs.copyFileSync(p, today)
    for (const old of listBackups().slice(0, -14)) fs.unlinkSync(file('yedek', old))
  }
  writeAtomic(p, text)
}

/* ---------- Parolalar: işletim sisteminin anahtarlığıyla şifrelenir, arayüze geri verilmez ---------- */
const memorySecrets = new Map()
function setSecret(id, value) {
  if (!safeStorage.isEncryptionAvailable()) { value ? memorySecrets.set(id, value) : memorySecrets.delete(id); return { persisted: false } }
  const all = readJson(file('gizli.json'), {})
  if (value) all[id] = safeStorage.encryptString(value).toString('base64'); else delete all[id]
  writeAtomic(file('gizli.json'), JSON.stringify(all))
  return { persisted: true }
}
function getSecret(id) {
  if (memorySecrets.has(id)) return memorySecrets.get(id)
  const v = readJson(file('gizli.json'), {})[id]
  if (!v) return null
  try { return safeStorage.decryptString(Buffer.from(v, 'base64')) } catch { return null }
}

// Bu parolalar bağlantı ekranından okunamaz, değiştirilemez ve başka sunucuya gönderilemez
const RESERVED = ['webhook', 'eposta']
const connId = id => { if (typeof id !== 'string' || RESERVED.includes(id) || /^form[-:]/.test(id)) throw new Error('Geçersiz bağlantı'); return id }

/* ---------- Dışarıdan çekme (SAP MII, OData, REST) ---------- */
const MAX_BODY = 25 * 1024 * 1024
async function pull({ id, url, auth, username }) {
  const u = new URL(url)
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Yalnızca http ve https adresleri desteklenir.')
  const headers = { Accept: 'application/json, text/xml;q=0.9, */*;q=0.5' }
  if (auth !== 'none') {
    const secret = getSecret(connId(id))
    if (!secret) throw new Error('Bu bağlantı için parola ya da anahtar kayıtlı değil.')
    headers.Authorization = auth === 'basic' ? 'Basic ' + Buffer.from(`${username ?? ''}:${secret}`).toString('base64') : `Bearer ${secret}`
  }
  const r = await net.fetch(u.href, { headers, signal: AbortSignal.timeout(30000), credentials: 'omit' })
  if (Number(r.headers.get('content-length') ?? 0) > MAX_BODY) throw new Error('Yanıt 25 MB sınırını aşıyor.')
  const text = await r.text()
  if (text.length > MAX_BODY) throw new Error('Yanıt 25 MB sınırını aşıyor.')
  return { status: r.status, ok: r.ok, text }
}

/* ---------- Dışarıdan alma (webhook) ---------- */
let server = null, win = null
const PORT = Number(process.env.YAPRAK_PORT) || 47820
const serverConf = () => readJson(file('sunucu.json'), { enabled: false, lan: false })
function serverInfo() {
  const c = serverConf()
  const lan = Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address)
  return { ...c, running: !!server?.listening, port: PORT, token: getSecret('webhook'), hosts: ['127.0.0.1', ...(c.lan ? lan : [])] }
}
const safeEq = (a, b) => { const h = s => crypto.createHash('sha256').update(s).digest(); return crypto.timingSafeEqual(h(a), h(b)) }
function handle(req, res) {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }
  const m = req.url.match(/^\/api\/v1\/ingest\/([\w-]{1,64})$/)
  if (!m) return send(404, { hata: 'Adres bulunamadı' })
  if (req.method !== 'POST') return send(405, { hata: 'POST kullanın' })
  const token = getSecret('webhook')
  if (!token || !safeEq(req.headers.authorization ?? '', `Bearer ${token}`)) return send(401, { hata: 'Anahtar geçersiz' })
  const known = (readJson(file('veri.json'), {}).connections ?? []).some(c => c.id === m[1] && c.type === 'webhook')
  if (!known) return send(404, { hata: 'Bağlantı tanımlı değil' })
  const chunks = []; let size = 0, over = false
  req.on('data', c => {
    size += c.length
    if (size > MAX_BODY) { if (!over) { over = true; send(413, { hata: 'Gövde 25 MB sınırını aşıyor' }); req.destroy() } } else chunks.push(c)
  })
  req.on('end', () => {
    if (over) return
    const text = Buffer.concat(chunks).toString('utf8')
    if (!text.trim()) return send(400, { hata: 'Gövde boş' })
    const item = { id: crypto.randomUUID(), connectionId: m[1], at: new Date().toISOString(), text }
    // Uygulama kapansa da kaybolmasın: önce diske, sonra 202
    writeAtomic(file('gelen', `${item.id}.json`), JSON.stringify(item))
    win?.webContents.send('inbox')
    send(202, { kabul: item.id })
  })
}
const stopServer = () => new Promise(r => server ? server.close(() => { server = null; r() }) : r())
async function startServer() {
  await stopServer()
  const c = serverConf()
  if (!c.enabled) return
  if (!getSecret('webhook')) setSecret('webhook', crypto.randomBytes(24).toString('base64url'))
  server = http.createServer(handle)
  server.requestTimeout = 30000
  await new Promise((ok, no) => { server.once('error', no); server.listen(PORT, c.lan ? '0.0.0.0' : '127.0.0.1', ok) }).catch(e => { server = null; throw e })
}
const inbox = () => { try { return fs.readdirSync(file('gelen')).filter(f => f.endsWith('.json')).map(f => readJson(file('gelen', f), null)).filter(Boolean).sort((a, b) => a.at.localeCompare(b.at)) } catch { return [] } }

/* ---------- IPC ---------- */
const mailConf = () => readJson(file('eposta.json'), null)
const mail = { ready: () => { const c = mailConf(); return !!c && (!c.user || !!getSecret('eposta')) }, send: m => sendMail(mailConf(), getSecret('eposta'), m) }
const local = createAuth({ file: () => file('kullanicilar.json'), write: writeAtomic, mail })
// Hesaplar Supabase'e taşındıysa adresi burada durur
const cloudUrl = () => readJson(file('supabase.json'), null)?.url
const cloud = createCloud({ url: cloudUrl, read: () => readJson(file('supabase-onbellek.json'), {}), write: c => writeAtomic(file('supabase-onbellek.json'), JSON.stringify(c)), fetch: (u, o) => net.fetch(u, o), onEnd: () => { win?.webContents.send('lock'); accounts.track('', 'Oturum sunucuda kapatıldı') } })
const auth = () => cloudUrl() ? cloud : local
// Pencere gizlenirken ya da oturum düşerken gelen son satırlar da işi yapan kullanıcıya yazılır
let lastUser = PROGRAM
const currentUser = () => { try { const u = auth().state().user; if (u) lastUser = { username: u.username, name: u.name }; return u } catch { return null } }
const actor = () => { currentUser(); return lastUser }
const log = createLog({ path: n => file(n), write: writeAtomic })
/** Günlüğe yazılamaması dosya kaydetmeyi ya da programın açılmasını engellemesin. */
const record = (who, op, kind, rec, ch = []) => { try { log.put({ done: [{ t: new Date().toISOString(), op, kind, rec, ch }], draft: [] }, who) } catch (e) { console.error('İşlem günlüğü:', e.message) } }
const accounts = createAccountLog({ record, user: currentUser })
// Tedarikçinin tarayıcıda açtığı sayfa; içinde veri yoktur, formu bağlantıdaki anahtarla açar
const FORM_PAGE = process.env.YAPRAK_FORM || 'https://onurakalins.github.io/form/'
const FORM_KIND = 'Tedarikçi formu', API_KIND = "Tedarikçi API'si", formName = i => `${i.form.partner.code} ${i.form.partner.name}`.trim()
const forms = createForms({
  read: () => readJson(file('formlar.json'), {}), write: d => writeAtomic(file('formlar.json'), JSON.stringify(d)), getSecret, setSecret, page: FORM_PAGE, fetch: (u, o) => net.fetch(u, o),
  onNews: list => {
    for (const i of list) record(PROGRAM, i.api ? 'Veri geldi' : 'Cevap geldi', i.api ? API_KIND : FORM_KIND, formName(i))
    win?.webContents.send('forms', list.length)
    notify(english() ? list.length === 1 ? `${list[0].form.partner.name} ${list[0].api ? 'sent a value through the API' : 'filled in the form'}. Waiting for your approval on the Supplier data page.` : `${list.length} supplier replies arrived. Waiting for your approval on the Supplier data page.`
      : list.length === 1 ? `${list[0].form.partner.name} ${list[0].api ? 'API ile değer gönderdi' : 'formu doldurdu'}. Tedarikçi verisi sayfasında onayınızı bekliyor.` : `${list.length} tedarikçi cevabı geldi. Tedarikçi verisi sayfasında onayınızı bekliyor.`, 'tedarikci')
  },
})
const data = createData({ read: () => readJson(file('veritabani.json'), {}), write: d => writeAtomic(file('veritabani.json'), JSON.stringify(d)), remote: (op, args) => forms.remote('yaprak-veri', op, args), url: () => forms.info().url,
  rows: () => log.list().rows.filter(r => !ACCOUNT_KINDS.includes(r.kind)),
  last: { read: id => { try { return fs.readFileSync(file(`supabase-${id}.json`), 'utf8') } catch { return null } }, write: (id, text) => writeAtomic(file(`supabase-${id}.json`), text), remove: id => fs.rmSync(file(`supabase-${id}.json`), { force: true }) } })
const DATA_KIND = 'Supabase verisi'
const signedIn = () => { try { const u = auth().state().user; return !!u && !u.mustChange && !u.mustVerify } catch { return false } }
// Giriş yapılmadan yalnızca arka planda veri çekmek için gerekenler çalışır
const OPEN = new Set(['lang', 'load', 'save', 'log:put', 'pull', 'inbox:list', 'inbox:put', 'bg:status', 'notify', 'auth:state', 'auth:setup', 'auth:login', 'auth:logout', 'auth:password', 'auth:recover', 'auth:loginCode', 'auth:forgot', 'auth:forgotCheck', 'auth:forgotDone', 'auth:emailStart', 'auth:emailDone', 'cloud:connect'])
const on = (name, fn) => ipcMain.handle(name, async (e, ...a) => {
  if (e.senderFrame !== win?.webContents.mainFrame) throw new Error('Yetkisiz çağrı')
  if (!OPEN.has(name) && !signedIn()) return { ok: false, error: 'Bu işlem için giriş yapmalısınız.' }
  try { return { ok: true, value: await fn(...a) } } catch (err) { return { ok: false, error: explain(err) } }
})
const explain = err => {
  const s = String(err?.message ?? err)
  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND/.test(s)) return 'Sunucu adı bulunamadı. Adresi ve VPN bağlantısını kontrol edin.'
  if (/ERR_CONNECTION_REFUSED|ECONNREFUSED/.test(s)) return 'Sunucu bağlantıyı reddetti. Port numarasını kontrol edin.'
  if (/timeout|TIMED_OUT/i.test(s)) return 'Sunucu 30 saniye içinde yanıt vermedi.'
  if (/ERR_CERT/.test(s)) return 'Sunucu sertifikasına güvenilmiyor. Kurum sertifikasının bu bilgisayarda yüklü olması gerekir.'
  if (/EADDRINUSE/.test(s)) return `${PORT} numaralı port başka bir program tarafından kullanılıyor.`
  return s
}
for (const n of ['state', 'setup', 'login', 'logout', 'password', 'recover', 'list', 'save', 'remove', 'newRecovery', 'loginCode', 'forgot', 'forgotCheck', 'forgotDone', 'emailStart', 'emailDone', 'twoStep']) on(`auth:${n}`, (...a) => accounts.run(n, a, () => auth()[n](...a)))
on('mail:get', () => { if (cloudUrl()) return null; local.assertAdmin(); const c = mailConf(); return c && { ...c, hasPassword: !!getSecret('eposta') } })
// Ayar ancak deneme postası gidince kaydedilir; çalışan ayar yanlış bir denemeyle bozulmaz
on('mail:save', async ({ password, testTo, ...p }) => {
  const saved = c => accounts.setting('E-posta ayarları', [['Sunucu', '', `${c.host}:${c.port}`], ['Hesap', '', c.user ? c.user.replace(/^(.)[^@]*/, '$1***') : 'Yok']])
  if (cloudUrl()) throw new Error('Hesaplar Supabase\'de olduğu için posta hesabı Supabase panelinde tanımlanır.')
  local.assertAdmin()
  const c = checkConfig(p), old = mailConf()
  if (!isEmail(testTo)) throw new Error('Deneme postası için geçerli bir adres yazın.')
  let pass = /(^|\.)gmail\.com$/.test(c.host) ? String(password ?? '').replace(/\s/g, '') : String(password ?? '')
  // Kayıtlı şifre yalnızca kaydedildiği sunucuya gider
  if (!pass && c.user && old && old.host === c.host && old.user === c.user && old.security === c.security) pass = getSecret('eposta') ?? ''
  if (c.user && !pass) throw new Error('Posta hesabının şifresini yazın.')
  await sendMail(c, pass, { to: testTo, subject: 'Yaprak deneme postası', text: 'Bu posta geldiyse Yaprak doğrulama kodlarını bu hesaptan gönderebilir.\n\nYaprak' })
  const { persisted } = setSecret('eposta', c.user ? pass : null)
  writeAtomic(file('eposta.json'), JSON.stringify(c)); saved(c)
  return { persisted: persisted || !c.user }
})
on('mail:clear', async () => {
  if (cloudUrl()) throw new Error('Hesaplar Supabase\'de olduğu için posta hesabı Supabase panelinde tanımlanır.')
  await local.twoStep(false); fs.rmSync(file('eposta.json'), { force: true }); setSecret('eposta', null)
  accounts.setting('E-posta ayarları', [['Gönderim', 'Açık', 'Kapalı']])
})
const MOVED = () => file('kullanicilar-tasinan.json')
on('cloud:info', () => { auth().assertAdmin(); return { url: cloudUrl() ?? null } })
/** Hesapları şifre özetleriyle taşır; karbon verisi ve posta şifresi gönderilmez. */
on('cloud:move', async (text, code) => {
  if (cloudUrl()) throw new Error("Hesaplar zaten Supabase'de.")
  local.assertAdmin()
  const url = cleanUrl(text), doc = local.exportAll()
  const n = await cloud.move(url, code, { users: doc.users, recovery: { hash: doc.recovery.hash } })
  accounts.setting('Hesapların yeri', [['Yer', 'Bu bilgisayar', url]]); accounts.track('', "Hesaplar Supabase'e taşındı", true)
  writeAtomic(MOVED(), JSON.stringify(doc)); writeAtomic(file('supabase.json'), JSON.stringify({ url }))
  writeAtomic(file('supabase-onbellek.json'), JSON.stringify({ last: local.state().user.username }))
  local.logout(); for (const f of ['kullanicilar.json', 'kullanicilar.json.yedek']) fs.rmSync(file(f), { force: true })
  return n
})
/** Hesabı olmayan yeni bir bilgisayarı var olan hesaplara bağlar. */
on('cloud:connect', async text => {
  if (cloudUrl() || !local.state().setup) throw new Error('Bu bilgisayarda hesaplar zaten var.')
  const url = cleanUrl(text)
  await cloud.probe(url); writeAtomic(file('supabase.json'), JSON.stringify({ url }))
  record(PROGRAM, 'Değiştirme', 'Hesap ayarları', 'Hesapların yeri', [['Yer', 'Bu bilgisayar', url]])
})
on('cloud:disconnect', () => {
  cloud.assertAdmin(); accounts.setting('Hesapların yeri', [['Yer', cloudUrl(), 'Bu bilgisayar']]); accounts.track('', 'Supabase bağlantısı kaldırıldı', true); cloud.logout()
  for (const f of ['supabase.json', 'supabase-onbellek.json']) fs.rmSync(file(f), { force: true })
  // Taşımadan önceki hesaplar varsa o günkü şifreleriyle geri gelir
  if (fs.existsSync(MOVED())) { const d = readJson(MOVED(), null); if (d) { writeAtomic(file('kullanicilar.json'), JSON.stringify(d, null, 1)); fs.rmSync(MOVED()) } }
})
on('data:info', data.info)
on('data:turn', v => { auth().assertAdmin(); const was = data.info().on; data.turn(v); if (was !== !!v) record(actor(), 'Değiştirme', DATA_KIND, 'Verinin Supabase\'de tutulması', [['Durum', was ? 'Açık' : 'Kapalı', v ? 'Açık' : 'Kapalı']]) })
on('data:list', data.list)
on('data:base', data.base)
on('data:baseSave', data.baseSave)
on('data:sync', data.sync)
on('data:log', data.log)
on('data:logList', data.logList)
on('data:remove', async (id, name) => { auth().assertAdmin(); await data.remove(id); record(actor(), 'Silme', DATA_KIND, `Supabase'deki şirket: ${String(name).slice(0, 200)}`) })
on('forms:list', forms.info)
on('forms:connect', async (url, code) => { auth().assertAdmin(); const u = await forms.connect(url, code); record(actor(), 'Değiştirme', FORM_KIND, 'İnternet formu bağlantısı', [['Yer', 'Yok', u]]) })
on('forms:disconnect', async () => { auth().assertAdmin(); const u = forms.info().url, clean = await forms.disconnect(); data.turn(false); record(actor(), 'Değiştirme', FORM_KIND, 'İnternet formu bağlantısı', [['Yer', u, 'Yok']]); return clean })
on('forms:send', async (form, days) => { const id = await forms.send(form, days), i = forms.info().items.find(x => x.id === id); record(actor(), 'Gönderme', FORM_KIND, formName(i), [['Malzeme', '', form.mats.map(m => m.name).join(', ').slice(0, 300)]]); return { id, link: forms.link(id), expires: i.expires } })
on('forms:link', forms.link)
on('forms:check', () => forms.check())
on('forms:seen', forms.seen)
on('forms:remove', async id => { const i = forms.info().items.find(x => x.id === id); await forms.remove(id); if (i) record(actor(), 'Silme', FORM_KIND, formName(i)) })
// Alıcıyı kullanıcı kendi posta programında yazar
on('forms:apiSave', async (form, days) => { const r = await forms.apiSave(form, days); record(actor(), r.fresh ? 'Ekleme' : 'Değiştirme', API_KIND, formName({ form }), [['Malzeme', '', form.mats.map(m => m.name).join(', ').slice(0, 300)]]); return r })
on('forms:open', id => shell.openExternal(forms.link(id)))
on('forms:apiShow', forms.apiShow)
on('forms:apiTry', (id, body) => forms.apiTry(id, body))
on('forms:sample', (form, answer, api) => { const id = forms.sample(form, answer, !!api); record(actor(), 'Örnek cevap', api ? API_KIND : FORM_KIND, formName({ form })); return id })
on('sample:start', startSample)
on('forms:apiRemove', async id => { const k = forms.info().keys.find(x => x.id === id); await forms.apiRemove(id); if (k) record(actor(), 'Silme', API_KIND, formName(k)) })
on('forms:mail', (subject, body) => shell.openExternal(`mailto:?subject=${encodeURIComponent(String(subject).slice(0, 200))}&body=${encodeURIComponent(String(body).slice(0, 1500))}`))
on('load', loadState)
on('log:put', p => log.put(p, actor()))
// Hesap satırlarını da Kullanıcılar sayfası gibi yalnızca yöneticiler görür; denetim yine bütün satırlarda yapılır
on('log:list', () => {
  const r = log.list(), rows = auth().state().user.role === 'yonetici' ? r.rows : r.rows.filter(x => !ACCOUNT_KINDS.includes(x.kind))
  return { ...r, rows, hidden: r.rows.length - rows.length }
})
on('save', saveState)
on('pull', pull)
on('secret:set', (id, v) => setSecret(connId(id), v))
on('secret:has', id => !!getSecret(connId(id)))
on('server:info', serverInfo)
on('server:set', async c => { writeAtomic(file('sunucu.json'), JSON.stringify({ enabled: !!c.enabled, lan: !!c.lan })); await startServer(); return serverInfo() })
on('server:rotate', () => { setSecret('webhook', crypto.randomBytes(24).toString('base64url')); return serverInfo() })
on('inbox:list', inbox)
// Otomatik çekilen ama onay gereken paket. Aynı bağlantının önceki bekleyeni yenisiyle değişir.
on('inbox:put', (connectionId, text, reason) => {
  if (!/^[\w-]{1,64}$/.test(connectionId) || typeof text !== 'string' || text.length > MAX_BODY) throw new Error('Geçersiz paket')
  const old = inbox().filter(i => i.pulled && i.connectionId === connectionId)
  const item = { id: crypto.randomUUID(), connectionId, at: new Date().toISOString(), pulled: true, reason: String(reason), text }
  writeAtomic(file('gelen', `${item.id}.json`), JSON.stringify(item))
  for (const i of old) fs.rmSync(file('gelen', `${i.id}.json`), { force: true })
  win?.webContents.send('inbox')
})
on('inbox:remove', id => { if (!/^[\w-]+$/.test(id)) throw new Error('Geçersiz kimlik'); fs.rmSync(file('gelen', `${id}.json`), { force: true }) })
async function saveAs(name, data) {
  const ext = path.extname(name).slice(1)
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })
  if (r.canceled) return null
  fs.writeFileSync(r.filePath, data)
  record(actor(), 'Dosya çıktısı', /^yaprak-yedek/.test(name) ? 'Yedek' : /^(gri|cbam|urun-ayak-izi)/i.test(name) ? 'Rapor' : /^islem-gunlugu/.test(name) ? 'İşlem günlüğü' : 'Dosya', path.basename(r.filePath))
  return r.filePath
}
on('file:save', (name, bytes) => saveAs(name, Buffer.from(bytes)))
on('pdf', async (name, title) => {
  const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
  win.setBackgroundColor('#ffffff')
  const data = await win.webContents.printToPDF({
    pageSize: 'A4', printBackground: true, preferCSSPageSize: false, margins: { top: 0.6, bottom: 0.7, left: 0.6, right: 0.6 },
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="font:8px sans-serif;color:#4a6153;width:100%;padding:0 0.6in;display:flex;justify-content:space-between"><span>${esc(title)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  }).finally(() => win.setBackgroundColor('#eff5f0'))
  return saveAs(name, data)
})

/* ---------- Arka plan ---------- */
const HIDDEN_ARG = '--arka-planda'
const ICON = path.join(__dirname, '..', 'build', 'icon.png')
/** Tepsi, menü ve masaüstü bildirimlerinin İngilizcesi; ekranların çevirisi arayüzde yapılır */
const NATIVE = {
  "Yaprak'ı aç": 'Open Yaprak', 'Sistem bağlantıları': 'System connections', 'Tamamen kapat': 'Quit', 'Yaprak arka planda çalışıyor': 'Yaprak is running in the background', 'bağlantı sizi bekliyor': 'connections are waiting for you',
  'Dosya': 'File', 'Veri klasörünü aç': 'Open the data folder', 'Veri klasörünü açmak için giriş yapmalısınız.': 'You must sign in to open the data folder.', 'Çıkış': 'Exit', 'Düzen': 'Edit', 'Kes': 'Cut', 'Kopyala': 'Copy', 'Yapıştır': 'Paste', 'Tümünü seç': 'Select all',
  'Görünüm': 'View', 'Yakınlaştır': 'Zoom in', 'Uzaklaştır': 'Zoom out', 'Gerçek boyut': 'Actual size', 'Tam ekran': 'Full screen',
  'Program arka planda çalışmaya ve veri çekmeye devam ediyor. Tamamen kapatmak için bildirim alanındaki yaprak simgesine sağ tıklayın.': 'The program keeps running and retrieving data in the background. To quit completely, right-click the leaf icon in the notification area.',
}
const english = () => readJson(file('dil.json'), {}).dil === 'en'
const say = t => english() ? NATIVE[t] ?? t : t
on('lang', l => { const next = l === 'en' ? 'en' : 'tr'; if ((english() ? 'en' : 'tr') === next) return; writeAtomic(file('dil.json'), JSON.stringify({ dil: next })); setMenu(); if (tray) { tray.destroy(); tray = null; syncTray(true) } })
let tray = null, balloon = 'baglanti', quitting = false, status = { active: false, attention: 0 }
const bgConf = () => ({ background: true, login: false, told: false, ...readJson(file('arkaplan.json'), {}) })
// Taşınabilir pakette ve geliştirme ortamında yanlış yolu kaydetmemek için yalnızca paketlenmiş Windows ve macOS
const loginSupported = () => app.isPackaged && ['win32', 'darwin'].includes(process.platform)
const setLogin = on => { if (loginSupported()) app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: [HIDDEN_ARG] }) }
/** Yapılacak iş yoksa pencere kapanınca program da kapanır. */
const stays = () => bgConf().background && (status.active || serverConf().enabled)
const bgInfo = () => { const c = bgConf(); return { background: c.background, login: c.login, loginSupported: loginSupported(), working: status.active || serverConf().enabled } }
function setBg(p) {
  const c = { ...bgConf(), ...(typeof p.background === 'boolean' && { background: p.background }), ...(typeof p.login === 'boolean' && { login: p.login }) }
  // Arka plan kapalıyken açılışta gizli başlamanın anlamı yok
  if (!c.background) c.login = false
  if (c.login !== bgConf().login) setLogin(c.login)
  writeAtomic(file('arkaplan.json'), JSON.stringify(c))
  syncTray()
  return bgInfo()
}
function showWindow(page) {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show(); win.focus()
  if (page) win.webContents.send('goto', page)
}
function syncTray(force) {
  if (!win) return
  if (!force && !stays() && win.isVisible()) { tray?.destroy(); tray = null; return }
  if (!tray && (force || stays())) {
    const img = nativeImage.createFromPath(ICON), small = img.resize({ width: 16, height: 16 })
    small.addRepresentation({ scaleFactor: 2, width: 32, height: 32, buffer: img.resize({ width: 32, height: 32 }).toPNG() })
    tray = new Tray(small)
    tray.setContextMenu(Menu.buildFromTemplate([{ label: say("Yaprak'ı aç"), click: () => showWindow() }, { label: say('Sistem bağlantıları'), click: () => showWindow('baglanti') }, { type: 'separator' }, { label: say('Tamamen kapat'), click: () => app.quit() }]))
    if (process.platform !== 'darwin') tray.on('click', () => showWindow())
    tray.on('balloon-click', () => showWindow(balloon))
  }
  tray?.setToolTip(status.attention ? `Yaprak: ${status.attention} ${say('bağlantı sizi bekliyor')}` : say('Yaprak arka planda çalışıyor'))
}
/** Pencere görünürken program içi bildirim yeterlidir. */
function notify(text, page = 'baglanti') {
  if (!win || (win.isVisible() && !win.isMinimized())) return
  // Kurulumsuz pakette Windows bildirim merkezi kısayol ister; tepsi balonu istemez
  if (process.platform === 'win32' && tray) { balloon = page; tray.displayBalloon({ title: 'Yaprak', content: String(text).slice(0, 250), iconType: 'custom', icon: nativeImage.createFromPath(ICON).resize({ width: 64, height: 64 }) }); return }
  if (!Notification.isSupported()) return
  const n = new Notification({ title: 'Yaprak', body: String(text).slice(0, 250), icon: ICON })
  n.on('click', () => showWindow(page)); n.show()
}
on('bg:info', bgInfo)
on('bg:set', setBg)
on('bg:status', s => { status = { active: !!s.active, attention: Number(s.attention) || 0 }; syncTray() })
on('notify', text => notify(text))

/* ---------- Güncelleme: yalnızca Güncelleme sayfası açılınca GitHub Releases'a bağlanır ---------- */
// Kaynak adresi kurulum paketindeki app-update.yml dosyasından gelir; kurulumsuz kopyada bu dosya yoktur
const updatable = () => app.isPackaged && process.platform === 'win32' && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))
let updater = null, updating = false
function getUpdater() {
  if (!updatable()) throw new Error('Bu kopya kurulum dosyasıyla yüklenmediği için kendini güncelleyemez.')
  if (!updater) {
    updater = require('electron-updater').autoUpdater
    updater.autoDownload = false; updater.autoInstallOnAppQuit = false; updater.logger = null
    updater.on('error', () => {}) // hata, çağrının kendisinden döner
    updater.on('download-progress', p => win?.webContents.send('update', Math.floor(p.percent)))
  }
  return updater
}
const explainUpdate = err => {
  const s = String(err?.message ?? err)
  if (/ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION|PROXY|NETWORK|TUNNEL|ADDRESS)|ENOTFOUND|ECONN|TIMED_OUT|timeout/i.test(s)) return new Error('Güncelleme sunucusuna (github.com) ulaşılamadı. İnternet bağlantınızı ve şirket ağının izinlerini kontrol edin.')
  if (/No published versions|Unable to find latest version|latest\.yml|\b40[46]\b/.test(s)) return new Error('Yayımlanmış bir sürüm bulunamadı.')
  if (/checksum mismatch/i.test(s)) return new Error('İndirilen dosya bozuk geldi, kurulmadı. Yeniden deneyin.')
  return new Error(s.split('\n')[0].slice(0, 200))
}
const flushNow = () => new Promise(done => { if (!win) return done(); const t = setTimeout(done, 3000); ipcMain.once('flushed', () => { clearTimeout(t); done() }); win.webContents.send('flush') })
on('update:info', () => ({ version: app.getVersion(), supported: updatable() }))
on('update:check', async () => {
  try {
    const r = await getUpdater().checkForUpdates()
    if (!r?.isUpdateAvailable) return null
    const v = r.updateInfo.version
    return { version: v, size: r.updateInfo.files?.[0]?.size ?? 0, url: `https://github.com/onurakalins/onurakalins.github.io/releases/tag/v${v}` }
  } catch (e) { throw explainUpdate(e) }
})
on('update:install', async () => {
  if (updating) return
  updating = true
  try {
    await getUpdater().downloadUpdate()
    await flushNow()
    // Yeni sürümden geri dönülmek istenirse eski verinin eşi dursun
    if (fs.existsSync(file('veri.json'))) { fs.mkdirSync(file('yedek'), { recursive: true }); fs.copyFileSync(file('veri.json'), file('yedek', `surum-${app.getVersion()}.json`)) }
    log.updating(actor())
    quitting = true
    updater.quitAndInstall(true, true)
    // Kurulum başladıysa program bu süre dolmadan kapanır
    await new Promise(r => setTimeout(r, 20000))
    throw new Error('Kurulum başlatılamadı. Yeniden deneyin ya da kurulum dosyasını elle indirin.')
  } catch (e) { quitting = false; throw explainUpdate(e) } finally { updating = false }
})

/* ---------- Pencere ---------- */
function createWindow(hidden) {
  // Chromium yazım denetimi sözlüğünü Google sunucusundan indirir; program dışarıya yalnızca kullanıcının bağlantıları için çıkar
  session.defaultSession.setSpellCheckerEnabled(false)
  session.defaultSession.setSpellCheckerLanguages([])
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1080, minHeight: 680, show: false, backgroundColor: '#eff5f0', title: 'Yaprak',
    icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  })
  if (hidden) syncTray(true); else win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', e => e.preventDefault())
  // Kapanmadan önce bekleyen kaydı tamamla
  let flushed = false
  win.on('close', e => {
    if (flushed) return
    e.preventDefault()
    if (!quitting && stays()) {
      // Son değişiklikler çıkış satırından önce yazılsın
      void flushNow().then(() => accounts.track('', 'Pencere kapatıldı'))
      syncTray(true)
      win.hide()
      // Pencereyi tepsiden yeniden açan başka biri olabilir
      auth().logout(); win.webContents.send('lock')
      const c = bgConf()
      if (!c.told) { notify(say('Program arka planda çalışmaya ve veri çekmeye devam ediyor. Tamamen kapatmak için bildirim alanındaki yaprak simgesine sağ tıklayın.')); writeAtomic(file('arkaplan.json'), JSON.stringify({ ...c, told: true })) }
      return
    }
    const done = () => { if (flushed) return; flushed = true; accounts.track('', 'Program kapatıldı', true); win.close() }
    ipcMain.once('flushed', done)
    win.webContents.send('flush')
    setTimeout(done, 1500)
  })
  win.on('closed', () => { win = null })
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

function setMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu', label: 'Yaprak' }] : [{ label: say('Dosya'), submenu: [{ label: say('Veri klasörünü aç'), click: () => { if (signedIn()) shell.openPath(dir()); else dialog.showMessageBox(win, { type: 'info', message: say('Veri klasörünü açmak için giriş yapmalısınız.') }) } }, { type: 'separator' }, { role: 'quit', label: say('Çıkış') }] }]),
    { label: say('Düzen'), submenu: [{ role: 'cut', label: say('Kes') }, { role: 'copy', label: say('Kopyala') }, { role: 'paste', label: say('Yapıştır') }, { role: 'selectAll', label: say('Tümünü seç') }] },
    { label: say('Görünüm'), submenu: [{ role: 'zoomIn', label: say('Yakınlaştır') }, { role: 'zoomOut', label: say('Uzaklaştır') }, { role: 'resetZoom', label: say('Gerçek boyut') }, { type: 'separator' }, { role: 'togglefullscreen', label: say('Tam ekran') }] },
  ]))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  // Program zaten arka plandaysa ikinci açılış pencereyi geri getirir
  app.on('second-instance', (e, argv) => { if (!argv.includes(HIDDEN_ARG)) showWindow() })
  app.on('activate', () => showWindow())
  app.on('before-quit', () => { quitting = true })
  app.whenReady().then(async () => {
    setMenu()
    try { log.start(app.getVersion()) } catch (e) { console.error('İşlem günlüğü:', e.message) }
    const c = bgConf(), atLogin = process.argv.includes(HIDDEN_ARG) || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin)
    // Klasör taşındıysa kayıtlı yol eskimiş olabilir
    if (c.login) setLogin(true)
    createWindow(atLogin && c.background)
    setInterval(() => { if (cloudUrl()) void cloud.refresh() }, 5 * 60000)
    const news = () => forms.poll().catch(() => {}) // internet yoksa sonraki denemede alınır
    setTimeout(news, 8000); setInterval(news, 5 * 60000)
    startServer().catch(e => console.error('Alıcı uç başlatılamadı:', e.message))
  })
  app.on('window-all-closed', () => app.quit())
}
