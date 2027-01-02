// Hesapların Supabase Auth'ta durduğu hali: yerel hesaplarla aynı işlemleri yaprak-hesap işlevine sorar. token, Auth oturumunu taşır ve yalnızca bellekte durur.
const { hash, norm, verify } = require('./auth-core.cjs')

const OFFLINE_DAYS = 14, DAY = 86400000
class Unreachable extends Error {}
/** https://abc.supabase.co; panelden kopyalanan adresin sonundaki yol atılır. Yerel deneme için 127.0.0.1 de olur. */
function cleanUrl(text) {
  let u; try { u = new URL(String(text ?? '').trim()) } catch { u = null }
  if (u && (u.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(u.hostname) || u.protocol === 'http:' && u.hostname === '127.0.0.1')) return u.origin
  throw new Error('Proje adresini https://….supabase.co biçiminde yazın.')
}

/**
 * @param url() proje adresi  @param read/write önbellek dosyası: son kullanıcı ve çevrimdışı giriş özetleri
 * @param onEnd oturum sunucuda kapatıldığında çağrılır
 */
function createCloud({ url, read, write, fetch, now = Date.now, onEnd = () => {} }) {
  let token = null, user = null
  const cache = () => ({ last: '', mail: true, twoStep: false, offline: {}, ...read() })
  async function post(base, op, args) {
    let r, body
    try {
      r = await fetch(`${base}/functions/v1/yaprak-hesap`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, args, token }), signal: AbortSignal.timeout(45000), credentials: 'omit', redirect: 'error' })
      body = await r.json().catch(() => null)
    } catch { throw new Unreachable("Supabase'e ulaşılamadı. İnternet bağlantınızı kontrol edin.") }
    if (body && ('state' in body || body.error && r.status < 500)) return body
    if (r.status === 404) throw new Error('Bu adreste Yaprak hesap servisi bulunamadı. Proje adresini kontrol edin.')
    throw new Unreachable(body?.error?.includes?.('Hesap servisinde') ? body.error : 'Supabase projesi yanıt vermiyor. Uzun süre kullanılmayan ücretsiz projeler duraklatılır; Supabase panelinden yeniden başlatın.')
  }
  async function call(op, ...args) {
    if (user?.offline) throw new Error('İnternetsiz girdiniz. Bu işlem için çıkış yapıp internet varken yeniden girin.')
    const r = await post(url(), op, args)
    if ('token' in r) token = r.token
    if (r.state) {
      if (r.state.setup) { token = null; user = null } else user = r.state.user
      const c = cache(), n = { ...c, mail: r.state.mail, twoStep: r.state.twoStep, last: user?.username ?? c.last }
      // İki adımlı giriş açıksa internetsiz giriş, kodu atlatmanın yolu olurdu
      if (n.twoStep) n.offline = {}
      if (JSON.stringify(n) !== JSON.stringify(c)) write(n)
    }
    if (r.error) throw new Error(r.error)
    return r.value
  }
  async function remember(password) {
    if (!user) return
    const c = cache(); if (c.twoStep) return
    write({ ...c, offline: { ...c.offline, [user.username]: { user, hash: await hash(password), at: now() } } })
  }
  async function offline(username, password, cause) {
    const c = cache(), n = norm(username), key = Object.keys(c.offline).find(k => k === n || n && c.offline[k].user.email === n), o = c.offline[key]
    if (c.twoStep || !o || now() - o.at > OFFLINE_DAYS * DAY) throw new Error(`${cause.message} Bu bilgisayarda son ${OFFLINE_DAYS} günde girmiş kullanıcılar internetsiz de girebilir${c.twoStep ? ', ama girişte kod sorma açıkken bu kapalıdır' : ''}.`)
    if (o.until > now()) throw new Error('Çok fazla yanlış deneme yapıldı. Biraz sonra yeniden deneyin.')
    if (!await verify(password, o.hash)) { o.fails = (o.fails ?? 0) + 1; if (o.fails >= 5) o.until = now() + Math.min(900, 30 * 2 ** (o.fails - 5)) * 1000; write(c); throw new Error('Kullanıcı adı ya da şifre yanlış.') }
    delete o.fails; delete o.until; write({ ...c, last: key }); user = { ...o.user, offline: true }
    return { user }
  }
  async function forget(username, password) {
    const c = cache(), n = norm(username), key = Object.keys(c.offline).find(k => k === n || n && c.offline[k].user.email === n)
    // Sunucunun reddettiği şifre burada hâlâ geçiyorsa hesap değişmiş ya da kapatılmıştır
    if (key && await verify(password, c.offline[key].hash)) { delete c.offline[key]; write(c) }
  }
  const pass = op => (...a) => call(op, ...a)
  return {
    signedIn: () => !!user && !user.mustChange && !user.mustVerify,
    state: () => { const c = cache(); return { setup: false, user, last: c.last, mail: c.mail && !user?.offline, twoStep: c.twoStep, cloud: true } },
    async login(username, password) {
      token = null; user = null
      let r
      try { r = await call('login', username, password) } catch (e) { if (e instanceof Unreachable) return offline(username, String(password), e); await forget(username, String(password)); throw e }
      if (r.user && !r.user.mustChange) await remember(password)
      return r
    },
    logout() { const t = token; if (t) void post(url(), 'logout', []).catch(() => {}); token = null; user = null },
    async password(old, next) { const r = await call('password', old, next); await remember(next); return r },
    async recover(code, username, next) { const r = await call('recover', code, username, next); await remember(next); return r },
    async forgotDone(id, code, next) { const r = await call('forgotDone', id, code, next); await remember(next); return r },
    ...Object.fromEntries(['loginCode', 'forgot', 'forgotCheck', 'emailStart', 'emailDone', 'twoStep', 'list', 'save', 'remove', 'newRecovery'].map(n => [n, pass(n)])),
    setup: async () => { throw new Error('Yönetici hesabı zaten var.') },
    /** Yalnızca Supabase'e ulaşmadan yapılabilen yerel işlemler için; sunucu kendi yetkisini ayrıca denetler. */
    assertAdmin() { if (!user || user.role !== 'yonetici' || user.mustChange || user.mustVerify) throw new Error('Bu işlem için yönetici olarak giriş yapmalısınız.') },
    /** Başka bilgisayarda kapatılan hesap burada da kilitlensin. */
    async refresh() { if (!token || !user) return; const was = user.mustVerify; try { await call('state') } catch { return }
      // Kod sorma başka bilgisayarda açıldıysa doğrulanmamış kullanıcı yeniden girip adresini doğrular
      if (user?.mustVerify && !was) this.logout()
      if (!user) { token = null; onEnd() } },
    probe: async base => { const r = await post(base, 'state', []); if (r.state?.setup !== false) throw new Error('Bu projede henüz Yaprak hesabı yok. Önce yönetici, hesapların bulunduğu bilgisayarda Yönetim bölümünden taşımalı.') },
    move: async (base, code, doc) => { const r = await post(base, 'kur', [code, doc]); if (r.error) throw new Error(r.error); return r.value },
  }
}
module.exports = { createCloud, cleanUrl }
