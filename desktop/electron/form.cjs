// Tedarikçiye giden internet formları. Form ve cevap burada ve tedarikçinin tarayıcısında şifrelenir;
// anahtar yalnızca bağlantının # işaretinden sonraki bölümündedir, tarayıcı o bölümü hiçbir sunucuya göndermez.
const crypto = require('node:crypto')
const { cleanUrl } = require('./bulut.cjs')

const DAY = 86400000, KEY = 'form-kutu', slot = id => `form:${id}`
const sha = t => crypto.createHash('sha256').update(t).digest()
const token = () => crypto.randomBytes(32).toString('base64url')
/** Bağlantıdaki tek gizli değerden sunucunun gördüğü kimlik ve hiç görmediği anahtar çıkar. */
const parts = secret => ({ id: sha(`yaprak-form-kimlik:${secret}`).toString('base64url'), key: sha(`yaprak-form-anahtar:${secret}`) })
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
  const doc = () => ({ url: null, items: [], ...read() })
  const edit = fn => { const d = doc(); fn(d); write(d) }
  async function post(url, op, args) {
    let r, body
    try {
      r = await fetch(`${url}/functions/v1/yaprak-form`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, ...args }), signal: AbortSignal.timeout(45000), credentials: 'omit', redirect: 'error' })
      body = await r.json().catch(() => null)
    } catch { throw new Error("Supabase'e ulaşılamadı. İnternet bağlantınızı kontrol edin.") }
    if (r.ok && body && 'deger' in body) return body.deger
    if (typeof body?.hata === 'string') throw new Error(body.hata)
    if (r.status === 404) throw new Error('Bu adreste Yaprak form servisi bulunamadı. Proje adresini kontrol edin.')
    throw new Error('Supabase projesi yanıt vermiyor. Uzun süre kullanılmayan ücretsiz projeler duraklatılır; Supabase panelinden yeniden başlatın.')
  }
  const call = (op, args = {}) => {
    const { url } = doc(), kutu = getSecret(KEY)
    if (!url || !kutu) throw new Error('İnternet formu bağlı değil. Önce Supabase projenizi bağlayın.')
    return post(url, op, { kutu, ...args })
  }
  const ready = () => !!doc().url && !!getSecret(KEY)
  const find = id => { const x = doc().items.find(i => i.id === id); if (!x) throw new Error('Form bulunamadı.'); return x }
  const waiting = d => d.items.filter(i => !i.answered && Date.parse(i.expires) > now())
  let running = null
  async function check() {
    if (!ready()) return 0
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
    if (fresh.length) onNews(fresh)
    return fresh.length
  }
  return {
    ready,
    info: () => { const d = doc(); return { url: ready() ? d.url : null, items: [...d.items].sort((a, b) => b.created.localeCompare(a.created)) } },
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
      setSecret(KEY, null); edit(d => { d.items = d.items.filter(i => i.answered); d.url = null })
      return clean
    },
    async send(form, days) {
      if (!form || typeof form !== 'object' || !Array.isArray(form.mats) || !form.mats.length) throw new Error('Formda malzeme yok.')
      const secret = token(), { id: kimlik, key } = parts(secret), n = Math.min(365, Math.max(1, Math.round(Number(days)) || 30)), at = now(), expires = new Date(at + n * DAY).toISOString()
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
    check: () => running ??= check().finally(() => { running = null }),
    /** Beklenen cevap yokken hiç bağlanmaz. */
    poll() { return ready() && waiting(doc()).length ? this.check() : Promise.resolve(0) },
    seen(id) { find(id); edit(d => { const x = d.items.find(i => i.id === id); x.seen = new Date(now()).toISOString() }) },
    async remove(id) {
      const x = find(id), s = getSecret(slot(id))
      if (!x.answered && s && ready()) await call('iptal', { kimlikler: [parts(s).id] })
      setSecret(slot(id), null); edit(d => { d.items = d.items.filter(i => i.id !== id) })
    },
  }
}
module.exports = { createForms, parts, seal, unseal }
