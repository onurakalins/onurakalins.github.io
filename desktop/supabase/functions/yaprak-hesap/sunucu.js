// Programın hesap işlemlerini Supabase Auth'a çevirir. Şifre denetimi, oturum anahtarı ve posta Auth'un işidir.
import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'
import { checkImport, checkPass, checkUser, cleanEmail, hash, mask, newCode, norm, plainCode, ROLES, verify } from './hesap.js'

const HOUR = 3600000, SESSION = 12 * HOUR, WAITING = HOUR / 4, MAX = 512 * 1024, FREE_TRIES = 5, CODE_TRIES = 5
/** Auth her kullanıcıdan adres ister. E-postası olmayan kullanıcıya posta gitmeyen bu adres yazılır. */
const NONE = '@yaprak.invalid', FOREVER = '876000h'
const sha = t => crypto.createHash('sha256').update(t).digest('hex'), random = () => crypto.randomBytes(32).toString('base64url')
const ms = t => t ? new Date(t).getTime() : 0, iso = t => t ? new Date(t).toISOString() : null
const claims = jwt => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
const pack = t => t && `y.${Buffer.from(JSON.stringify(t)).toString('base64url')}`
const unpack = t => { try { const x = JSON.parse(Buffer.from(t.slice(2), 'base64url').toString()); return x && typeof x === 'object' ? x : {} } catch { return {} } }

const WRONG = 'Kullanıcı adı ya da şifre yanlış.', BAD_CODE = 'Kod yanlış ya da süresi dolmuş.', CLOSED = 'Bu hesap kapatılmış. Yöneticinize başvurun.', NO_MAIL = "Supabase postayı gönderemedi. Yönetici, Supabase panelinde posta hesabını (SMTP) tanımlamalı ya da düzeltmelidir."
const TEXT = {
  invalid_credentials: WRONG, user_banned: CLOSED, otp_expired: BAD_CODE, same_password: 'Yeni şifre eskisinden farklı olmalı.', weak_password: 'Supabase bu şifreyi yeterince güçlü bulmadı. Daha uzun, harf ve rakam içeren bir şifre seçin.',
  email_exists: 'Bu e-posta adresi başka bir hesapta kayıtlı.', email_address_invalid: 'Geçerli bir e-posta adresi yazın.', email_address_not_authorized: NO_MAIL, hook_timeout: NO_MAIL,
  over_email_send_rate_limit: "Supabase'in saatlik posta sınırı doldu. Bir süre sonra yeniden deneyin.", over_request_rate_limit: 'Çok fazla istek gönderildi. Birkaç dakika sonra yeniden deneyin.', reauthentication_needed: 'Şifre değiştirmek için çıkış yapıp yeniden girin.',
}
class AuthError extends Error { constructor(code, text) { super(text); this.code = code } }

/**
 * @param q(metin, değerler) => satırlar  @param tx(fn) aynı işlevi işlem içinde verir
 * @param url Supabase Auth adresi  @param anon/service projenin genel ve yönetici anahtarı; ikisi de sunucudan çıkmaz
 */
