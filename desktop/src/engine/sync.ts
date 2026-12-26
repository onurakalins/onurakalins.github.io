import { applyParsed, detectDecimal, FIELDS, parseRows, type Parsed, type RawRow } from './importer'
import type { Activity, AppState, Connection, DataSource, Factor, ImportTarget, MeterReading, Schedule } from './types'

/* ---------- Takvim ---------- */
export const DEFAULT_SCHEDULE: Schedule = { every: 'gun', at: '06:30', day: 1, months: 3, current: false, approve: false, since: '' }

/** Takvime göre şu andan önceki son çalışma anı. */
export function lastSlot(s: Schedule, now: Date): Date {
  const [h, m] = s.at.split(':').map(Number), d = new Date(now)
  if (s.every === 'saat') { d.setMinutes(0, 0, 0); return d }
  d.setHours(h || 0, m || 0, 0, 0)
  if (s.every === 'gun') { if (d > now) d.setDate(d.getDate() - 1); return d }
  if (s.every === 'hafta') { d.setDate(d.getDate() - ((d.getDay() || 7) - s.day + 7) % 7); if (d > now) d.setDate(d.getDate() - 7); return d }
  d.setDate(Math.min(28, s.day)); if (d > now) d.setMonth(d.getMonth() - 1)
  return d
}
export function nextSlot(s: Schedule, now: Date): Date {
  const d = lastSlot(s, now)
  if (s.every === 'saat') d.setHours(d.getHours() + 1)
  else if (s.every === 'gun') d.setDate(d.getDate() + 1)
  else if (s.every === 'hafta') d.setDate(d.getDate() + 7)
  else d.setMonth(d.getMonth() + 1)
  return d
}
/** Program kapalıyken kaçırılan çalışma da burada yakalanır; birden çok kaçırılan tek çalışmaya iner. */
export function isDue(c: Connection, now: Date): boolean {
  if (!c.schedule || c.paused || c.type === 'webhook') return false
  const ref = Math.max(+new Date(c.schedule.since || 0), +new Date(c.lastAuto || 0))
  return +lastSlot(c.schedule, now) > ref
}

/* ---------- Tarih aralığı ---------- */
export function pullWindow(s: Pick<Schedule, 'months' | 'current'>, now: Date): { start: Date; end: Date } {
  const start = new Date(now.getFullYear(), now.getMonth() - Math.max(s.current ? 0 : 1, s.months), 1)
  const end = s.current ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59) : new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59)
  return { start, end }
}
const p2 = (n: number) => String(n).padStart(2, '0')
export const formatDate = (d: Date, f: string) => f.replace(/yyyy|MM|dd|HH|mm|ss/g, t =>
  ({ yyyy: String(d.getFullYear()), MM: p2(d.getMonth() + 1), dd: p2(d.getDate()), HH: p2(d.getHours()), mm: p2(d.getMinutes()), ss: p2(d.getSeconds()) })[t]!)
export const TOKEN = /\{(baslangic|bitis)(?::([^}]+))?\}/g
export const hasToken = (c: Connection) => [c.url, c.params, c.queryTemplate].some(x => x && new RegExp(TOKEN.source).test(x))

/** Bağlantının çağıracağı adres. SAP MII sorgu şablonu Illuminator adresine çevrilir, {baslangic} ve {bitis} doldurulur. */
export function buildUrl(c: Connection, now = new Date()): string {
  // Teslimat tek tek kesinleşir, ayın bitmesi beklenmez. İlk çekmede bir yıl gelir.
  const sch = c.schedule ?? DEFAULT_SCHEDULE, w = pullWindow(c.ships ? { months: c.shipMap ? sch.months : Math.max(12, sch.months), current: true } : sch, now)
  const fill = (t: string, def: string) => t.replace(TOKEN, (_, k: string, f?: string) => formatDate(k === 'baslangic' ? w.start : w.end, f ?? def))
  if (c.type !== 'mii') {
    const url = fill(c.url, 'yyyy-MM-ddTHH:mm:ss')
    return c.type === 'odata' && url && !/[?&](\$|%24)format=/.test(url) ? url + (url.includes('?') ? '&' : '?') + '$format=json' : url
  }
  const u = new URL('/XMII/Illuminator', c.url)
  u.searchParams.set('QueryTemplate', c.queryTemplate ?? '')
  u.searchParams.set('Content-Type', 'text/xml')
  // MII'nin varsayılan tarih yazımı
  for (const line of (c.params ?? '').split('\n')) { const i = line.indexOf('='); if (i > 0) u.searchParams.set(line.slice(0, i).trim(), fill(line.slice(i + 1).trim(), 'MM/dd/yyyy HH:mm:ss')) }
  return u.href
}
/** Yanıt, sorgunun satır sınırında kesilmiş olabilir mi? MII şablonlarında sınır ayarlanmadıysa 100'dür. */
export function rowLimitHit(c: Connection, rows: number): number | null {
  if (c.type !== 'mii') return null
  const m = (c.params ?? '').match(/^\s*RowCount\s*=\s*(\d+)/im), limit = m ? +m[1] : 100
  return limit > 0 && rows >= limit ? limit : null
}

