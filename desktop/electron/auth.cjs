// Kullanıcı hesapları. Şifreler geri çevrilemeyen özet (scrypt) olarak saklanır; oturum yalnızca ana süreçte tutulur.
const crypto = require('node:crypto')
const fs = require('node:fs')

const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, FREE_TRIES = 5
const scrypt = (text, salt) => new Promise((ok, no) => crypto.scrypt(text.normalize('NFKC'), salt, 32, COST, (e, k) => e ? no(e) : ok(k)))
async function hash(text) { const salt = crypto.randomBytes(16); return `${salt.toString('base64')}:${(await scrypt(text, salt)).toString('base64')}` }
const DUMMY = `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`
async function verify(text, stored) { const [s, h] = (stored ?? DUMMY).split(':'), k = await scrypt(String(text), Buffer.from(s, 'base64')); return crypto.timingSafeEqual(k, Buffer.from(h, 'base64')) && !!stored }

/** Büyük harfle ya da Türkçe klavyeyle yazılan I ve İ aynı hesabı açsın. */
const norm = u => String(u ?? '').trim().replace(/[İIı]/g, 'i').toLowerCase()
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 20 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')
const plainCode = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const checkUser = u => { if (!/^[a-z0-9._-]{3,32}$/.test(u)) throw new Error('Kullanıcı adı 3-32 karakter olmalı. Yalnızca harf, rakam, nokta, çizgi kullanın; Türkçe karakter ve boşluk kullanmayın.') }
const checkPass = (p, u) => { if (typeof p !== 'string' || p.length < 8) throw new Error('Şifre en az 8 karakter olmalı.'); if (p.length > 200) throw new Error('Şifre çok uzun.'); if (norm(p) === u) throw new Error('Şifre kullanıcı adıyla aynı olamaz.') }