export function createServer({ q, tx, url, anon, service, fetch = globalThis.fetch, now = Date.now, log = console.error }) {
  async function api(method, path, body, bearer) {
    const admin = path.startsWith('/admin'), key = admin ? service : anon, auth = bearer ?? (key.startsWith('sb_') ? null : key)
    const r = await fetch(url + path, { method, headers: { 'Content-Type': 'application/json', apikey: key, ...(auth && { Authorization: `Bearer ${auth}` }) }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({}))
    if (r.ok) return j
    const code = j.error_code ?? '', wait = code === 'over_email_send_rate_limit' && /after (\d+) second/.exec(j.msg)?.[1]
    if (wait) throw new AuthError('bekle', `Yeni kod için ${wait} saniye bekleyin.`)
    if (code in TEXT) throw new AuthError(code, TEXT[code])
    if (/sending .*email/i.test(j.msg)) { log('posta:', j.msg); throw new AuthError('posta', NO_MAIL) }
    throw Object.assign(new TypeError(`Auth ${r.status} ${method} ${path.split('/').slice(0, 3).join('/')}: ${code} ${j.msg ?? ''}`), { status: r.status, code })
  }
  const grant = (email, password) => api('POST', '/token?grant_type=password', { email, password })
  const signOut = a => api('POST', '/logout?scope=local', undefined, a).catch(() => {})
  const PROFILE = `select p.*, u.email as adres, u.banned_until > now() as kapali from yaprak.profiller p join auth.users u on u.id = p.id`
  const real = p => p.adres?.endsWith(NONE) ? '' : p.adres ?? ''
  const byId = async (id, on = q) => (await on(`${PROFILE} where p.id = $1::text::uuid`, [id]))[0]
  const find = async id => { const n = norm(id); return n ? (await q(`${PROFILE} where p.kullanici_adi = $1 or (u.email = $1 and u.email not like '%${NONE}')`, [n]))[0] : undefined }
  const everyone = on => on(`${PROFILE} order by p.olusturma, p.kullanici_adi`)
  /** Kullanıcı kaydı değiştiren yönetim işlemleri sıraya girer; son yönetici denetimi atlatılamaz. */
  const locked = fn => tx(async t => { await t("select pg_advisory_xact_lock(hashtext('yaprak.profiller'))"); return fn(t) })

  // Deneme, şifre denetlenmeden önce sayılır: eşzamanlı istekler sayacı atlatamaz
  const waitText = until => { const s = Math.ceil((ms(until) - now()) / 1000); return s > 90 ? `${Math.ceil(s / 60)} dakika` : `${Math.max(1, s)} saniye` }
  async function attempt(table, id) {
    const [n, l, key] = table === 'ayar' ? ['kurtarma_yanlis', 'kurtarma_kilit', '$1::text::smallint'] : ['yanlis', 'kilit', '$1::text::uuid'], at = '$2::text::timestamptz'
    const [r] = await q(`update yaprak.${table} set ${n} = ${n} + 1, ${l} = case when ${n} + 1 >= ${FREE_TRIES} then ${at} + make_interval(secs => least(900, 30 * 2 ^ least(${n} + 1 - ${FREE_TRIES}, 10))) end where id = ${key} and (${l} is null or ${l} <= ${at}) returning id`, [String(id), iso(now())])
    if (!r) { const [x] = await q(`select ${l} as kilit from yaprak.${table} where id = ${key}`, [String(id)]); throw new Error(`Çok fazla yanlış deneme yapıldı. ${waitText(x?.kilit)} sonra yeniden deneyin.`) }
  }
  const clear = p => q('update yaprak.profiller set yanlis = 0, kilit = null where id = $1::text::uuid', [p.id])
  const cap = (pass, name) => { checkPass(pass, name); if (Buffer.byteLength(pass) > 72) throw new Error('Şifre çok uzun. En fazla 72 karakter kullanın.') }

  /** Doğru şifreyle açılan Auth oturumunu verir. Auth'tan önceki şifre ilk doğru girişte Auth'a yazılır. */
  async function check(p, password) {
    const text = String(password ?? '')
    await attempt('profiller', p.id)
    if (p.eski_ozet) {
      if (!await verify(text, p.eski_ozet)) throw new Error(WRONG)
      if (p.kapali) throw new Error(CLOSED)
      if (Buffer.byteLength(text) > 72) throw new Error('Şifreniz yeni sunucu için çok uzun. "Şifremi unuttum" ile yenileyin.')
      await api('PUT', `/admin/users/${p.id}`, { password: text }); await q('update yaprak.profiller set eski_ozet = null where id = $1::text::uuid', [p.id])
    }
    const s = await grant(p.adres, text)
    await clear(p); return s
  }
  /** Bir dakika içinde ikinci posta gitmez, ilk kod geçerli kalır. */
  async function send(p, to, method, path, body, bearer) {
    try { await api(method, path, body, bearer) } catch (e) { if (e.code !== 'bekle') throw e; if (p.kod_adres !== to) throw e; return }
    await q('update yaprak.profiller set kod_yanlis = 0, kod_adres = $2 where id = $1::text::uuid', [p.id, to])
  }
  async function redeem(p, email, type, code) {
    const [ok] = await q(`update yaprak.profiller set kod_yanlis = kod_yanlis + 1 where id = $1::text::uuid and kod_yanlis < ${CODE_TRIES} returning id`, [p.id])
    if (!ok) throw new Error('Bu kod çok kez yanlış girildi. Yeni kod isteyin.')
    const r = await api('POST', '/verify', { type, email, token: String(code ?? '').replace(/\D/g, '') || '0' })
    await q('update yaprak.profiller set kod_yanlis = 0 where id = $1::text::uuid', [p.id]); return r
  }

  /** İsteğin taşıdığı oturum; süresi dolan erişim anahtarı yenilenir. */
  async function open(token, a) {
    const t = unpack(token ?? ''), c = { ayar: a, t, p: null, next: undefined }
    if (typeof t.a !== 'string') return c
    const end = () => { c.next = null; c.t = {}; return c }, gone = e => e.code !== 'over_request_rate_limit' && (e instanceof AuthError || [400, 401, 403, 404].includes(e.status))
    try {
      let k = claims(t.a)
      if (k.exp * 1000 < now() + 30000) { const s = await api('POST', '/token?grant_type=refresh_token', { refresh_token: String(t.r) }); Object.assign(t, { a: s.access_token, r: s.refresh_token }); c.next = pack(t); k = claims(t.a) }
      const user = await api('GET', '/user', undefined, t.a), since = Math.min(...k.amr.map(x => x.timestamp)) * 1000, p = await byId(user.id)
      if (!p || p.kapali) return end()
      if (now() - since > SESSION) { await signOut(t.a); return end() }
      // Kod sorma açıkken yalnızca şifreyle açılmış oturum geçmez
      if (a.iki_adim && p.eposta_dogrulandi && since > ms(a.iki_adim_zaman) && !k.amr.some(x => x.method !== 'password') && p.kurtarma_oturumu !== k.session_id) return end()
      c.p = p; c.saved = p.kurtarma_oturumu === k.session_id; return c
    } catch (e) { if (e instanceof SyntaxError || gone(e)) return end(); throw e }
  }
  const mustVerify = (p, c) => !!c.ayar.iki_adim && !p.eposta_dogrulandi && !(c.saved && c.p?.id === p.id)
  const pub = (p, c) => ({ username: p.kullanici_adi, name: p.ad, role: p.yetki, mustChange: p.gecici_sifre, mustVerify: mustVerify(p, c), email: real(p), emailOk: p.eposta_dogrulandi })
  const list = (rows, c) => rows.map(p => ({ ...pub(p, c), active: !p.kapali, createdAt: iso(p.olusturma), lastLogin: iso(p.son_giris), me: p.id === c.p?.id }))
  /** Şifre yenilerken kod doğrulanınca açılan oturum, yeni şifre yazılana kadar giriş sayılmaz. */
  const me = c => { if (!c.p || c.t.k) throw new Error('Önce giriş yapın.'); return c.p }
  const admin = c => { const p = c.p; if (!p || c.t.k || p.yetki !== 'yonetici' || p.gecici_sifre || mustVerify(p, c)) throw new Error('Bu işlem için yönetici olarak giriş yapmalısınız.'); return p }
  async function enter(c, id, s, saved = false) {
    await q('update yaprak.profiller set son_giris = $2::text::timestamptz, bekleyen_ozet = null, kurtarma_oturumu = $3::text::uuid where id = $1::text::uuid', [id, iso(now()), saved ? claims(s.access_token).session_id : null])
    c.t = { a: s.access_token, r: s.refresh_token }; c.next = pack(c.t); c.saved = saved; c.p = await byId(id)
    return { user: pub(c.p, c) }
  }

  /** Auth'tan önceki tablodaki hesapları Auth'a taşır. Kullanıcılar bir şey yapmaz, eski şifreleri geçerlidir. */
  const migrate = () => locked(async t => {
    for (const h of await t('select * from yaprak.hesaplar order by olusturma')) {
      const body = { password: random(), email_confirm: true, ban_duration: h.etkin ? 'none' : FOREVER, user_metadata: { ad: h.ad } }, email = h.eposta ?? h.kullanici_adi + NONE
      let id
      try { id = (await api('POST', '/admin/users', { email, ...body })).id } catch (e) {
        if (e.code !== 'email_exists') throw e
        // Yarım kalmış taşıma ya da aynı projede bu adresle açılmış kullanıcı
        id = (await t('select id from auth.users where email = $1', [email]))[0].id; await api('PUT', `/admin/users/${id}`, body)
      }
      await t('insert into yaprak.profiller (id, kullanici_adi, ad, yetki, eposta_dogrulandi, gecici_sifre, eski_ozet, olusturma, son_giris) values ($1::text::uuid, $2, $3, $4, $5, $6, $7, $8::text::timestamptz, $9::text::timestamptz)', [id, h.kullanici_adi, h.ad, h.yetki, !!h.eposta && h.eposta_dogrulandi, h.gecici_sifre, h.sifre_ozet, iso(h.olusturma), iso(h.son_giris)])
      await t('delete from yaprak.hesaplar where kullanici_adi = $1', [h.kullanici_adi])
    }
  })

  const ops = {
    state() {},
    async login(c, username, password) {
      if (c.t.a) await signOut(c.t.a)
      c.t = {}; c.p = null; c.next = null
      const p = await find(username)
      if (!p) { await verify(String(password), undefined); throw new Error(WRONG) }
      const s = await check(p, password)
      if (!c.ayar.iki_adim || !p.eposta_dogrulandi) return enter(c, p.id, s)
      await signOut(s.access_token); await send(p, p.adres, 'POST', '/otp', { email: p.adres, create_user: false })
      const b = random(); await q('update yaprak.profiller set bekleyen_ozet = $2, bekleyen_bitis = $3::text::timestamptz where id = $1::text::uuid', [p.id, sha(b), iso(now() + WAITING)])
      c.next = pack({ b }); return { sentTo: mask(p.adres) }
    },
    /** İki adımlı girişin ikinci adımı; şifre az önce doğrulanmış olmalı. */
    async loginCode(c, code) {
      const [p] = typeof c.t.b === 'string' ? await q(`${PROFILE} where p.bekleyen_ozet = $1 and p.bekleyen_bitis > $2::text::timestamptz`, [sha(c.t.b), iso(now())]) : []
      if (!p || p.kapali) throw new Error('Önce kullanıcı adınız ve şifrenizle girin.')
      return enter(c, p.id, await redeem(p, p.adres, 'email', code))
    },
    async logout(c) { if (c.t.a) await signOut(c.t.a); c.t = {}; c.p = null; c.next = null },
    /** Hesabın var olup olmadığını söylemez; kod yalnızca hesapta kayıtlı adrese gider. */
    async forgot(c, id) { const p = await find(id); if (p && !p.kapali && real(p)) await send(p, p.adres, 'POST', '/recover', { email: p.adres }) },
    /** Yeni şifre sorulmadan önce kodu dener. Kod bir kez geçer, açılan oturum yalnızca şifre yenilemeye yarar. */
    async forgotCheck(c, id, code) {
      const p = await find(id)
      if (!p || p.kapali || !real(p)) throw new Error(BAD_CODE)
      if (c.t.k === 'yeni' && c.p?.id === p.id) return
      const s = await redeem(p, p.adres, 'recovery', code); c.t = { a: s.access_token, r: s.refresh_token, k: 'yeni' }; c.next = pack(c.t); c.p = p
    },
    async forgotDone(c, id, code, next) {
      const p = await find(id); cap(next, p?.kullanici_adi)
      await ops.forgotCheck(c, id, code)
      await api('PUT', '/user', { password: next }, c.t.a)
      // Kod bu adrese gittiği için adres de doğrulanmış olur
      await q('update yaprak.profiller set eski_ozet = null, gecici_sifre = false, eposta_dogrulandi = true, yanlis = 0, kilit = null where id = $1::text::uuid', [p.id])
      return (await enter(c, p.id, { access_token: c.t.a, refresh_token: c.t.r })).user
    },
    /** Kayıtlı adresi doğrular ya da yeni adres ister. Yeni adres kodla doğrulanana kadar eskisi geçerlidir. */
    async emailStart(c, email, password) {
      const p = me(c), to = cleanEmail(email), old = real(p)
      if (!to) throw new Error('E-posta adresinizi yazın.')
      // Şifreyi ele geçiren biri kodu kendi adresine yönlendiremesin
      if (mustVerify(p, c) && old && to !== old) throw new Error('Kod yalnızca hesabınızda kayıtlı adrese gider. Adres yanlışsa yöneticinize başvurun.')
      if (to !== old) {
        try { await signOut((await check(p, password)).access_token) } catch (e) { throw e.message === WRONG ? new Error('Şu anki şifre yanlış.') : e }
        // Doğrulanmamış adres yanlış yazılmış olabilir: kod beklemeden, şifreyle düzelir
        if (!p.eposta_dogrulandi) {
          await api('PUT', `/admin/users/${p.id}`, { email: to, email_confirm: true }); c.p = await byId(p.id)
          try { await send(p, to, 'POST', '/otp', { email: to, create_user: false }) } catch (e) { throw e instanceof AuthError ? new Error(`Yeni adresiniz kaydedildi, ama doğrulama kodu gönderilemedi. ${e.message}`) : e }
          return mask(to)
        }
      }
      await (to === old ? send(p, to, 'POST', '/otp', { email: to, create_user: false }) : send(p, to, 'PUT', '/user', { email: to }, c.t.a))
      return mask(to)
    },
    async emailDone(c, code) {
      const p = me(c), to = p.kod_adres
      if (!to) throw new Error(BAD_CODE)
      if (to === p.adres) { const s = await redeem(p, to, 'email', code); c.t = { a: s.access_token, r: s.refresh_token }; c.next = pack(c.t) }
      // Auth ayarına göre eski adrese de kod gider. Şifre sorulduğu için yeni adresin kodu yeterlidir, değişikliği yönetici anahtarı tamamlar
      else { const s = await redeem(p, to, 'email_change', code); if (s.access_token) await signOut(s.access_token); await api('PUT', `/admin/users/${p.id}`, { email: to, email_confirm: true }) }
      await q('update yaprak.profiller set eposta_dogrulandi = true, kod_adres = null where id = $1::text::uuid', [p.id])
      c.p = await byId(p.id); return pub(c.p, c)
    },
    async twoStep(c, on) {
      if (on && !admin(c).eposta_dogrulandi) throw new Error('Önce kendi e-posta adresinizi doğrulayın.')
      admin(c); await q('update yaprak.ayar set iki_adim = $1, iki_adim_zaman = $2::text::timestamptz where id = 1', [!!on, iso(now())]); c.ayar.iki_adim = !!on
    },
    async password(c, old, next) {
      const p = me(c); cap(next, p.kullanici_adi)
      try { await signOut((await check(p, old)).access_token) } catch (e) { throw e.message === WRONG ? new Error('Şu anki şifre yanlış.') : e }
      await api('PUT', '/user', { password: next, current_password: old }, c.t.a); await q('update yaprak.profiller set gecici_sifre = false where id = $1::text::uuid', [p.id])
      c.p = await byId(p.id); return pub(c.p, c)
    },
    /** Şifresini unutan ve postasına ulaşamayan yönetici için. Kod bir kez geçer, yenisi verilir. */
    async recover(c, code, username, next) {
      const p = (await q(`${PROFILE} where p.kullanici_adi = $1`, [norm(username)]))[0]
      await attempt('ayar', 1)
      if (!await verify(plainCode(code), c.ayar.kurtarma_ozet) || p?.yetki !== 'yonetici') throw new Error('Kurtarma kodu ya da yönetici kullanıcı adı yanlış.')
      await q('update yaprak.ayar set kurtarma_yanlis = 0, kurtarma_kilit = null where id = 1')
      cap(next, p.kullanici_adi); await api('PUT', `/admin/users/${p.id}`, { password: next, ban_duration: 'none' })
      const fresh = newCode(); await q('update yaprak.ayar set kurtarma_ozet = $1 where id = 1', [await hash(plainCode(fresh))])
      await q('update yaprak.profiller set eski_ozet = null, gecici_sifre = false, yanlis = 0, kilit = null where id = $1::text::uuid', [p.id])
      return { ...await enter(c, p.id, await grant(p.adres, next), true), code: fresh }
    },
    async list(c) { admin(c); return list(await everyone(q), c) },
    /** password doluysa şifre sıfırlanır; kullanıcı ilk girişte kendi şifresini belirler. */
    save: (c, { username, name, role, active, password, isNew, email }) => locked(async t => {
      const self = admin(c), key = norm(username), all = await everyone(t), old = all.find(p => p.kullanici_adi === key), mine = key === self.kullanici_adi
      if (!ROLES.includes(role)) throw new Error('Yetki geçersiz.')
      if (isNew) { checkUser(key); if (old) throw new Error('Bu kullanıcı adı zaten var.') } else if (!old) throw new Error('Kullanıcı bulunamadı.')
      if (isNew || password) cap(password, key)
      if (!isNew && mine && password) throw new Error('Kendi şifrenizi sağ üstteki adınıza tıklayarak değiştirin.')
      const was = old ? real(old) : '', to = email === undefined ? was : cleanEmail(email), ad = String(name ?? '').trim().slice(0, 120) || key
      if (mine && to !== was) throw new Error('Kendi adresinizi sağ üstteki adınıza tıklayıp E-posta bölümünden değiştirin, yeni adres kodla doğrulanır.')
      if (to && all.some(p => p !== old && p.adres === to)) throw new Error('Bu e-posta adresi başka bir hesapta kayıtlı.')
      if (old?.yetki === 'yonetici' && !old.kapali && (role !== 'yonetici' || !active) && all.filter(p => p.yetki === 'yonetici' && !p.kapali).length === 1) throw new Error('Son yöneticinin yetkisi alınamaz ve hesabı kapatılamaz.')
      if (mine && !active) throw new Error('Kendi hesabınızı kapatamazsınız.')
      const body = { ...((isNew || to !== was) && { email: to || key + NONE, email_confirm: true }), ...(password && { password }), ...((isNew || !active !== !!old.kapali) && { ban_duration: active ? 'none' : FOREVER }), user_metadata: { ad } }
      if (isNew) {
        const { id } = await api('POST', '/admin/users', body)
        try { await t('insert into yaprak.profiller (id, kullanici_adi, ad, yetki, gecici_sifre) values ($1::text::uuid, $2, $3, $4, true)', [id, key, ad, role]) } catch (e) { await api('DELETE', `/admin/users/${id}`).catch(() => {}); throw e }
      } else {
        await api('PUT', `/admin/users/${old.id}`, body)
        await t(`update yaprak.profiller set ad = $2, yetki = $3${to !== was ? ', eposta_dogrulandi = false, kod_adres = null' : ''}${password ? ', gecici_sifre = true, eski_ozet = null, yanlis = 0, kilit = null' : ''} where id = $1::text::uuid`, [old.id, ad, role])
      }
      if (mine) c.p = await byId(self.id, t)
      return list(await everyone(t), c)
    }),
    remove: (c, username) => locked(async t => {
      const self = admin(c), key = norm(username), [p] = await t(`${PROFILE} where p.kullanici_adi = $1`, [key])
      if (key === self.kullanici_adi) throw new Error('Kendi hesabınızı silemezsiniz.')
      if (!p) throw new Error('Kullanıcı bulunamadı.')
      await api('DELETE', `/admin/users/${p.id}`)
      return list(await everyone(t), c)
    }),
    async newRecovery(c) { admin(c); const code = newCode(); await q('update yaprak.ayar set kurtarma_ozet = $1 where id = 1', [await hash(plainCode(code))]); return code },
    /** Hesapların bilgisayardan ilk taşınması; veritabanı sahibinin ürettiği tek kullanımlık kodu ister. */
    async kur(c, code, doc) {
      if (c.any) throw new Error('Bu Supabase projesinde Yaprak hesapları zaten var. Taşımak yerine bu projeye bağlanın.')
      const given = Buffer.from(sha(plainCode(code))), want = Buffer.from(c.ayar.kurulum_ozet ?? '')
      if (given.length !== want.length || !crypto.timingSafeEqual(given, want) || ms(c.ayar.kurulum_bitis) < now()) throw new Error('Kurulum kodu yanlış ya da süresi dolmuş. Yeni kod oluşturun.')
      const d = checkImport(doc)
      await tx(async t => {
        const [ok] = await t('update yaprak.ayar set kurulum_ozet = null, kurulum_bitis = null, kurtarma_ozet = $1, iki_adim = false where id = 1 and kurulum_ozet = $2 returning id', [d.recovery.hash, c.ayar.kurulum_ozet])
        if (!ok) throw new Error('Kurulum kodu kullanılmış. Yeni kod oluşturun.')
        for (const u of d.users) await t('insert into yaprak.hesaplar (kullanici_adi, ad, yetki, etkin, eposta, eposta_dogrulandi, sifre_ozet, gecici_sifre, olusturma, son_giris) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::timestamptz, $10::text::timestamptz)', [u.username, u.name, u.role, u.active, u.email || null, u.emailOk, u.hash, u.mustChange, u.createdAt, u.lastLogin])
      })
      await migrate(); c.any = true; return d.users.length
    },
    // 0.37 ve öncesi: posta hesabı programdan değil Supabase panelinden tanımlanır
    mailGet(c) { admin(c); return null },
    mailSave(c) { admin(c); throw new Error('Posta hesabı artık Supabase panelinde tanımlanır: Authentication, Emails, SMTP Settings.') },
    mailClear: c => ops.twoStep(c, false),
  }
  async function run(op, args, token) {
    const ready = () => q('select a.*, exists (select 1 from yaprak.hesaplar) as eski, exists (select 1 from yaprak.profiller) as var from yaprak.ayar a where id = 1')
    let [a] = await ready()
    if (a.eski) { await migrate(); [a] = await ready() }
    const c = await open(token, a), r = {}; c.any = a.var
    // Kurala takılan işlem hata verir; yenilenen ya da biten oturum yine bildirilir
    try { r.value = await ops[op](c, ...args) } catch (e) { if (!(e instanceof AuthError) && (e?.constructor !== Error || e.code)) throw e; r.error = e.message }
    if (c.next !== undefined) r.token = c.next
    return { ...r, state: { setup: !c.any, user: c.p && !c.t.k ? pub(c.p, c) : null, mail: true, twoStep: a.iki_adim } }
  }
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  return async req => {
    if (req.method !== 'POST') return json({ error: 'Yaprak hesap servisi çalışıyor.' }, 405)
    try {
      const text = await req.text()
      if (text.length > MAX) return json({ error: 'İstek çok büyük.' }, 413)
      let b; try { b = JSON.parse(text) } catch { return json({ error: 'İstek anlaşılamadı.' }, 400) }
      const { op, args, token } = b ?? {}, list = Array.isArray(args) ? args.slice(0, 4) : []
      if (!Object.hasOwn(ops, op)) return json({ error: 'Bilinmeyen işlem.' }, 400)
      return json(await run(op, list, typeof token === 'string' && token.length < 16000 ? token : null))
    } catch (e) { log('yaprak-hesap:', e?.message ?? e); return json({ error: 'Hesap servisinde beklenmeyen bir hata oluştu. Biraz sonra yeniden deneyin.' }, 500) }
  }
}
