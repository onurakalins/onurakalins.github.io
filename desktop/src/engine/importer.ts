import { en } from '../dil/cevir'
import { convert, normUnit } from './units'
import { codeKey, MAT, materialRate } from './master'
import { resolvePurchase } from './tedarikci'
import type { Activity, AppState, DataSource, Factor, ImportTarget, Mapping, MeterReading } from './types'

export type RawRow = Record<string, unknown>
export interface FieldDef { key: string; label: string; required: boolean; hint?: string; guess: string[] }

export const FIELDS: Record<ImportTarget, FieldDef[]> = {
  faaliyet: [
    { key: 'period', label: 'Dönem / tarih', required: true, guess: ['donem', 'tarih', 'ay', 'date', 'period', 'budat', 'month', 'datetime'] },
    { key: 'factor', label: 'Enerji / malzeme türü', required: true, guess: ['kaynak', 'tur', 'yakit', 'enerji', 'malzeme', 'type', 'material', 'matnr', 'aciklama', 'kalem'] },
    { key: 'quantity', label: 'Miktar', required: true, guess: ['miktar', 'tuketim', 'quantity', 'menge', 'deger', 'value', 'consumption'] },
    { key: 'unit', label: 'Birim', required: false, hint: 'Yoksa faktörün birimi kabul edilir', guess: ['birim', 'unit', 'meins', 'uom'] },
    { key: 'site', label: 'Tesis', required: true, guess: ['tesis', 'fabrika', 'uretim yeri', 'plant', 'site', 'werks', 'lokasyon'] },
    { key: 'partner', label: 'Tedarikçi', required: false, hint: 'Satın alınan malzemede', guess: ['tedarikci', 'satici', 'lifnr', 'supplier', 'vendor'] },
    { key: 'ref', label: 'Belge no', required: false, guess: ['belge', 'fatura', 'ref', 'document', 'mblnr'] },
    { key: 'note', label: 'Not', required: false, guess: ['not', 'note', 'yorum'] },
  ],
  okuma: [
    { key: 'period', label: 'Dönem / tarih', required: true, guess: ['donem', 'tarih', 'ay', 'date', 'period', 'datetime', 'time'] },
    { key: 'tag', label: 'Sayaç etiketi', required: true, guess: ['sayac', 'tag', 'meter', 'etiket', 'tagname', 'equipment'] },
    { key: 'quantity', label: 'Okuma (dönem tüketimi)', required: true, guess: ['okuma', 'tuketim', 'deger', 'value', 'reading', 'miktar'] },
  ],
  uretim: [
    { key: 'period', label: 'Dönem / tarih', required: true, guess: ['donem', 'tarih', 'yil', 'date', 'period', 'budat', 'ay'] },
    { key: 'product', label: 'Ürün kodu', required: true, guess: ['urun', 'malzeme', 'material', 'matnr', 'sku', 'product', 'stok'] },
    { key: 'quantity', label: 'Üretim miktarı', required: true, guess: ['miktar', 'uretim', 'quantity', 'menge', 'adet'] },
  ],
}

export const fold = (s: string) => s.toLocaleLowerCase('tr').replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/â/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

const MONTHS = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik']
const EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const ym = (y: number, m: number) => y >= 1990 && y <= 2100 && m >= 1 && m <= 12 ? `${y}-${String(m).padStart(2, '0')}` : null

