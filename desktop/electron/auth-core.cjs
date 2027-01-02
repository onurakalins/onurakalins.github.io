// Hesap kuralları. Aynı kod bilgisayardaki dosyayla da Supabase'deki tablolarla da çalışır (supabase/olustur.mjs).
// Şifreler geri çevrilemeyen özet (scrypt) olarak saklanır.
const crypto = require('node:crypto')

const EMAIL = /^[^\s@<>()[\]"',;:\\]+@[^\s@<>()[\]"',;:\\]+\.[^\s@<>()[\]"',;:\\.]{2,}$/
const isEmail = t => typeof t === 'string' && t.length <= 254 && EMAIL.test(t)
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, FREE_TRIES = 5
/** izleyici verileri görür, rapor alır, kayıt değiştirmez */
const ROLES = ['yonetici', 'kullanici', 'izleyici']
const CODE_LIFE = 10 * 60000, CODE_TRIES = 5, RESEND = 60000, PER_HOUR = 6
const scrypt = (text, salt) => new Promise((ok, no) => crypto.scrypt(text.normalize('NFKC'), salt, 32, COST, (e, k) => e ? no(e) : ok(k)))
async function hash(text) { const salt = crypto.randomBytes(16); return `${salt.toString('base64')}:${(await scrypt(text, salt)).toString('base64')}` }
const DUMMY = `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`
async function verify(text, stored) { const [s, h] = (stored ?? DUMMY).split(':'), k = await scrypt(String(text), Buffer.from(s, 'base64')); return crypto.timingSafeEqual(k, Buffer.from(h, 'base64')) && !!stored }

/** Büyük harfle ya da Türkçe klavyeyle yazılan I ve İ aynı hesabı açsın. */
const norm = u => String(u ?? '').trim().replace(/[İIı]/g, 'i').toLowerCase()
const cleanEmail = e => { const t = norm(e); if (t && !isEmail(t)) throw new Error('Geçerli bir e-posta adresi yazın.'); return t }
const mask = e => e.replace(/^(.)[^@]*/, '$1***')
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 20 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')
const plainCode = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const checkUser = u => { if (!/^[a-z0-9._-]{3,32}$/.test(u)) throw new Error('Kullanıcı adı 3-32 karakter olmalı. Yalnızca harf, rakam, nokta, çizgi kullanın; Türkçe karakter ve boşluk kullanmayın.') }
const checkPass = (p, u) => { if (typeof p !== 'string' || p.length < 8) throw new Error('Şifre en az 8 karakter olmalı.'); if (p.length > 200) throw new Error('Şifre çok uzun.'); if (norm(p) === u) throw new Error('Şifre kullanıcı adıyla aynı olamaz.') }

/**
 * @param read/store hesap belgesini verir ve saklar; belge yoksa read null döner
 * @param mem kodlar ve gönderim zamanları  @param session açık oturum (current) ve kod bekleyen giriş (pending)
 */