/* ---------- Eşitleme ---------- */
export type SyncStatus = 'yeni' | 'guncel' | 'ayni' | 'cakisma' | 'erken' | 'supheli' | 'silinecek'
export interface SyncItem {
  status: SyncStatus
  period: string
  value: number
  old?: number
  oldId?: string
  partial: boolean
  activity?: Omit<Activity, 'id' | 'batchId' | 'source'>
  reading?: Omit<MeterReading, 'id' | 'batchId' | 'source'>
}
export const currentPeriod = (now: Date) => formatDate(now, 'yyyy-MM')
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))

/**
 * Bağlantının getirdiği ay toplamlarını kayıtlı olanlarla karşılaştırır.
 * Her kayıt hangi bağlantıdan geldiğini taşır; bağlantı yalnızca kendi kayıtlarını günceller, elle ya da Excel'den girilene dokunmaz.
 */
export function planSync(state: AppState, parsed: Parsed[], connId: string, target: ImportTarget, now: Date, takeCurrent: boolean): SyncItem[] {
  const cur = currentPeriod(now), groups = new Map<string, SyncItem>()
  // Tedarikçisi yazılı alımlar ayrı durur; sonradan gelen tedarikçi değeri yalnızca kendi kaydına uygulanır
  const aKey = (a: Pick<Activity, 'siteId' | 'period' | 'factorId' | 'ref' | 'materialId' | 'partnerId'>) => [a.siteId, a.period, a.factorId, a.ref ?? '', ...(a.partnerId ? [a.partnerId, a.materialId ?? ''] : [])].join('|')
  const rKey = (r: Pick<MeterReading, 'tag' | 'period'>) => `${r.tag}|${r.period}`
  for (const p of parsed) {
    if (p.dup || !(p.activity || p.reading)) continue
    const key = p.activity ? aKey(p.activity) : rKey(p.reading!), v = p.activity ? p.activity.quantity : p.reading!.value, period = (p.activity ?? p.reading)!.period
    const g = groups.get(key)
    if (g) { g.value += v; if (g.activity?.materialId && g.activity.materialId !== p.activity?.materialId) g.activity = { ...g.activity, materialId: undefined } }
    else groups.set(key, { status: 'yeni', period, value: v, partial: period >= cur, activity: p.activity, reading: p.reading })
  }
  const acts = target === 'faaliyet' ? state.activities : [], reads = target === 'okuma' ? state.readings : []
  const mineA = new Map(acts.filter(a => a.conn === connId).map(a => [aKey(a), a])), mineR = new Map(reads.filter(r => r.conn === connId).map(r => [rKey(r), r]))
  const others = new Map<string, Activity[]>()
  for (const a of acts) if (a.conn !== connId) { const k = `${a.siteId}|${a.period}|${a.factorId}`; others.set(k, [...(others.get(k) ?? []), a]) }
  const otherR = new Set(reads.filter(r => r.conn !== connId).map(rKey))
  const items = [...groups.entries()].map(([key, g]): SyncItem => {
    const own = g.activity ? mineA.get(key) : mineR.get(key)
    const item = { ...g, activity: g.activity && { ...g.activity, quantity: g.value }, reading: g.reading && { ...g.reading, value: g.value } }
    if (g.period > cur || (g.period === cur && !takeCurrent)) return { ...item, status: 'erken' }
    if (own) {
      const old = 'quantity' in own ? own.quantity : own.value
      const jump = !own.partial && old !== 0 && Math.abs(g.value / old - 1) > .5
      return { ...item, old, oldId: own.id, status: same(old, g.value) ? 'ayni' : jump ? 'supheli' : 'guncel' }
    }
    // Belge numaraları ayrıysa farklı faturadır, aynı tüketim sayılmaz
    const clash = g.activity ? (others.get(`${g.activity.siteId}|${g.period}|${g.activity.factorId}`) ?? []).some(o => (!o.ref || !g.activity!.ref || o.ref === g.activity!.ref) && (!o.partnerId || !g.activity!.partnerId || o.partnerId === g.activity!.partnerId)) : otherR.has(key)
    return clash ? { ...item, status: 'cakisma' } : item
  })
  // Aynı ay geldiği halde kaynakta artık olmayan kayıtlar (silinmiş ya da eşlemesi değişmiş)
  const periods = new Set(items.filter(i => i.status !== 'erken').map(i => i.period))
  for (const [k, a] of mineA) if (periods.has(a.period) && !groups.has(k)) items.push({ status: 'silinecek', period: a.period, value: a.quantity, old: a.quantity, oldId: a.id, partial: false, activity: a })
  for (const [k, r] of mineR) if (periods.has(r.period) && !groups.has(k)) items.push({ status: 'silinecek', period: r.period, value: r.value, old: r.value, oldId: r.id, partial: false, reading: r })
  return items
}