/** Çeşitli tarih yazımlarını YYYY-MM dönemine çevirir. Gün/ay sırası Türkiye yazımıdır (GG.AA.YYYY). */
export function parsePeriod(v: unknown): string | null {
  if (v instanceof Date) return isNaN(+v) ? null : ym(v.getUTCFullYear(), v.getUTCMonth() + 1)
  if (typeof v === 'number') {
    if (v >= 19900101 && v <= 21001231) return parsePeriod(String(v))
    if (v >= 199001 && v <= 210012) return ym(Math.floor(v / 100), v % 100)
    if (v > 32000 && v < 75000) return parsePeriod(new Date(Date.UTC(1899, 11, 30) + v * 864e5)) // Excel seri tarihi
    return null
  }
  const s = fold(String(v ?? ''))
  let m
  if ((m = s.match(/^(\d{4})[-./](\d{1,2})(?:[-./ t]|$)/))) return ym(+m[1], +m[2])
  if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/))) return ym(+m[3], +m[2])
  if ((m = s.match(/^(\d{1,2})[-./](\d{4})$/))) return ym(+m[2], +m[1])
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})?$/))) return ym(+m[1], +m[2])
  if ((m = s.match(/^\/date\((\d+)/))) return parsePeriod(new Date(+m[1])) // OData v2
  if ((m = s.match(/^([a-z]+)[ .\-/]*(\d{4})$/) ?? s.match(/^(\d{4})[ .\-/]*([a-z]+)$/))) {
    const [name, year] = /^\d/.test(m[1]) ? [m[2], +m[1]] : [m[1], +m[2]]
    let i = MONTHS.findIndex(x => x === name || (name.length >= 3 && x.startsWith(name)))
    if (i < 0) i = EN.findIndex(x => name.startsWith(x))
    return i < 0 ? null : ym(year, i + 1)
  }
  return null
}