function createCore({ read, store, now = Date.now, mail = { ready: () => false, send: async () => {} }, mem = { codes: new Map(), sends: new Map() }, session = { current: null, pending: null } }) {
  const { codes, sends } = mem
  let queue = Promise.resolve()
  // Eşzamanlı istekler deneme sayacını atlatmasın
  const serial = fn => (...a) => { const r = queue.then(() => fn(...a)); queue = r.catch(() => {}); return r }
  const must = () => { const d = read(); if (!d) throw new Error('Henüz kullanıcı yok.'); return d }
  /** Girişte kod sorma açıkken adresini doğrulamayan kullanıcı, doğrulayana kadar programa giremez. Kurtarma koduyla giren yönetici, posta çalışmıyorsa dışarıda kalmasın diye ayrıdır. */
  const mustVerify = (u, d) => !!d.twoStep && !u.emailOk && mail.ready() && !(session.recovered && session.current === u.username)
  const pub = (u, d) => ({ username: u.username, name: u.name, role: u.role, mustChange: !!u.mustChange, mustVerify: mustVerify(u, d), email: u.email ?? '', emailOk: !!u.emailOk })
  const find = (d, id) => { const n = norm(id); return d.users.find(u => u.username === n || n && u.email === n) }
  const free = (d, email, u) => { if (email && d.users.some(x => x !== u && x.email === email)) throw new Error('Bu e-posta adresi başka bir hesapta kayıtlı.') }
  /** Aynı adrese bir dakika içinde ikinci kod gitmez; ilk kod geçerli kalır. */
  async function issue(kind, u, to, what) {
    const key = `${kind}:${u.username}`, old = codes.get(key), t = now()
    if (old && old.to === to && old.tries < CODE_TRIES && t - old.at < RESEND) return
    const recent = (sends.get(u.username) ?? []).filter(x => t - x < 3600000)
    if (recent.length >= PER_HOUR) throw new Error(`Bu hesap için çok fazla kod istendi. ${waitText(recent[0] + 3600000)} sonra yeniden deneyin.`)
    const code = String(crypto.randomInt(1e6)).padStart(6, '0')
    sends.set(u.username, [...recent, t])
    await mail.send({ to, subject: 'Yaprak doğrulama kodu', text: `Merhaba ${u.name},\n\n${what} için doğrulama kodunuz: ${code}\n\nKod 10 dakika geçerlidir. Bu isteği siz yapmadıysanız kodu kimseyle paylaşmayın ve yöneticinize haber verin.\n\nYaprak` })
    codes.set(key, { code, to, at: now(), tries: 0 })
  }
  /** keep: kod doğrulanır ama harcanmaz, sonraki adımda yeniden sorulur. */
  function redeem(kind, username, text, keep) {
    const key = `${kind}:${username}`, c = codes.get(key), given = String(text ?? '').replace(/\D/g, '')
    if (!c || now() - c.at > CODE_LIFE) { codes.delete(key); throw new Error('Kodun süresi dolmuş. Yeni kod isteyin.') }
    if (c.tries >= CODE_TRIES) throw new Error('Bu kod çok kez yanlış girildi. Yeni kod isteyin.')
    if (given.length !== 6 || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(c.code))) { c.tries++; throw new Error('Kod yanlış.') }
    if (!keep) codes.delete(key)
    return c.to
  }
  const needMail = () => { if (!mail.ready()) throw new Error('E-posta gönderimi ayarlanmamış. Yöneticinize başvurun.') }
  const waitText = until => { const s = Math.ceil((until - now()) / 1000); return s > 90 ? `${Math.ceil(s / 60)} dakika` : `${s} saniye` }
  const fail = g => { g.fails = (g.fails ?? 0) + 1; if (g.fails >= FREE_TRIES) g.until = now() + Math.min(900, 30 * 2 ** (g.fails - FREE_TRIES)) * 1000 }
  const guard = g => { if (g?.until > now()) throw new Error(`Çok fazla yanlış deneme yapıldı. ${waitText(g.until)} sonra yeniden deneyin.`) }
  const clear = g => { delete g.fails; delete g.until }
  const admins = d => d.users.filter(u => u.role === 'yonetici' && u.active)
  function admin() {
    const d = must(), me = session.current && d.users.find(u => u.username === session.current)
    if (!me?.active || me.role !== 'yonetici' || me.mustChange || mustVerify(me, d)) throw new Error('Bu işlem için yönetici olarak giriş yapmalısınız.')
    return d
  }
  const enter = (d, u) => { clear(u); u.lastLogin = new Date(now()).toISOString(); d.last = u.username; store(d); session.current = u.username; session.recovered = false; return { user: pub(u, d) } }
  const list = d => d.users.map(u => ({ ...pub(u, d), active: u.active, createdAt: u.createdAt, lastLogin: u.lastLogin ?? null, me: u.username === session.current }))

  return {
    state() { const d = read(), u = d?.users.find(x => x.username === session.current); return { setup: !d, user: u ? pub(u, d) : null, last: d?.last ?? '', mail: mail.ready(), twoStep: !!d?.twoStep } },
    setup: serial(async ({ username, name, password, email }) => {
      if (read()) throw new Error('Yönetici hesabı zaten var.')
      const u = norm(username); checkUser(u); checkPass(password, u)
      const address = cleanEmail(email), code = newCode(), at = new Date(now()).toISOString()
      store({ users: [{ username: u, name: String(name ?? '').trim() || u, role: 'yonetici', active: true, email: address, hash: await hash(password), createdAt: at, lastLogin: at }], recovery: { hash: await hash(plainCode(code)) }, last: u })
      session.current = u
      const d = read(); return { user: pub(d.users[0], d), code }
    }),
    login: serial(async (username, password) => {
      const d = must(), u = find(d, username)
      session.pending = null; guard(u)
      const good = await verify(password, u?.hash)
      if (!good) { if (u) { fail(u); store(d) } throw new Error('Kullanıcı adı ya da şifre yanlış.') }
      if (!u.active) throw new Error('Bu hesap kapatılmış. Yöneticinize başvurun.')
      if (d.twoStep && u.emailOk && mail.ready()) { await issue('giris', u, u.email, 'Programa giriş'); session.pending = u.username; return { sentTo: mask(u.email) } }
      return enter(d, u)
    }),
    /** İki adımlı girişin ikinci adımı; şifre bu oturumda doğrulanmış olmalı. */
    loginCode: serial(async code => {
      const d = must(), u = session.pending && d.users.find(x => x.username === session.pending)
      if (!u?.active) throw new Error('Önce kullanıcı adınız ve şifrenizle girin.')
      redeem('giris', u.username, code); session.pending = null
      return enter(d, u)
    }),
    /** Hesabın var olup olmadığını söylemez; kod yalnızca hesapta kayıtlı adrese gider. */
    forgot: serial(async id => { needMail(); const u = find(must(), id); if (u?.active && u.email) await issue('unuttum', u, u.email, 'Şifre yenileme') }),
    /** Yeni şifre sorulmadan önce kodu dener. */
    forgotCheck: serial(async (id, code) => { const u = find(must(), id); if (!u?.active || !u.email) throw new Error('Kod yanlış.'); redeem('unuttum', u.username, code, true) }),
    forgotDone: serial(async (id, code, newPass) => {
      const d = must(), u = find(d, id)
      if (!u?.active || !u.email) throw new Error('Kod yanlış.')
      checkPass(newPass, u.username)
      // Kod bu adrese gittiği için adres de doğrulanmış olur
      if (redeem('unuttum', u.username, code) === u.email) u.emailOk = true
      u.hash = await hash(newPass); delete u.mustChange; clear(u)
      return enter(d, u).user
    }),
    /** Kayıtlı adresi doğrular ya da yeni adres ister. Yeni adres kodla doğrulanana kadar eskisi geçerlidir. */
    emailStart: serial(async (email, password) => {
      needMail()
      const d = must(), u = d.users.find(x => x.username === session.current && x.active), to = cleanEmail(email)
      if (!u) throw new Error('Önce giriş yapın.')
      if (!to) throw new Error('E-posta adresinizi yazın.')
      // Şifreyi ele geçiren biri kodu kendi adresine yönlendiremesin
      if (mustVerify(u, d) && u.email && to !== u.email) throw new Error('Kod yalnızca hesabınızda kayıtlı adrese gider. Adres yanlışsa yöneticinize başvurun.')
      free(d, to, u)
      if (to !== u.email) { guard(u); if (!await verify(password ?? '', u.hash)) { fail(u); store(d); throw new Error('Şu anki şifre yanlış.') } }
      await issue('adres', u, to, 'E-posta adresinizi doğrulama')
      return mask(to)
    }),
    emailDone: serial(async code => {
      const d = must(), u = d.users.find(x => x.username === session.current && x.active)
      if (!u) throw new Error('Önce giriş yapın.')
      const to = redeem('adres', u.username, code)
      free(d, to, u); u.email = to; u.emailOk = true; store(d)
      return pub(u, d)
    }),
    twoStep: serial(async on => {
      const d = admin()
      if (on) { needMail(); if (!d.users.find(u => u.username === session.current).emailOk) throw new Error('Önce kendi e-posta adresinizi doğrulayın.') }
      d.twoStep = !!on; store(d)
    }),
    assertAdmin: () => { admin() },
    logout() { session.current = null; session.pending = null; session.recovered = false },
    password: serial(async (oldPass, newPass) => {
      const d = must(), u = d.users.find(x => x.username === session.current && x.active)
      if (!u) throw new Error('Önce giriş yapın.')
      guard(u)
      if (!await verify(oldPass, u.hash)) { fail(u); store(d); throw new Error('Şu anki şifre yanlış.') }
      checkPass(newPass, u.username)
      if (oldPass === newPass) throw new Error('Yeni şifre eskisinden farklı olmalı.')
      u.hash = await hash(newPass); delete u.mustChange; clear(u); store(d)
      return pub(u, d)
    }),
    /** Şifresini unutan yönetici için. Kod bir kez geçer, yenisi verilir. */
    recover: serial(async (code, username, newPass) => {
      const d = must(), u = d.users.find(x => x.username === norm(username))
      guard(d.recovery)
      if (!await verify(plainCode(code), d.recovery.hash) || !u || u.role !== 'yonetici') { fail(d.recovery); store(d); throw new Error('Kurtarma kodu ya da yönetici kullanıcı adı yanlış.') }
      checkPass(newPass, u.username)
      const next = newCode()
      u.hash = await hash(newPass); u.active = true; delete u.mustChange; clear(u); u.lastLogin = new Date(now()).toISOString(); d.recovery = { hash: await hash(plainCode(next)) }; d.last = u.username; store(d); session.current = u.username; session.recovered = true
      return { user: pub(u, d), code: next }
    }),
    list: () => list(admin()),
    /** password doluysa şifre sıfırlanır; kullanıcı ilk girişte kendi şifresini belirler. */
    save: serial(async ({ username, name, role, active, password, isNew, email }) => {
      const d = admin(), key = norm(username), old = d.users.find(x => x.username === key)
      if (!ROLES.includes(role)) throw new Error('Yetki geçersiz.')
      if (isNew) { checkUser(key); if (old) throw new Error('Bu kullanıcı adı zaten var.') } else if (!old) throw new Error('Kullanıcı bulunamadı.')
      if (isNew || password) checkPass(password, key)
      if (!isNew && key === session.current && password) throw new Error('Kendi şifrenizi sağ üstteki adınıza tıklayarak değiştirin.')
      const address = email === undefined ? old?.email ?? '' : cleanEmail(email); free(d, address, old)
      if (key === session.current && address !== (old.email ?? '') && d.twoStep && mail.ready()) throw new Error('Girişte kod sorma açık. Kendi adresinizi sağ üstteki adınıza tıklayıp E-posta bölümünden değiştirin, yeni adres kodla doğrulanır.')
      const u = old ?? { username: key, createdAt: new Date(now()).toISOString() }
      const last = old && admins(d).length === 1 && admins(d)[0] === old
      if (last && (role !== 'yonetici' || !active)) throw new Error('Son yöneticinin yetkisi alınamaz ve hesabı kapatılamaz.')
      if (key === session.current && !active) throw new Error('Kendi hesabınızı kapatamazsınız.')
      Object.assign(u, { name: String(name ?? '').trim() || key, role, active: !!active })
      if (address !== (u.email ?? '')) { u.email = address; delete u.emailOk; codes.delete(`unuttum:${key}`) }
      if (password) { u.hash = await hash(password); u.mustChange = true; clear(u) }
      if (isNew) d.users.push(u)
      store(d)
      return list(d)
    }),
    remove: serial(async username => {
      const d = admin(), key = norm(username)
      if (key === session.current) throw new Error('Kendi hesabınızı silemezsiniz.')
      if (!d.users.some(x => x.username === key)) throw new Error('Kullanıcı bulunamadı.')
      d.users = d.users.filter(x => x.username !== key); if (d.last === key) d.last = ''
      store(d)
      return list(d)
    }),
    newRecovery: serial(async () => { const d = admin(), code = newCode(); d.recovery = { hash: await hash(plainCode(code)) }; store(d); return code }),
  }
}
/** Başka yerden taşınan hesaplar: beklenmeyen alan ya da biçim kabul edilmez. */
function checkImport(d) {
  const bad = () => { throw new Error('Taşınan hesap bilgisi geçersiz.') }, isHash = h => typeof h === 'string' && /^[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{43}=$/.test(h), when = t => t && !Number.isNaN(Date.parse(t)) ? new Date(t).toISOString() : null
  if (!Array.isArray(d?.users) || !d.users.length || d.users.length > 1000 || !isHash(d.recovery?.hash)) bad()
  const names = new Set(), mails = new Set()
  const users = d.users.map(u => {
    checkUser(u.username); const email = cleanEmail(u.email)
    if (names.has(u.username) || email && mails.has(email) || !isHash(u.hash) || !ROLES.includes(u.role)) bad()
    names.add(u.username); if (email) mails.add(email)
    return { username: u.username, name: String(u.name ?? '').slice(0, 120) || u.username, role: u.role, active: u.active === true, email, emailOk: !!email && u.emailOk === true, mustChange: u.mustChange === true, hash: u.hash, createdAt: when(u.createdAt) ?? new Date().toISOString(), lastLogin: when(u.lastLogin) }
  })
  if (!users.some(u => u.active && u.role === 'yonetici')) bad()
  return { users, recovery: { hash: d.recovery.hash }, twoStep: false, last: '' }
}
module.exports = { createCore, checkImport, hash, verify, norm, isEmail, cleanEmail, mask, newCode, plainCode, checkUser, checkPass, ROLES }
