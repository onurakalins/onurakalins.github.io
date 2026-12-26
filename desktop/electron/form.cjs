// Tedarikçiye giden internet formları. Form ve cevap burada ve tedarikçinin tarayıcısında şifrelenir;
// anahtar yalnızca bağlantının # işaretinden sonraki bölümündedir, tarayıcı o bölümü hiçbir sunucuya göndermez.
const crypto = require('node:crypto')
const { cleanUrl } = require('./bulut.cjs')

const DAY = 86400000, KEY = 'form-kutu', slot = id => `form:${id}`, apiSlot = id => `form-api:${id}`, API = 'yaprak_'
const sha = t => crypto.createHash('sha256').update(t).digest()
const token = () => crypto.randomBytes(32).toString('base64url')
/** Bağlantıdaki tek gizli değerden sunucunun gördüğü kimlik ve hiç görmediği anahtar çıkar. */
const parts = secret => ({ id: sha(`yaprak-form-kimlik:${secret}`).toString('base64url'), key: sha(`yaprak-form-anahtar:${secret}`) })
/** Tedarikçi API'sinin anahtarı da aynı yolla ikiye ayrılır; sunucu anahtarı yalnızca istek sürerken görür. */
const apiParts = secret => ({ id: sha(`yaprak-api-kimlik:${secret}`).toString('base64url'), key: sha(`yaprak-api-anahtar:${secret}`) })
function seal(key, kind, value) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(kind))
  return Buffer.concat([iv, c.update(JSON.stringify(value), 'utf8'), c.final(), c.getAuthTag()]).toString('base64url')
}
function unseal(key, kind, text) {
  const b = Buffer.from(text, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(Buffer.from(kind)); d.setAuthTag(b.subarray(-16))
  return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8'))
}
/** https://abc.supabase.co -> abc; yerel denemede http://127.0.0.1:8000 -> yerel-8000 */
const place = url => { const u = new URL(url); return u.hostname === '127.0.0.1' ? `yerel-${u.port}` : u.hostname.split('.')[0] }

/**
 * @param read/write formların durduğu dosya  @param getSecret/setSecret işletim sisteminin anahtarlığı
 * @param page tedarikçinin açacağı sayfa  @param onNews yeni cevaplar geldiğinde
 */
function createForms({ read, write, getSecret, setSecret, fetch, page, now = Date.now, onNews = () => {} }) {
  const doc = () => ({ url: null, items: [], keys: [], ...read() })
  const edit = fn => { const d = doc(); fn(d); write(d) }
  async function post(url, op, args, fn = 'yaprak-form') {
    let r, body
    try {
      r = await fetch(`${url}/functions/v1/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, ...args }), signal: AbortSignal.timeout(45000), credentials: 'omit', redirect: 'error' })
      body = await r.json().catch(() => null)
    } catch { throw new Error("Supabase'e ulaşılamadı. İnternet bağlantınızı kontrol edin.") }
    if (r.ok && body && 'deger' in body) return body.deger
    if (typeof body?.hata === 'string') throw new Error(body.hata)
    if (r.status === 404) throw new Error(fn === 'yaprak-form' ? 'Bu adreste Yaprak form servisi bulunamadı. Proje adresini kontrol edin.' : `Supabase projenizde ${fn} işlevi kurulu değil.`)
    throw new Error('Supabase projesi yanıt vermiyor. Uzun süre kullanılmayan ücretsiz projeler duraklatılır; Supabase panelinden yeniden başlatın.')
  }
  const call = (op, args = {}, fn) => {
    const { url } = doc(), kutu = getSecret(KEY)
    if (!url || !kutu) throw new Error('Supabase bağlı değil. Önce projenizi bağlayın.')
    return post(url, op, { kutu, ...args }, fn)
  }
  const ready = () => !!doc().url && !!getSecret(KEY)
  const find = id => { const x = doc().items.find(i => i.id === id); if (!x) throw new Error('Form bulunamadı.'); return x }
  const findKey = id => { const x = doc().keys.find(i => i.id === id); if (!x) throw new Error('API anahtarı bulunamadı.'); return x }
  const until = (days, most) => new Date(now() + Math.min(365, Math.max(1, Math.round(Number(days)) || most)) * DAY).toISOString()
  const checkForm = form => { if (!form || typeof form !== 'object' || !Array.isArray(form.mats) || !form.mats.length) throw new Error('Formda malzeme yok.') }
  const waiting = d => d.items.filter(i => !i.answered && Date.parse(i.expires) > now())
  let running = null
  /** Tedarikçi sistemlerinin gönderdikleri, doldurulmuş form gibi listeye girer */
  async function checkApi() {
    const keys = new Map(), fresh = []
    for (const k of doc().keys) { const s = getSecret(apiSlot(k.id)); if (s) { const p = apiParts(s); keys.set(p.id, { id: k.id, key: p.key }) } }
    for (let round = 0; keys.size && round < 20; round++) {
      const { anahtarlar, gonderimler } = await call('apiAl')
      edit(d => { for (const a of anahtarlar) { const k = d.keys.find(x => x.id === keys.get(a.kimlik)?.id); if (k && a.sonKullanim) k.used = a.sonKullanim } })
      const mine = gonderimler.filter(g => keys.has(g.kimlik))
      if (!mine.length) break
      for (const g of mine) {
        if (doc().items.some(i => i.ref === g.id)) continue
        const { id, key } = keys.get(g.kimlik), k = findKey(id), item = { id: crypto.randomUUID(), api: true, ref: g.id, created: g.geldi, expires: g.geldi, answered: g.geldi }
        try {
          const x = unseal(key, 'api-veri', g.icerik), mats = x.items.map(i => ({ ...i.mat, year: i.year }))
          Object.assign(item, { form: { ...k.form, year: Math.max(...mats.map(m => m.year)), mats }, answer: { v: 1, by: x.by, items: x.items.map(({ mode, f }) => ({ mode, f })) } })
        } catch { Object.assign(item, { form: { ...k.form, mats: [] }, broken: true }) }
        edit(d => { d.items.push(item); const y = d.keys.find(o => o.id === id); y.count = (y.count ?? 0) + 1; y.last = g.geldi })
        fresh.push(item)
      }
      await call('apiAlindi', { idler: mine.map(g => g.id) })
      if (gonderimler.length < 20) break
    }
    return fresh
  }
  async function check() {
    if (!ready()) return 0
    const fresh = [...await checkForms(), ...await checkApi()]
    if (fresh.length) onNews(fresh)
    return fresh.length
  }
  async function checkForms() {
    if (doc().items.every(i => i.api)) return []
    const byId = new Map(), fresh = [], done = []
    for (const i of doc().items) { const s = getSecret(slot(i.id)); if (s) byId.set(parts(s).id, { i, key: parts(s).key }) }
    const rows = await call('al')
    for (const r of rows) {
      const x = byId.get(r.kimlik); if (!x) continue
      const patch = {}
      if (r.acildi && !x.i.opened) patch.opened = r.acildi
      if (r.yanit) {
        done.push(r.kimlik)
        if (!x.i.answered) {
          patch.answered = r.yanitlandi
          try { patch.answer = unseal(x.key, 'yanit', r.yanit) } catch { patch.broken = true }
          fresh.push(x.i)
        }
      }
      if (Object.keys(patch).length) edit(d => { const i = d.items.find(y => y.id === x.i.id); if (i) Object.assign(i, patch) })
    }
    // Sunucudaki kopya ancak cevap diske yazıldıktan sonra silinir
    if (done.length) await call('alindi', { kimlikler: done })
    return fresh
  }
  return {
    ready,
    /** Aynı bağlantıyı kullanan başka bir Yaprak işlevine istek */
    remote: (fn, op, args) => call(op, args, fn),
    info: () => { const d = doc(); return { url: ready() ? d.url : null, items: [...d.items].sort((a, b) => b.created.localeCompare(a.created)), keys: d.keys } },
    async connect(text, code) {
      if (ready()) throw new Error('İnternet formu zaten bağlı.')
      const url = cleanUrl(text), key = token()
      await post(url, 'bagla', { kod: code, kutu: key })
      setSecret(KEY, key); edit(d => { d.url = url })
      return url
    },
    /** Açık bağlantılar da kapanır. Projeye ulaşılamıyorsa yalnızca bu bilgisayardaki bağlantı kalkar. */
    async disconnect() {
      let clean = true; try { await call('ayir') } catch { clean = false }
      for (const i of waiting(doc())) setSecret(slot(i.id), null)
      for (const k of doc().keys) setSecret(apiSlot(k.id), null)
      setSecret(KEY, null); edit(d => { d.items = d.items.filter(i => i.answered); d.keys = []; d.url = null })
      return clean
    },
    async send(form, days) {
      checkForm(form)
      const secret = token(), { id: kimlik, key } = parts(secret), at = now(), expires = until(days, 30)
      await call('ekle', { kimlik, icerik: seal(key, 'form', form), bitis: expires })
      const id = crypto.randomUUID(); setSecret(slot(id), secret)
      edit(d => { d.items.push({ id, form, created: new Date(at).toISOString(), expires }) })
      return id
    },
    link(id) {
      const x = find(id), s = getSecret(slot(id)), { url } = doc()
      if (x.answered || Date.parse(x.expires) <= now()) throw new Error('Bu bağlantı artık açılmıyor.')
      if (!s || !url) throw new Error('Bağlantı bu bilgisayarda okunamıyor. Yeni form gönderin.')
      return `${page}#${place(url)}.${s}`
    },
    /** Tedarikçinin tek anahtarı olur. Anahtarı varsa aynı anahtarın listesi ve süresi yenilenir. */
    async apiSave(form, days) {
      checkForm(form)
      const old = doc().keys.find(k => k.form.partner.code === form.partner.code), kept = old && getSecret(apiSlot(old.id)), secret = kept || token(), { id: kimlik, key } = apiParts(secret), expires = until(days, 365)
      await call('apiYaz', { kimlik, icerik: seal(key, 'api-bilgi', form), bitis: expires })
      const id = old?.id ?? crypto.randomUUID(); if (!kept) setSecret(apiSlot(id), secret)
      edit(d => { const k = d.keys.find(x => x.id === id); if (k) Object.assign(k, { form, expires }); else d.keys.push({ id, form, created: new Date(now()).toISOString(), expires }) })
      return { id, fresh: !old }
    },
    apiShow(id) {
      const k = findKey(id), s = getSecret(apiSlot(id)), { url } = doc()
      if (!s || !url) throw new Error('Anahtar bu bilgisayarda okunamıyor. Anahtarı silip yenisini oluşturun.')
      return { id, form: k.form, expires: k.expires, key: API + s, address: `${url}/functions/v1/yaprak-tedarikci`, guide: new URL(k.form.lang === 'en' ? 'api/en.html' : 'api/', page).href }
    },
    /** Tedarikçinin sistemi gibi davranır: gövdeyi anahtarla API'ye gönderir. Yalnızca örnek şirketin denemesinde kullanılır. */
    async apiTry(id, body) {
      const { key, address } = this.apiShow(id); let r, answer
      try { r = await fetch(address, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000), credentials: 'omit', redirect: 'error' }); answer = await r.json().catch(() => null) } catch { throw new Error("Supabase'e ulaşılamadı. İnternet bağlantınızı kontrol edin.") }
      if (!r.ok) throw new Error(answer?.error ? `API veriyi almadı: ${[answer.error, ...(answer.problems ?? []).slice(0, 3).map(p => `${p.path}: ${p.message}`)].join(' ')}` : `API ${r.status} hatası döndürdü.`)
      return { status: r.status, ...answer }
    },
    /** İnternetsiz deneme: cevap gelmiş gibi listeye girer, onaydan sonrası gerçeğiyle aynıdır */
    sample(form, answer, api) {
      checkForm(form); const at = new Date(now()).toISOString()
      const item = { id: crypto.randomUUID(), form, created: at, expires: at, answered: at, answer, ...(api && { api: true }) }
      edit(d => { d.items.push(item) }); return item.id
    },
    async apiRemove(id) {
      const s = (findKey(id), getSecret(apiSlot(id)))
      if (s && ready()) await call('apiSil', { kimlik: apiParts(s).id })
      setSecret(apiSlot(id), null); edit(d => { d.keys = d.keys.filter(k => k.id !== id) })
    },
    check: () => running ??= check().finally(() => { running = null }),
    /** Beklenen cevap ve API anahtarı yokken hiç bağlanmaz. */
    poll() { const d = doc(); return ready() && (waiting(d).length || d.keys.length) ? this.check() : Promise.resolve(0) },
    seen(id) { find(id); edit(d => { const x = d.items.find(i => i.id === id); x.seen = new Date(now()).toISOString() }) },
    async remove(id) {
      const x = find(id), s = getSecret(slot(id))
      if (!x.answered && s && ready()) await call('iptal', { kimlikler: [parts(s).id] })
      setSecret(slot(id), null); edit(d => { d.items = d.items.filter(i => i.id !== id) })
    },
  }
}
module.exports = { createForms, parts, apiParts, seal, unseal }
