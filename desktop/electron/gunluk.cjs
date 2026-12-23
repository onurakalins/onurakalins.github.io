// İşlem günlüğü: yalnızca eklenen satırlar. Her satır bir öncekinin özetini taşır; sonradan değiştirilen ya da silinen satır belli olur.
const crypto = require('node:crypto')
const fs = require('node:fs')

const cap = (v, max = 4000) => { const t = String(v ?? ''); return t.length > max ? `${t.slice(0, max)}…` : t }
const digest = (prev, r) => crypto.createHash('sha256').update(JSON.stringify([prev, r.n, r.t, r.u, r.a, r.op, r.kind, r.rec, r.ch, r.src ?? ''])).digest('hex')
const PROGRAM = { username: '', name: 'Program' }

/** @param path(ad) günlük klasöründeki dosya yolu  @param write(yol, metin) yarım kalmayan yazma */
function createLog({ path, write, now = Date.now }) {
  const LOG = () => path('gunluk.jsonl'), HEAD = () => path('gunluk-son.json'), DRAFT = () => path('gunluk-taslak.json')
  const json = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return null } }
  let head = null
  const lines = () => { let t; try { t = fs.readFileSync(LOG(), 'utf8') } catch { return [] } return t.split('\n').filter(Boolean).map(l => { try { const r = JSON.parse(l); return Number.isInteger(r?.n) && Array.isArray(r.ch) ? r : null } catch { return null } }) }
  function open() {
    if (head) return
    const saved = json(HEAD())
    // Yazma sırasında elektrik kesildiyse yarım satır hiç yazılmamış sayılır
    if (fs.existsSync(LOG())) {
      const raw = fs.readFileSync(LOG()), end = raw.lastIndexOf(10) + 1
      if (end < raw.length) { const whole = lines(), last = whole.at(-2)?.n ?? 0; if (!whole.at(-1) && (saved?.n ?? 0) <= last) fs.truncateSync(LOG(), end); else fs.appendFileSync(LOG(), '\n') }
    }
    const last = lines().filter(Boolean).at(-1)
    // Sondan satır silindiyse numara kaldığı yerden sürer ve boşluk görünür kalır
    head = last && last.n > (saved?.n ?? 0) ? { ...saved, n: last.n, h: last.h } : saved?.h !== undefined ? saved : { n: 0, h: '' }
  }
  function append(items, who) {
    open()
    if (!items.length) return
    let { n, h } = head, out = ''
    for (const i of items) {
      const at = Date.parse(i.t), who1 = i.auto ? PROGRAM : who
      const r = { n: ++n, t: new Date(at <= now() ? at : now()).toISOString(), u: who1.username, a: cap(who1.name, 200), op: cap(i.op, 60), kind: cap(i.kind, 60), rec: cap(i.rec, 300), ch: (i.ch ?? []).slice(0, 5000).map(c => [cap(c[0], 300), cap(c[1]), cap(c[2])]), ...(i.src && { src: cap(i.src, 300) }) }
      r.h = h = digest(h, r); out += `${JSON.stringify(r)}\n`
    }
    const f = fs.openSync(LOG(), 'a', 0o600)
    try { fs.writeSync(f, out); fs.fsyncSync(f) } finally { fs.closeSync(f) }
    head = { ...head, n, h }; write(HEAD(), JSON.stringify(head))
  }
  return {
    /** Açılışta: yarım kalan satırları ve sürüm değişikliğini yazar. */
    start(version) {
      open()
      const d = json(DRAFT())
      if (d) { append(d.items, d.who); fs.rmSync(DRAFT(), { force: true }) }
      if (head.v === version) return
      const { v, by } = head; delete head.by; head.v = version
      append([v ? { op: 'Güncelleme', kind: 'Program', rec: 'Yaprak', ch: [['Sürüm', v, version]] } : { op: 'Başlangıç', kind: 'İşlem günlüğü', rec: 'Günlük tutulmaya başlandı', ch: [['Sürüm', '', version]] }], by ?? PROGRAM)
    },
    /** done kesinleşen satırlar; draft kullanıcı yazmayı bitirince kesinleşecek, program kapanırsa da kaybolmayacak olanlar */
    put({ done, draft }, who) {
      append(done, who)
      if (draft.length) write(DRAFT(), JSON.stringify({ who, items: draft })); else fs.rmSync(DRAFT(), { force: true })
    },
    updating(who) { open(); head.by = who; write(HEAD(), JSON.stringify(head)) },
    /** Bütün satırlar ve zincirin denetimi. */
    list() {
      open()
      const all = lines(), rows = all.filter(Boolean), saved = json(HEAD()), problems = []
      const bad = all.length - rows.length
      if (bad) problems.push(`${bad} satır okunamıyor.`)
      let p = { n: 0, h: '' }
      for (const r of rows) {
        if (r.n !== p.n + 1) problems.push(r.n > p.n + 1 ? (r.n === p.n + 2 ? `${p.n + 1}. satır silinmiş.` : `${p.n + 1} ile ${r.n - 1} arasındaki satırlar silinmiş.`) : `${r.n}. satırın sırası bozulmuş.`)
        else if (digest(p.h, r) !== r.h) problems.push(`${r.n}. satır ya da hemen öncesi değiştirilmiş.`)
        p = r
      }
      if (!saved) problems.push('Günlüğün denetim dosyası silinmiş ya da bozulmuş.')
      else if (saved.n > p.n) problems.push(saved.n === p.n + 1 ? `Sondaki ${saved.n}. satır silinmiş.` : `Sondaki ${p.n + 1} ile ${saved.n} arasındaki satırlar silinmiş.`)
      else if (saved.n && rows.find(r => r.n === saved.n)?.h !== saved.h) problems.push(`${saved.n}. satır değiştirilmiş.`)
      return { rows, problems, seal: p.h }
    },
  }
}
module.exports = { createLog, PROGRAM }