/** @param file kullanıcı dosyasının yolunu veren işlev  @param write(yol, metin) yarım kalmayan yazma */
function createAuth({ file: where, write, now = Date.now }) {
  let current = null, queue = Promise.resolve()
  // Eşzamanlı istekler deneme sayacını atlatmasın
  const serial = fn => (...a) => { const r = queue.then(() => fn(...a)); queue = r.catch(() => {}); return r }
  function read() {
    const file = where()
    let found = false
    for (const p of [file, `${file}.yedek`]) {
      if (!fs.existsSync(p)) continue
      found = true
      try { const d = JSON.parse(fs.readFileSync(p, 'utf8')); if (Array.isArray(d.users) && d.users.length) return d } catch { /* yedeği dene */ }
    }
    // Bozuk dosya "ilk kurulum" sayılırsa herkes yönetici olabilirdi
    if (found) throw new Error('Kullanıcı dosyası okunamadı. Dosya bozulmuş olabilir.')
    return null
  }
  const store = d => { const file = where(), t = JSON.stringify(d, null, 1); write(file, t); write(`${file}.yedek`, t) }
  const must = () => { const d = read(); if (!d) throw new Error('Henüz kullanıcı yok.'); return d }
  const pub = u => ({ username: u.username, name: u.name, role: u.role, mustChange: !!u.mustChange })
  const waitText = until => { const s = Math.ceil((until - now()) / 1000); return s > 90 ? `${Math.ceil(s / 60)} dakika` : `${s} saniye` }
  const fail = g => { g.fails = (g.fails ?? 0) + 1; if (g.fails >= FREE_TRIES) g.until = now() + Math.min(900, 30 * 2 ** (g.fails - FREE_TRIES)) * 1000 }
  const guard = g => { if (g?.until > now()) throw new Error(`Çok fazla yanlış deneme yapıldı. ${waitText(g.until)} sonra yeniden deneyin.`) }
  const clear = g => { delete g.fails; delete g.until }
  const admins = d => d.users.filter(u => u.role === 'yonetici' && u.active)
  function admin() {
    const d = must(), me = current && d.users.find(u => u.username === current)
    if (!me?.active || me.role !== 'yonetici' || me.mustChange) throw new Error('Bu işlem için yönetici olarak giriş yapmalısınız.')
    return d
  }
  const list = d => d.users.map(u => ({ ...pub(u), active: u.active, createdAt: u.createdAt, lastLogin: u.lastLogin ?? null, me: u.username === current }))

  return {
    state() { const d = read(), u = d?.users.find(x => x.username === current); return { setup: !d, user: u ? pub(u) : null, last: d?.last ?? '' } },
    setup: serial(async ({ username, name, password }) => {
      if (read()) throw new Error('Yönetici hesabı zaten var.')
      const u = norm(username); checkUser(u); checkPass(password, u)
      const code = newCode(), at = new Date(now()).toISOString()
      store({ users: [{ username: u, name: String(name ?? '').trim() || u, role: 'yonetici', active: true, hash: await hash(password), createdAt: at, lastLogin: at }], recovery: { hash: await hash(plainCode(code)) }, last: u })
      current = u
      return { user: pub(read().users[0]), code }
    }),
    login: serial(async (username, password) => {
      const d = must(), name = norm(username), u = d.users.find(x => x.username === name)
      guard(u)
      const good = await verify(password, u?.hash)
      if (!good) { if (u) { fail(u); store(d) } throw new Error('Kullanıcı adı ya da şifre yanlış.') }
      if (!u.active) throw new Error('Bu hesap kapatılmış. Yöneticinize başvurun.')
      clear(u); u.lastLogin = new Date(now()).toISOString(); d.last = u.username; store(d); current = u.username
      return pub(u)
    }),
    logout() { current = null },
    password: serial(async (oldPass, newPass) => {
      const d = must(), u = d.users.find(x => x.username === current)
      if (!u) throw new Error('Önce giriş yapın.')
      guard(u)
      if (!await verify(oldPass, u.hash)) { fail(u); store(d); throw new Error('Şu anki şifre yanlış.') }
      checkPass(newPass, u.username)
      if (oldPass === newPass) throw new Error('Yeni şifre eskisinden farklı olmalı.')
      u.hash = await hash(newPass); delete u.mustChange; clear(u); store(d)
      return pub(u)
    }),
    /** Şifresini unutan yönetici için. Kod bir kez geçer, yenisi verilir. */
    recover: serial(async (code, username, newPass) => {
      const d = must(), u = d.users.find(x => x.username === norm(username))
      guard(d.recovery)
      if (!await verify(plainCode(code), d.recovery.hash) || !u || u.role !== 'yonetici') { fail(d.recovery); store(d); throw new Error('Kurtarma kodu ya da yönetici kullanıcı adı yanlış.') }
      checkPass(newPass, u.username)
      const next = newCode()
      u.hash = await hash(newPass); u.active = true; delete u.mustChange; clear(u); u.lastLogin = new Date(now()).toISOString(); d.recovery = { hash: await hash(plainCode(next)) }; d.last = u.username; store(d); current = u.username
      return { user: pub(u), code: next }
    }),
    list: () => list(admin()),
    /** password doluysa şifre sıfırlanır; kullanıcı ilk girişte kendi şifresini belirler. */
    save: serial(async ({ username, name, role, active, password, isNew }) => {
      const d = admin(), key = norm(username), old = d.users.find(x => x.username === key)
      if (!['yonetici', 'kullanici'].includes(role)) throw new Error('Yetki geçersiz.')
      if (isNew) { checkUser(key); if (old) throw new Error('Bu kullanıcı adı zaten var.') } else if (!old) throw new Error('Kullanıcı bulunamadı.')
      if (isNew || password) checkPass(password, key)
      if (!isNew && key === current && password) throw new Error('Kendi şifrenizi sağ üstteki adınıza tıklayarak değiştirin.')
      const u = old ?? { username: key, createdAt: new Date(now()).toISOString() }
      const last = old && admins(d).length === 1 && admins(d)[0] === old
      if (last && (role !== 'yonetici' || !active)) throw new Error('Son yöneticinin yetkisi alınamaz ve hesabı kapatılamaz.')
      if (key === current && !active) throw new Error('Kendi hesabınızı kapatamazsınız.')
      Object.assign(u, { name: String(name ?? '').trim() || key, role, active: !!active })
      if (password) { u.hash = await hash(password); u.mustChange = true; clear(u) }
      if (isNew) d.users.push(u)
      store(d)
      return list(d)
    }),
    remove: serial(async username => {
      const d = admin(), key = norm(username)
      if (key === current) throw new Error('Kendi hesabınızı silemezsiniz.')
      if (!d.users.some(x => x.username === key)) throw new Error('Kullanıcı bulunamadı.')
      d.users = d.users.filter(x => x.username !== key); if (d.last === key) d.last = ''
      store(d)
      return list(d)
    }),
    newRecovery: serial(async () => { const d = admin(), code = newCode(); d.recovery = { hash: await hash(plainCode(code)) }; store(d); return code }),
  }
}
module.exports = { createAuth }
