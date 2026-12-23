// Tabloları hesap kurallarının beklediği belgeye çevirir, işlemi çalıştırır, değişeni geri yazar.
import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'
import { checkImport, createCore } from './hesap.js'
import { checkConfig, isEmail, sendMail as smtp } from './posta.js'

const HOUR = 3600000, SESSION = 12 * HOUR, WAITING = HOUR / 4, MAX = 512 * 1024
const OPS = new Set(['login', 'loginCode', 'logout', 'password', 'recover', 'forgot', 'forgotCheck', 'forgotDone', 'emailStart', 'emailDone', 'twoStep', 'list', 'save', 'remove', 'newRecovery'])
const sha = t => crypto.createHash('sha256').update(t).digest('hex')
const ms = t => t ? new Date(t).getTime() : undefined, iso = t => t ? new Date(t).toISOString() : null
const TS = n => `$${n}::text::timestamptz`

/** @param tx(fn) fn'e (metin, değerler) => satırlar işlevi veren veritabanı işlemi */
export function createServer({ tx, sendMail = smtp, now = Date.now, log = console.error }) {
  async function load(q, token, at) {
    // Tek satırlık ayar kaydı kilit görevi görür: eşzamanlı istekler deneme sayaçlarını atlatamaz
    const [a] = await q('select * from yaprak.ayar where id = 1 for update')
    await q(`delete from yaprak.oturumlar where bitis < ${TS(1)}`, [iso(at)])
    await q(`delete from yaprak.gonderimler where zaman < ${TS(1)}`, [iso(at - HOUR)])
    const rows = await q('select * from yaprak.hesaplar order by olusturma, kullanici_adi')
    const users = rows.map(r => ({ username: r.kullanici_adi, name: r.ad, role: r.yetki, active: r.etkin, email: r.eposta ?? '', emailOk: r.eposta_dogrulandi, hash: r.sifre_ozet, mustChange: r.gecici_sifre, fails: r.yanlis || undefined, until: ms(r.kilit), createdAt: iso(r.olusturma), lastLogin: iso(r.son_giris) }))
    const doc = users.length ? { users, recovery: { hash: a.kurtarma_ozet, fails: a.kurtarma_yanlis || undefined, until: ms(a.kurtarma_kilit) }, twoStep: a.iki_adim } : null
    const codes = new Map((await q('select * from yaprak.kodlar')).map(r => [r.anahtar, { code: r.kod, to: r.adres, at: ms(r.zaman), tries: r.yanlis }])), sends = new Map()
    for (const r of await q('select * from yaprak.gonderimler order by zaman')) sends.set(r.kullanici, [...(sends.get(r.kullanici) ?? []), ms(r.zaman)])
    const [s] = token ? await q('select * from yaprak.oturumlar where ozet = $1', [sha(token)]) : []
    return { a, doc, mem: { codes, sends }, session: { current: s?.kullanici ?? null, pending: s?.bekleyen ?? null, recovered: !!s?.kurtarma } }
  }
  const flat = c => new Map((c.doc?.users ?? []).map(u => [u.username, JSON.stringify(u)]))
  const snapshot = c => ({ users: flat(c), hashes: new Map((c.doc?.users ?? []).map(u => [u.username, u.hash])), top: JSON.stringify([c.doc?.recovery, c.doc?.twoStep]), codes: new Map([...c.mem.codes].map(([k, v]) => [k, JSON.stringify(v)])), sends: new Map([...c.mem.sends].map(([k, v]) => [k, v.length])), session: { ...c.session } })
  async function persist(q, c, old, token, at) {
    const users = flat(c)
    for (const name of old.users.keys()) if (!users.has(name)) { await q('delete from yaprak.hesaplar where kullanici_adi = $1', [name]); await q("delete from yaprak.kodlar where split_part(anahtar, ':', 2) = $1", [name]); c.mem.codes.forEach((_, k) => { if (k.endsWith(`:${name}`)) c.mem.codes.delete(k) }) }
    // Adresler yer değiştirebilir; önce boşaltmak benzersizlik kuralına takılmayı önler
    const changed = (c.doc?.users ?? []).filter(u => old.users.get(u.username) !== users.get(u.username))
    for (const u of changed) if (old.users.has(u.username)) await q('update yaprak.hesaplar set eposta = null where kullanici_adi = $1', [u.username])
    for (const u of changed) {
      await q(`insert into yaprak.hesaplar (kullanici_adi, ad, yetki, etkin, eposta, eposta_dogrulandi, sifre_ozet, gecici_sifre, yanlis, kilit, olusturma, son_giris) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, ${TS(10)}, ${TS(11)}, ${TS(12)})
        on conflict (kullanici_adi) do update set ad = excluded.ad, yetki = excluded.yetki, etkin = excluded.etkin, eposta = excluded.eposta, eposta_dogrulandi = excluded.eposta_dogrulandi, sifre_ozet = excluded.sifre_ozet, gecici_sifre = excluded.gecici_sifre, yanlis = excluded.yanlis, kilit = excluded.kilit, son_giris = excluded.son_giris`,
        [u.username, u.name, u.role, !!u.active, u.email || null, !!u.emailOk, u.hash, !!u.mustChange, u.fails ?? 0, iso(u.until), iso(u.createdAt), iso(u.lastLogin)])
      // Şifresi değişen ya da kapatılan hesap başka bilgisayarlarda açık kalmasın
      if (old.hashes.has(u.username) && (old.hashes.get(u.username) !== u.hash || !u.active)) await q('delete from yaprak.oturumlar where (kullanici = $1 or bekleyen = $1) and ozet <> $2', [u.username, token ? sha(token) : ''])
    }
    if (c.doc && JSON.stringify([c.doc.recovery, c.doc.twoStep]) !== old.top) await q(`update yaprak.ayar set kurtarma_ozet = $1, kurtarma_yanlis = $2, kurtarma_kilit = ${TS(3)}, iki_adim = $4 where id = 1`, [c.doc.recovery.hash, c.doc.recovery.fails ?? 0, iso(c.doc.recovery.until), !!c.doc.twoStep])
    for (const k of old.codes.keys()) if (!c.mem.codes.has(k)) await q('delete from yaprak.kodlar where anahtar = $1', [k])
    for (const [k, v] of c.mem.codes) if (old.codes.get(k) !== JSON.stringify(v)) await q(`insert into yaprak.kodlar values ($1, $2, $3, ${TS(4)}, $5) on conflict (anahtar) do update set kod = excluded.kod, adres = excluded.adres, zaman = excluded.zaman, yanlis = excluded.yanlis`, [k, v.code, v.to, iso(v.at), v.tries])
    for (const [k, v] of c.mem.sends) if ((old.sends.get(k) ?? 0) < v.length) await q(`insert into yaprak.gonderimler values ($1, ${TS(2)})`, [k, iso(v.at(-1))])
    const s = c.session
    if (s.current === old.session.current && s.pending === old.session.pending && !!s.recovered === old.session.recovered) return undefined
    // Yetki değişince anahtar da değişir; eskisi geçersiz olur
    if (token) await q('delete from yaprak.oturumlar where ozet = $1', [sha(token)])
    if (!s.current && !s.pending) return null
    const next = crypto.randomBytes(32).toString('base64url')
    await q(`insert into yaprak.oturumlar (ozet, kullanici, bekleyen, bitis, kurtarma) values ($1, $2, $3, ${TS(4)}, $5)`, [sha(next), s.current, s.current ? null : s.pending, iso(at + (s.current ? SESSION : WAITING)), !!s.recovered])
    return next
  }
  /** Kurala takılan işlem hata verir ama yanlış deneme sayacı yine kaydedilir. */
  async function run(token, fn) {
    const at = now(), outbox = []
    const r = await tx(async q => {
      const c = await load(q, token, at), old = snapshot(c), r = {}
      const core = createCore({ read: () => c.doc, store: d => { c.doc = d }, now: () => at, mem: c.mem, session: c.session, mail: { ready: () => !!c.a.posta, send: async m => { outbox.push(m) } } })
      try { r.value = await fn(core, c, q, at) } catch (e) { if (e?.constructor !== Error) throw e; r.error = e.message; outbox.length = 0 }
      const next = await persist(q, c, old, token, at)
      if (next !== undefined) r.token = next
      r.state = core.state(); delete r.state.last
      if (outbox.length) r.posta = { conf: c.a.posta, pass: await secret(q, c.a) }
      return r
    })
    const { posta, ...out } = r
    // Posta, kilit bırakıldıktan sonra gider: yavaş posta sunucusu diğer girişleri bekletmez
    for (const m of outbox) try { await sendMail(posta.conf, posta.pass, m) } catch (e) { await tx(q => q(`delete from yaprak.kodlar where adres = $1 and zaman = ${TS(2)}`, [m.to, iso(at)])); delete out.value; out.error = e.message }
    return out
  }
  const secret = async (q, a) => a.posta_sifre_id ? (await q('select decrypted_secret from vault.decrypted_secrets where id = $1::text::uuid', [a.posta_sifre_id]))[0]?.decrypted_secret ?? '' : ''

  const special = {
    state: token => run(token, () => undefined),
    /** Hesapların bilgisayardan ilk taşınması; veritabanı sahibinin ürettiği tek kullanımlık kodu ister. */
    kur: (token, code, doc) => run(null, async (core, c, q, at) => {
      if (c.doc) throw new Error('Bu Supabase projesinde Yaprak hesapları zaten var. Taşımak yerine bu projeye bağlanın.')
      const given = Buffer.from(sha(String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''))), want = Buffer.from(c.a.kurulum_ozet ?? '')
      if (given.length !== want.length || !crypto.timingSafeEqual(given, want) || ms(c.a.kurulum_bitis) < at) throw new Error('Kurulum kodu yanlış ya da süresi dolmuş. Yeni kod oluşturun.')
      c.doc = checkImport(doc)
      await q('update yaprak.ayar set kurulum_ozet = null, kurulum_bitis = null where id = 1')
      return c.doc.users.length
    }),
    mailGet: token => run(token, (core, c) => { core.assertAdmin(); return c.a.posta && { ...c.a.posta, hasPassword: !!c.a.posta_sifre_id } }),
    async mailSave(token, { password, testTo, ...p } = {}) {
      const first = await run(token, async (core, c, q) => {
        core.assertAdmin()
        const conf = checkConfig(p), old = c.a.posta
        if (conf.security === 'yok') throw new Error('Supabase üzerinden şifresiz bağlantıyla posta gönderilmez. TLS kullanın.')
        if ([25, 587].includes(conf.port)) throw new Error('Supabase 25 ve 587 numaralı bağlantı noktalarından posta göndermez. 465 (TLS) destekleyen bir hesap kullanın.')
        if (!isEmail(testTo)) throw new Error('Deneme postası için geçerli bir adres yazın.')
        let pass = /(^|\.)gmail\.com$/.test(conf.host) ? String(password ?? '').replace(/\s/g, '') : String(password ?? '')
        if (!pass && conf.user && old && old.host === conf.host && old.user === conf.user && old.security === conf.security) pass = await secret(q, c.a)
        if (conf.user && !pass) throw new Error('Posta hesabının şifresini yazın.')
        return { conf, pass }
      })
      if (first.error) return first
      const { conf, pass } = first.value
      try { await sendMail(conf, pass, { to: testTo, subject: 'Yaprak deneme postası', text: 'Bu posta geldiyse Yaprak doğrulama kodlarını bu hesaptan gönderebilir.\n\nYaprak' }) } catch (e) { return { ...first, value: undefined, error: e.message } }
      return run(token, async (core, c, q) => {
        core.assertAdmin()
        if (c.a.posta_sifre_id) await q('delete from vault.secrets where id = $1::text::uuid', [c.a.posta_sifre_id])
        const id = conf.user ? (await q("select vault.create_secret($1::text, null, 'Yaprak posta hesabı şifresi') as id", [pass]))[0].id : null
        await q('update yaprak.ayar set posta = $1::text::jsonb, posta_sifre_id = $2::text::uuid where id = 1', [JSON.stringify(conf), id]); c.a.posta = conf
        return { persisted: true }
      })
    },
    mailClear: token => run(token, async (core, c, q) => {
      await core.twoStep(false)
      if (c.a.posta_sifre_id) await q('delete from vault.secrets where id = $1::text::uuid', [c.a.posta_sifre_id])
      await q('update yaprak.ayar set posta = null, posta_sifre_id = null where id = 1'); c.a.posta = null
    }),
  }
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  return async req => {
    if (req.method !== 'POST') return json({ error: 'Yaprak hesap servisi çalışıyor.' }, 405)
    try {
      const text = await req.text()
      if (text.length > MAX) return json({ error: 'İstek çok büyük.' }, 413)
      let b; try { b = JSON.parse(text) } catch { return json({ error: 'İstek anlaşılamadı.' }, 400) }
      const { op, args, token } = b ?? {}, t = typeof token === 'string' && token.length < 100 ? token : null, list = Array.isArray(args) ? args.slice(0, 4) : []
      if (Object.hasOwn(special, op)) return json(await special[op](t, ...list))
      if (!OPS.has(op)) return json({ error: 'Bilinmeyen işlem.' }, 400)
      return json(await run(t, core => core[op](...list)))
    } catch (e) { log('yaprak-hesap:', e?.message ?? e); return json({ error: 'Hesap servisinde beklenmeyen bir hata oluştu. Biraz sonra yeniden deneyin.' }, 500) }
  }
}