/** '1.234,56', '1,234.56', '1234.5'. Tek ayraç ve üç hane belirsizdir ('1.234'); auto modda sütunun geri kalanına bakılır. */
export function parseNumber(v: unknown, decimal: 'auto' | ',' | '.'): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null
  const s = String(v ?? '').replace(/[\s\u00a0']/g, '')
  if (!s || !/^-?[\d.,]+(e[+-]?\d+)?-?$/i.test(s)) return null
  const neg = s.endsWith('-') // SAP eksi işareti sonda
  let t = neg ? s.slice(0, -1) : s
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.')
  let dec = decimal
  if (dec === 'auto') dec = c >= 0 && d >= 0 ? (c > d ? ',' : '.') : c >= 0 ? (t.indexOf(',') !== c ? '.' : ',') : (t.indexOf('.') !== d ? ',' : '.')
  // Binlik düzenine uymayan ayraç ('1.234,56' yazılan sütunda '12.5') sessizce on katına çıkmasın, satır hatalı görünsün
  const whole = t.replace(/^-/, '').split(dec)[0].split(dec === ',' ? '.' : ',')
  if (whole.length > 1 && !(whole[0].length <= 3 && whole[0] && whole.slice(1).every(g => g.length === 3))) return null
  t = dec === ',' ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  const n = Number(t)
  return isFinite(n) && t !== '' ? (neg ? -n : n) : null
}

/** Sütundaki kesin örneklerden ondalık ayracını çıkarır. null: belirsiz, kullanıcı seçmeli. */
export function detectDecimal(values: unknown[]): ',' | '.' | null {
  let ambiguous = false
  for (const v of values) {
    if (typeof v !== 'string') continue
    const s = v.replace(/[\s\u00a0'-]/g, '')
    const c = s.lastIndexOf(','), d = s.lastIndexOf('.')
    if (c < 0 && d < 0) continue
    if (c >= 0 && d >= 0) return c > d ? ',' : '.'
    const sep = c >= 0 ? ',' : '.', i = Math.max(c, d), other = sep === ',' ? '.' : ','
    if (s.indexOf(sep) !== i) return other // birden çok: binlik
    if (s.length - i - 1 !== 3) return sep
    ambiguous = true
  }
  return ambiguous ? null : '.'
}

export function guessFields(columns: string[], target: ImportTarget): Record<string, string> {
  const out: Record<string, string> = {}, used = new Set<string>()
  const defs = FIELDS[target]
  const cols = columns.map(c => [c, fold(c)] as const)
  // İngilizce indirilen şablonun başlıkları
  for (const d of defs) { const h = cols.find(([c, f]) => !used.has(c) && f === fold(en(d.label))); if (h) { out[d.key] = h[0]; used.add(h[0]) } }
  for (const exact of [true, false]) for (const d of defs) {
    if (out[d.key]) continue
    const hit = cols.find(([c, f]) => !used.has(c) && d.guess.some(g => exact ? f === g : g.length > 2 && f.includes(g)))
    if (hit) { out[d.key] = hit[0]; used.add(hit[0]) }
  }
  return out
}

export function guessFactor(value: string, unit: string | null, factors: Factor[]): string | null {
  const v = fold(value)
  if (!v) return null
  let best: string | null = null, score = 0
  for (const f of factors) {
    if (f.supplier) continue // yalnızca malzeme ve tedarikçi üzerinden bulunur
    const names = [fold(f.name), fold(en(f.name)), ...(f.aliases ?? [])]
    let s = 0
    for (const n of names) {
      if (n === v) s = Math.max(s, 100)
      else if (n.length > 2 && v.length > 2 && (v.includes(n) || n.includes(v))) s = Math.max(s, 40 + Math.min(n.length, v.length))
    }
    if (s && unit) s += convert(1, unit, f.unit) != null ? 30 : -50
    if (s > score) { best = f.id; score = s }
  }
  return score > 0 ? best : null
}

export const distinct = (rows: RawRow[], col?: string) => col ? [...new Set(rows.map(r => String(r[col] ?? '').trim()).filter(Boolean))] : []

/** Adıyla bulur. İngilizce şablonun listesi adı çevrilmiş verebilir; kendi adı tutmazsa İngilizcesine bakılır. */
export function nameFinder<T extends { name: string }>(list: T[]): (t: string) => T | undefined {
  const own = new Map(list.map(x => [fold(x.name), x])); let other: Map<string, T> | undefined
  return t => { const k = fold(t); return k ? own.get(k) ?? (other ??= new Map(list.map(x => [fold(en(x.name)), x]))).get(k) : undefined }
}

export function suggestValues(rows: RawRow[], m: Mapping, state: AppState, factors: Factor[]): Mapping['values'] {
  const values = structuredClone(m.values), byCode = new Map(state.materials.map(x => [codeKey(x.code), x])), byName = nameFinder(state.materials), siteName = nameFinder(state.sites), productName = nameFinder(state.products)
  for (const v of distinct(rows, m.fields.factor)) if (!values.factor[v]) {
    const u = m.fields.unit ? rows.find(r => String(r[m.fields.factor] ?? '').trim() === v)?.[m.fields.unit] : null
    const mat = byCode.get(codeKey(v)) ?? byName(v)
    const g = mat ? MAT + mat.id : guessFactor(v, u ? normUnit(String(u)) : null, factors)
    if (g) values.factor[v] = g
  }
  for (const v of distinct(rows, m.fields.site)) if (!values.site[v]) {
    const s = state.sites.find(s => codeKey(s.code) === codeKey(v)) ?? siteName(v) ?? state.sites.find(s => fold(v).length > 2 && fold(s.name).includes(fold(v)))
    if (s) values.site[v] = s.id
  }
  for (const v of distinct(rows, m.fields.product)) if (!values.product[v]) {
    const p = state.products.find(p => codeKey(p.sku) === codeKey(v)) ?? productName(v)
    if (p) values.product[v] = p.id
  }
  if (m.fields.partner && m.target === 'faaliyet') {
    const code = new Map(state.partners.map(x => [codeKey(x.code), x.id])), name = nameFinder(state.partners), to = (values.partner ??= {})
    for (const v of distinct(rows, m.fields.partner)) if (!to[v]) { const p = code.get(codeKey(v)) ?? name(v)?.id; if (p) to[v] = p }
  }
  return values
}

/** Eşlemede 'bu değeri aktarma' seçimi */
export const SKIP = '-'

export interface Parsed {
  row: number
  status: 'ok' | 'hata' | 'tekrar'
  message?: string
  /** Aynı satır dosyada ikinci kez geçiyor */
  dup?: boolean
  activity?: Omit<Activity, 'id' | 'batchId' | 'source'>
  reading?: Omit<MeterReading, 'id' | 'batchId' | 'source'>
  /** period: dosyada ay varsa; yalnızca yıl yazıyorsa boş */
  production?: { productId: string; year: string; period?: string; qty: number }
}

const actKey = (a: Pick<Activity, 'siteId' | 'period' | 'factorId' | 'quantity' | 'ref'>) =>
  [a.siteId, a.period, a.factorId, a.quantity.toPrecision(10), a.ref ?? ''].join('|')

export function parseRows(rows: RawRow[], m: Mapping, state: AppState, factors: Map<string, Factor>): Parsed[] {
  // Malzemesi belli olmayan eski kayıt, aynı miktardaki malzemeli satırla aynı sayılır; iki ayrı malzeme sayılmaz
  const mats = new Map(state.materials.map(x => [MAT + x.id, x])), partners = new Set(state.partners.map(x => x.id))
  // Tedarikçisi yazılı olmayan kayıt da öyle; iki ayrı tedarikçi ayrı alımdır
  const seenA = new Set<string>(), byId = new Map(state.materials.map(x => [x.id, x]))
  const purchase = (a: Pick<Activity, 'siteId' | 'period' | 'ref'>, mat: string, qty: number) => ['alim', a.siteId, a.period, mat, qty.toPrecision(10), a.ref ?? ''].join('|')
  if (m.target === 'faaliyet') for (const a of state.activities) {
    const k = actKey(a), p = a.partnerId || ''
    for (const x of new Set([a.materialId ?? '', '*'])) { seenA.add(`${k}|${x}|${p}`); seenA.add(`${k}|${x}|*`) }
    // Malzemenin faktörü sonradan değişmişse aynı alım yine tanınır
    const mt = a.materialId ? byId.get(a.materialId) : undefined, f = factors.get(a.factorId), r = mt && f && materialRate(mt, f)
    if (r) { const y = purchase(a, mt.id, a.quantity / r); seenA.add(`${y}|${p}`); seenA.add(`${y}|*`) }
  }
  const seenR = new Set(state.readings.map(r => `${r.tag}|${r.period}`))
  // Günlük veride aynı ay birçok kez gelir; satırı tekrar yapan aynı tarihtir, aynı ay değil
  const inFile = new Set<string>()
  const twice = (k: string) => inFile.has(k) || (inFile.add(k), false)
  const get = (r: RawRow, k: string): unknown => m.fields[k] ? r[m.fields[k]] : m.fixed[k]
  const dec = m.decimal === 'auto' ? detectDecimal(rows.map(r => get(r, 'quantity'))) ?? 'auto' : m.decimal
  return rows.map((r, i): Parsed => {
    const row = i + 1
    const bad = (message: string): Parsed => ({ row, status: 'hata', message })
    const raw = get(r, 'period'), stamp = raw instanceof Date ? raw.toISOString() : String(raw ?? '').trim()
    const period = parsePeriod(get(r, 'period')) ?? (m.target === 'uretim' && /^(19|20)\d\d$/.test(String(get(r, 'period') ?? '').trim()) ? `${String(get(r, 'period')).trim()}-01` : null)
    if (!period) return bad(`Tarih okunamadı: "${String(get(r, 'period') ?? '')}"`)
    const qty = parseNumber(get(r, 'quantity'), dec)
    if (qty == null) return bad(`Sayı okunamadı: "${String(get(r, 'quantity') ?? '')}"`)

    if (m.target === 'okuma') {
      const tag = String(get(r, 'tag') ?? '').trim()
      if (!tag) return bad('Sayaç etiketi boş')
      const key = `${tag}|${period}`
      if (twice(`${tag}|${stamp}`)) return { row, status: 'tekrar', dup: true, message: `${tag} için aynı tarih ikinci kez geçiyor`, reading: { tag, period, value: qty } }
      if (seenR.has(key)) return { row, status: 'tekrar', message: `${tag} için ${period} okuması zaten var`, reading: { tag, period, value: qty } }
      return { row, status: 'ok', reading: { tag, period, value: qty } }
    }
    if (m.target === 'uretim') {
      const v = String(get(r, 'product') ?? '').trim()
      const productId = m.values.product[v] ?? (m.fields.product ? '' : v)
      if (productId === SKIP) return { row, status: 'tekrar', message: `${v}: aktarma` }
      if (!state.products.some(p => p.id === productId)) return bad(`Ürün eşlenmedi: "${v}"`)
      return { row, status: 'ok', production: { productId, year: period.slice(0, 4), qty, ...(parsePeriod(get(r, 'period')) && { period }) } }
    }
    const fv = String(get(r, 'factor') ?? '').trim()
    const picked = m.fields.factor ? m.values.factor[fv] : fv
    if (picked === SKIP) return { row, status: 'tekrar', message: `${fv}: aktarma` }
    const mat = mats.get(picked), pv = String(get(r, 'partner') ?? '').trim(), chosen = pv && (m.fields.partner ? m.values.partner?.[pv] : pv)
    if (chosen === SKIP) return { row, status: 'tekrar', message: `${pv}: aktarma` }
    const known = chosen && partners.has(chosen) ? chosen : null
    const res = mat && resolvePurchase(mat, pv ? known : undefined, period, factors)
    if (res?.error) return bad(res.error)
    const f = res?.factor ?? factors.get(picked), factorId = f?.id ?? ''
    if (!f) return bad(`Emisyon faktörü eşlenmedi: "${fv}"`)
    const sv = String(get(r, 'site') ?? '').trim()
    const siteId = m.fields.site ? m.values.site[sv] : sv
    if (siteId === SKIP) return { row, status: 'tekrar', message: `${sv}: aktarma` }
    if (!state.sites.some(s => s.id === siteId)) return bad(`Tesis eşlenmedi: "${sv}"`)
    const uv = String(get(r, 'unit') ?? '').trim()
    let quantity = mat && !uv ? qty * res!.rate! : qty
    if (uv) {
      const own = mat && convert(qty, uv, mat.unit), c = convert(qty, uv, f.unit) ?? (own != null ? own * res!.rate! : null)
      if (c == null) return bad(`${uv} birimi ${f.name} için ${f.unit} birimine çevrilemiyor`)
      quantity = c
    }
    const activity = { siteId, period, factorId, ...(mat && { materialId: mat.id }), ...(mat && (pv || f.supplier) && { partnerId: known ?? f.supplier?.partnerId ?? '' }), quantity, ref: String(get(r, 'ref') ?? '').trim() || undefined, note: String(get(r, 'note') ?? '').trim() || undefined }
    const key = actKey(activity), mk = mat?.id ?? '', pk = activity.partnerId || '', bought = mat ? purchase(activity, mat.id, quantity / res!.rate!) : ''
    const seen = (k: string) => pk ? seenA.has(`${k}|${pk}`) || seenA.has(`${k}|`) : seenA.has(`${k}|*`)
    if (twice(`${key}|${mk}|${pv}|${stamp}`)) return { row, status: 'tekrar', dup: true, message: 'Aynı satır ikinci kez geçiyor', activity }
    if (seen(`${key}|${mk || '*'}`) || seen(`${key}|`) || bought && seen(bought)) return { row, status: 'tekrar', message: 'Aynı kayıt zaten var', activity }
    return { row, status: 'ok', activity }
  })
}

export const emptyMapping = (target: ImportTarget): Mapping => ({ target, fields: {}, values: { factor: {}, site: {}, product: {} }, fixed: {}, decimal: 'auto' })

/** 'ok' satırları duruma işler. Üretim miktarları yıl bazında toplanıp üründeki değerin yerine geçer. */
export function applyParsed(state: AppState, parsed: Parsed[], name: string, source: DataSource, target: ImportTarget, uid: () => string): AppState {
  const ok = parsed.filter(p => p.status === 'ok')
  const batchId = uid()
  const next: AppState = { ...state, batches: [{ id: batchId, at: new Date().toISOString(), name, source, target, rows: ok.length, skipped: parsed.length - ok.length }, ...state.batches] }
  if (target === 'faaliyet') next.activities = [...state.activities, ...ok.map(p => ({ ...p.activity!, id: uid(), source, batchId }))]
  if (target === 'okuma') {
    // Günlük okumalar ay toplamına iner
    const sum = new Map<string, MeterReading>()
    for (const p of ok) { const r = p.reading!, k = `${r.tag}|${r.period}`, o = sum.get(k); if (o) o.value += r.value; else sum.set(k, { ...r, id: uid(), source, batchId }) }
    next.readings = [...state.readings, ...sum.values()]
  }
  if (target === 'uretim') {
    const sums: Record<string, Record<string, number>> = {}
    for (const p of ok) { const x = p.production!; (sums[x.productId] ??= {})[x.year] = (sums[x.productId]?.[x.year] ?? 0) + x.qty }
    next.products = state.products.map(p => sums[p.id] ? { ...p, production: { ...p.production, ...sums[p.id] } } : p)
  }
  return next
}

/** Dosyanın veri türü: sayaç etiketi varsa okuma; ürün sütununda kayıtlı ürün kodları varsa ya da birim sütunu yoksa üretim. */
export function guessTarget(columns: string[], rows: RawRow[], state: Pick<AppState, 'products'>): ImportTarget {
  if (guessFields(columns, 'okuma').tag) return 'okuma'
  const col = guessFields(columns, 'uretim').product
  if (!col) return 'faaliyet'
  const skus = new Set(state.products.map(p => fold(p.sku))), vals = distinct(rows, col)
  return !guessFields(columns, 'faaliyet').unit || vals.filter(v => skus.has(fold(v))).length * 2 > vals.length ? 'uretim' : 'faaliyet'
}

/* ---------- API yanıtı ayrıştırma ---------- */

/** JSON içindeki kayıt dizisini bulur. path: 'd.results' gibi; boşsa ilk nesne dizisi aranır. */
export function rowsFromJson(j: unknown, path?: string): RawRow[] {
  let v: unknown = j
  if (path) for (const k of path.split('.').filter(Boolean)) v = (v as Record<string, unknown> | null)?.[k]
  const isRows = (x: unknown): x is RawRow[] => Array.isArray(x) && x.length > 0 && typeof x[0] === 'object' && x[0] !== null
  if (isRows(v)) return v
  if (path) return []
  const q: unknown[] = [v]
  while (q.length) {
    const x = q.shift()
    if (isRows(x)) return x
    if (x && typeof x === 'object') q.push(...Object.values(x))
  }
  return []
}

/** SAP MII Illuminator yanıtı: <Rowsets><Rowset><Row><Alan>değer</Alan></Row></Rowset></Rowsets>. Genel XML'de en çok tekrar eden kardeş öğe satır sayılır. */
export function rowsFromXml(text: string): RawRow[] {
  const doc = new DOMParser().parseFromString(text, 'text/xml')
  if (doc.querySelector('parsererror')) throw new Error('Yanıt geçerli bir XML değil.')
  const fatal = doc.getElementsByTagName('FatalError')[0]
  if (fatal?.textContent) throw new Error(`SAP MII hatası: ${fatal.textContent}`)
  let rows = [...doc.getElementsByTagName('Row')]
  if (!rows.length) {
    const count = new Map<string, Element[]>()
    for (const el of doc.getElementsByTagName('*')) if (el.children.length) count.set(el.tagName, [...(count.get(el.tagName) ?? []), el])
    rows = [...count.values()].sort((a, b) => b.length - a.length)[0] ?? []
  }
  return rows.map(r => Object.fromEntries([...r.children].filter(c => !c.children.length).map(c => [c.localName, c.textContent ?? ''])))
}
export const parsePayload = (text: string, path?: string): RawRow[] =>
  text.trimStart().startsWith('<') ? rowsFromXml(text) : rowsFromJson(JSON.parse(text), path)