const WRITES: SyncStatus[] = ['yeni', 'guncel', 'supheli', 'silinecek']
export const changes = (items: SyncItem[]) => items.filter(i => WRITES.includes(i.status)).length

export function applySync(state: AppState, items: SyncItem[], conn: Pick<Connection, 'id' | 'name'>, target: ImportTarget, uid: () => string, source: DataSource = 'api'): AppState {
  const n = changes(items), settle = new Set(items.filter(i => i.status === 'ayni' && !i.partial).map(i => i.oldId))
  const batchId = uid(), byId = new Map(items.filter(i => i.oldId && WRITES.includes(i.status)).map(i => [i.oldId!, i]))
  const fresh = items.filter(i => i.status === 'yeni')
  const walk = <T extends { id: string; partial?: boolean }>(list: T[], write: (o: T, i: SyncItem) => T, add: T[]): T[] => [
    ...list.flatMap(o => {
      const i = byId.get(o.id)
      if (i) return i.status === 'silinecek' ? [] : [{ ...write(o, i), partial: i.partial || undefined, batchId }]
      return o.partial && settle.has(o.id) ? [{ ...o, partial: undefined }] : [o]
    }), ...add]
  const next = { ...state }
  if (target === 'faaliyet') next.activities = walk(state.activities, (o, i) => ({ ...o, quantity: i.value }), fresh.map(i => ({ ...i.activity!, id: uid(), source, batchId, conn: conn.id, partial: i.partial || undefined })))
  if (target === 'okuma') next.readings = walk(state.readings, (o, i) => ({ ...o, value: i.value }), fresh.map(i => ({ ...i.reading!, id: uid(), source, batchId, conn: conn.id, partial: i.partial || undefined })))
  if (n) next.batches = [{ id: batchId, at: new Date().toISOString(), name: conn.name, source, target, rows: n, skipped: items.length - n }, ...state.batches]
  return next
}

export function describe(items: SyncItem[]): string {
  const c = (s: SyncStatus) => items.filter(i => i.status === s).length
  const parts = [[c('yeni'), 'yeni kayıt'], [c('guncel') + c('supheli'), 'güncellendi'], [c('silinecek'), 'silindi']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`)
  const clash = c('cakisma')
  return (parts.join(', ') || 'Yeni veri yok') + (clash ? `. ${clash} kayıt başka kaynaktan girildiği için atlandı` : '')
}

/**
 * Otomatik çekilen verinin gözetimsiz yazılıp yazılamayacağına karar verir.
 * hold doluysa hiçbir şey yazılmaz, paket gelen kutusunda kullanıcıyı bekler.
 */
export function decideAuto(state: AppState, conn: Connection, rows: RawRow[], factors: Map<string, Factor>, now: Date): { hold: string } | { items: SyncItem[] } {
  const m = conn.mapping
  if (!m) return { hold: 'Sütunlar henüz eşlenmedi' }
  const limit = rowLimitHit(conn, rows.length)
  if (limit) return { hold: `Yanıt ${limit} satırlık sınıra dayandı, eksik olabilir. Parametrelere daha büyük bir RowCount ekleyin` }
  const columns = new Set(rows.flatMap(r => Object.keys(r)))
  const gone = FIELDS[m.target].filter(d => m.fields[d.key] ? !columns.has(m.fields[d.key]) : d.required && !m.fixed[d.key])
  if (gone.length) return { hold: `Beklenen sütun gelmedi: ${gone.map(d => m.fields[d.key] || d.label).join(', ')}` }
  if (m.decimal === 'auto' && m.fields.quantity && detectDecimal(rows.map(r => r[m.fields.quantity])) === null) return { hold: 'Ondalık ayracı belirsiz, eşlemede seçin' }
  const parsed = parseRows(rows, m, state, factors), bad = parsed.filter(p => p.status === 'hata')
  if (bad.length) return { hold: `${bad.length} satır okunamadı. ${bad[0].message}` }
  if (m.target === 'uretim') {
    const after = applyParsed(state, parsed, '', 'api', 'uretim', () => '')
    return JSON.stringify(after.products.map(p => p.production)) === JSON.stringify(state.products.map(p => p.production)) ? { items: [] } : { hold: 'Üretim miktarı yıl toplamının yerine geçer, onayınız gerekiyor' }
  }
  const items = planSync(state, parsed, conn.id, m.target, now, !!conn.schedule?.current)
  const odd = items.find(i => i.status === 'supheli')
  if (odd) return { hold: `${odd.reading?.tag ?? factors.get(odd.activity!.factorId)?.name ?? 'Kayıt'}, ${odd.period}: değer %50'den fazla değişti` }
  const lost = items.filter(i => i.status === 'silinecek').length
  if (lost) return { hold: `Daha önce gelen ${lost} kayıt artık kaynakta yok` }
  if (conn.schedule?.approve && changes(items)) return { hold: `${changes(items)} kayıt onayınızı bekliyor` }
  return { items }
}
