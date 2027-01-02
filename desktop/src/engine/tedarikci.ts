import { loc } from './bicim'
import { S3_CATEGORIES, unitEmission, type Row } from './calc'
import { detectDecimal, fold, guessFactor, parseNumber, parsePeriod, type RawRow } from './importer'
import { codeKey, materialRate, resolveLine, resolveMaterial, type Resolved } from './master'
import { convert, normUnit } from './units'
import type { Activity, AppState, Factor, GwpSet, Material, StageLine } from './types'

/* ---------- Hangi satır hangi değeri kullanır ---------- */
const cache = new WeakMap<Map<string, Factor>, Map<string, Factor[]>>()
/** Malzemenin onaylı tedarikçi değerleri */
export function valuesOf(factors: Map<string, Factor>, materialId: string): Factor[] {
  let ix = cache.get(factors)
  if (!ix) {
    ix = new Map()
    for (const f of factors.values()) if (f.supplier) { const o = ix.get(f.supplier.materialId); if (o) o.push(f); else ix.set(f.supplier.materialId, [f]) }
    cache.set(factors, ix)
  }
  return ix.get(materialId) ?? []
}
const covers = (f: Factor, period: string) => f.supplier!.from <= period && (!f.supplier!.to || period <= f.supplier!.to)
/** O ay geçerli değer; birden çoksa en son yürürlüğe giren, eşitse en son onaylanan */
export const supplierFactor = (factors: Map<string, Factor>, materialId: string, partnerId: string, period: string): Factor | undefined =>
  valuesOf(factors, materialId).filter(f => f.supplier!.partnerId === partnerId && covers(f, period))
    .sort((a, b) => b.supplier!.from.localeCompare(a.supplier!.from) || b.supplier!.approvedAt.localeCompare(a.supplier!.approvedAt))[0]

/** Satırda tedarikçi yazmıyorsa malzemenin ana verideki tek tedarikçisi. Başka tedarikçinin de değeri varsa tahmin edilmez. */
const implied = (m: Material, factors: Map<string, Factor>) => { const v = valuesOf(factors, m.id); return m.partnerId && v.length && v.every(f => f.supplier!.partnerId === m.partnerId) ? m.partnerId : undefined }

/** Malzeme Kapsam 1 ya da 2'de hesaplanıyorsa (yakıt gibi) tedarikçinin ayak izi yanma emisyonunun yerine geçmez */
export const isBought = (m: Material, factors: Map<string, Factor>) => (factors.get(m.factorId)?.scope ?? 3) === 3

/**
 * Satın alma satırının faktörü: önce o ay geçerli tedarikçi değeri, yoksa malzemenin ortalama faktörü, o da yoksa hata.
 * partner: undefined satırda tedarikçi yok, null satırdaki tedarikçi ana veride yok
 */
export function resolvePurchase(m: Material, partner: string | null | undefined, period: string, factors: Map<string, Factor>): Resolved {
  const p = partner === undefined ? implied(m, factors) : partner, f = p && isBought(m, factors) ? supplierFactor(factors, m.id, p, period) : undefined
  const rate = f && materialRate(m, f)
  return f && rate != null ? { factor: f, rate, unit: m.unit, material: m } : resolveMaterial(m, factors)
}

const byMaterial = new WeakMap<Activity[], Map<string, Activity[]>>()
function actsOf(list: Activity[], materialId: string) {
  let ix = byMaterial.get(list)
  if (!ix) { ix = new Map(); for (const a of list) if (a.materialId) { const o = ix.get(a.materialId); if (o) o.push(a); else ix.set(a.materialId, [a]) } byMaterial.set(list, ix) }
  return ix.get(materialId) ?? []
}
/** real: emisyonun tedarikçi verisine dayanan payı, 0..1 */
export type YearRate = Resolved & { real?: number }
/** Malzemenin yıllık ortalama değeri: yılın alımları tedarikçi değerleriyle ağırlıklandırılır. */
export function yearMaterial(s: AppState, factors: Map<string, Factor>, m: Material, year: number): YearRate {
  const plain = resolveMaterial(m, factors)
  if (!valuesOf(factors, m.id).length || !isBought(m, factors)) return plain
  const acts = actsOf(s.activities, m.id).filter(a => a.period.startsWith(String(year)))
  if (!acts.length) {
    // Alım kaydı yoksa yılın son geçerli değeri
    for (let k = 12; k > 0; k--) { const r = resolvePurchase(m, undefined, `${year}-${String(k).padStart(2, '0')}`, factors); if (r.factor?.supplier) return { ...r, real: 1 } }
    return plain
  }
  const by = new Map<string, { f: Factor; qty: number }>()
  for (const a of acts) {
    const f = factors.get(a.factorId), r = f && materialRate(m, f)
    if (!f || !r) continue
    const o = by.get(f.id) ?? { f, qty: 0 }; o.qty += a.quantity / r; by.set(f.id, o)
  }
  const list = [...by.values()], kg = (x: { f: Factor; qty: number }) => x.qty * materialRate(m, x.f)! * unitEmission(x.f, s.company.gwp).co2e
  if (!list.some(x => x.f.supplier)) return plain
  if (list.length === 1) return { factor: list[0].f, rate: materialRate(m, list[0].f)!, unit: m.unit, material: m, real: 1 }
  const qty = list.reduce((a, x) => a + x.qty, 0), sum = list.reduce((a, x) => a + kg(x), 0)
  if (qty <= 0 || sum <= 0) return plain
  const factor: Factor = {
    id: `yil:${m.id}:${year}`, name: `${m.name}, ${year} ağırlıklı ortalaması`, group: GROUP, scope: 3, s3cat: catOf(m, factors), unit: m.unit, basis: { kind: 'direct', co2e: sum / qty },
    source: list.map(x => `${x.f.supplier ? x.f.source : `ortalama değer (${x.f.source})`} %${Math.round(x.qty / qty * 100)}`).join('; '), year, verification: 'tedarikci',
  }
  return { factor, rate: 1, unit: m.unit, material: m, real: list.reduce((a, x) => a + (x.f.supplier ? kg(x) : 0), 0) / sum }
}
/** Ürün kalemi: malzemeye bağlıysa o yılın ağırlıklı ortalaması */
export function yearLine(s: AppState, factors: Map<string, Factor>, l: StageLine, year: number): YearRate {
  const m = l.materialId ? s.materials.find(x => x.id === l.materialId) : undefined
  return m ? yearMaterial(s, factors, m, year) : resolveLine(s, factors, l)
}

/** Satın alınan mal ve hizmetlerde (kategori 1) tedarikçi verisinin payı */
export function purchaseShare(rows: Row[]): { total: number; real: number; share: number | null } {
  let total = 0, real = 0
  for (const r of rows) if (r.scope === 3 && r.factor.s3cat === 1) { total += r.kg; if (r.factor.supplier) real += r.kg }
  return { total, real, share: total > 0 ? real / total : null }
}

export type Validity = 'gecerli' | 'doluyor' | 'doldu' | 'baslamadi'
const shift = (period: string, n: number) => { const [y, m] = period.split('-').map(Number), k = y * 12 + m - 1 + n; return `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}` }
export function validity(f: Factor, now: string): Validity {
  const { from, to } = f.supplier!
  return from > now ? 'baslamadi' : !to ? 'gecerli' : to < now ? 'doldu' : to <= shift(now, 1) ? 'doluyor' : 'gecerli'
}
/** Süresi dolan ya da iki ay içinde dolacak, yerine yenisi gelmemiş değerler */
export function expiring(factors: Map<string, Factor>, now: string): Factor[] {
  const all = [...factors.values()].filter(f => f.supplier)
  return all.filter(f => { const v = validity(f, now), x = f.supplier!; return (v === 'doldu' || v === 'doluyor') && !all.some(o => o !== f && o.supplier!.materialId === x.materialId && o.supplier!.partnerId === x.partnerId && (!o.supplier!.to || o.supplier!.to > x.to!)) })
}

/** Tedarikçinin formuna girecek malzemeler: ana veride ona bağlı olanlar, alım kayıtlarında geçenler ve onaylı değeri olanlar */
export function materialsOf(s: AppState, factors: Map<string, Factor>, partnerId: string): Material[] {
  const seen = new Set(s.activities.filter(a => a.partnerId === partnerId).map(a => a.materialId))
  return s.materials.filter(m => isBought(m, factors) && (m.partnerId === partnerId || seen.has(m.id) || valuesOf(factors, m.id).some(f => f.supplier!.partnerId === partnerId)))
}

/* ---------- Form ---------- */
export type FormLang = 'tr' | 'en'
type Col = { key: string; tr: string; en: string; width?: number; list?: { tr: string[]; en: string[] }; date?: boolean; num?: boolean }
const YES = { tr: ['Evet', 'Hayır'], en: ['Yes', 'No'] }
export const DOCS = { tr: ['EPD', 'ISO 14067 raporu', 'Doğrulanmış karbon ayak izi', 'Kendi hesabımız'], en: ['EPD', 'ISO 14067 report', 'Verified carbon footprint', 'Own calculation'] }
const ID: Col[] = [
  { key: 'partner', tr: 'Tedarikçi kodu', en: 'Supplier code', width: 15 }, { key: 'code', tr: 'Malzeme kodu', en: 'Material code', width: 15 }, { key: 'name', tr: 'Malzeme', en: 'Material', width: 30 }, { key: 'unit', tr: 'Birim', en: 'Unit', width: 8 }, { key: 'year', tr: 'Yıl', en: 'Year', width: 8 },
]
const VALUE: Col[] = [...ID,
  { key: 'value', tr: 'Karbon ayak izi', en: 'Carbon footprint', num: true }, { key: 'per', tr: 'Değerin birimi', en: 'Footprint unit', width: 17 },
  { key: 'boundary', tr: 'Beşikten kapıya mı?', en: 'Cradle-to-gate?', list: YES }, { key: 'transport', tr: 'Bize nakliye dahil mi?', en: 'Delivery to us included?', list: YES },
  { key: 'docType', tr: 'Belge türü', en: 'Document type', width: 24, list: DOCS }, { key: 'docNo', tr: 'Belge no', en: 'Document no.', width: 18 }, { key: 'from', tr: 'Geçerlilik başlangıcı', en: 'Valid from', date: true }, { key: 'to', tr: 'Geçerlilik bitişi', en: 'Valid until', date: true }, { key: 'verifier', tr: 'Doğrulayan kuruluş', en: 'Verified by', width: 22 },
  { key: 'country', tr: 'Menşe ülke', en: 'Country of origin' }, { key: 'installation', tr: 'Üreten tesis', en: 'Production site', width: 22 }, { key: 'cn', tr: 'CN kodu', en: 'CN code' },
  { key: 'seeDirect', tr: 'CBAM doğrudan emisyon, t CO2e/t', en: 'CBAM direct emissions, t CO2e/t', num: true }, { key: 'seeIndirect', tr: 'CBAM dolaylı emisyon, t CO2e/t', en: 'CBAM indirect emissions, t CO2e/t', num: true },
]
/** Üretim verisinden hesapta kullanılan kalemler. up: yakıtın üretim ve taşınması, kütüphanede varsa */
export const ENERGY: { key: string; tr: string; en: string; unit: string; factorId: string; up?: string }[] = [
  { key: 'ng', tr: 'Doğal gaz', en: 'Natural gas', unit: 'm³', factorId: 'ng-m3', up: 'wtt-ng' }, { key: 'coal', tr: 'Taş kömürü', en: 'Hard coal', unit: 't', factorId: 'coal-t' }, { key: 'lignite', tr: 'Linyit', en: 'Lignite', unit: 't', factorId: 'lignite-t' }, { key: 'petcoke', tr: 'Petrokok', en: 'Petroleum coke', unit: 't', factorId: 'petcoke-t' },
  { key: 'fueloil', tr: 'Fuel oil', en: 'Fuel oil', unit: 't', factorId: 'fueloil-t' }, { key: 'lpg', tr: 'LPG', en: 'LPG', unit: 'kg', factorId: 'lpg-kg' }, { key: 'diesel', tr: 'Motorin', en: 'Diesel', unit: 'L', factorId: 'diesel-l', up: 'wtt-diesel' }, { key: 'el', tr: 'Elektrik', en: 'Electricity', unit: 'kWh', factorId: 'el-dist' }, { key: 'heat', tr: 'Satın alınan buhar', en: 'Purchased steam', unit: 'GJ', factorId: 'steam' },
]
const RAWS = [1, 2, 3, 4]
const PROD: Col[] = [...ID, { key: 'output', tr: 'Üretim miktarı', en: 'Output quantity', num: true },
  ...ENERGY.map(e => ({ key: e.key, tr: `${e.tr}, ${e.unit}`, en: `${e.en}, ${e.unit}`, num: true })),
  { key: 'grid', tr: 'Elektrik faktörü, kg CO2e/kWh', en: 'Electricity factor, kg CO2e/kWh', num: true }, { key: 'process', tr: 'Proses emisyonu, t CO2', en: 'Process emissions, t CO2', num: true },
  ...RAWS.flatMap((i): Col[] => [{ key: `raw${i}`, tr: `Hammadde ${i}`, en: `Raw material ${i}`, width: 24 }, { key: `raw${i}q`, tr: `Hammadde ${i} miktarı, t`, en: `Raw material ${i} quantity, t`, num: true }]),
  { key: 'country', tr: 'Üretildiği ülke', en: 'Country of production' },
]
const GUIDE: Record<FormLang, (co: string, partner: string, year: number) => string[]> = {
  tr: (co, partner, year) => [
    `${co || 'Şirketimiz'}, karbon ayak izi bilgi formu, ${year}`, `Tedarikçi: ${partner}`, '',
    'Sarı hücreleri doldurup dosyayı aynı düzende geri gönderin. Gri hücreleri değiştirmeyin.', '',
    '1. Ürününüzün karbon ayak izini biliyorsanız "Karbon ayak izi" sayfasını doldurun.',
    'EPD belgeniz varsa A1, A2 ve A3 toplamını yazın. Değerin birimi sütunundaki birimi kendi değerinize göre seçin.',
    '"Beşikten kapıya" değer hammaddeyi, hammaddenin taşınmasını ve üretiminizi kapsar.', '',
    '2. Bilmiyorsanız "Üretim verisi" sayfasını doldurun, hesabı biz yaparız.',
    'Miktarları yalnızca o satırdaki malzemenin üretimi için, bir yılın toplamı olarak yazın.',
    'Proses emisyonu: yakıt dışında kimyasal tepkimeden çıkan CO2, örneğin kalsinasyon.', '',
    '3. CBAM sütunlarını yalnızca demir çelik, alüminyum, çimento, gübre ve hidrojen ürünleri için doldurun.', '',
    'Boş bıraktığınız malzemede sektör ortalaması kullanılır.',
  ],
  en: (co, partner, year) => [
    `${co || 'Our company'}, carbon footprint data request, ${year}`, `Supplier: ${partner}`, '',
    'Please fill in the yellow cells and return the file in the same layout. Do not change the grey cells.', '',
    '1. If you know the carbon footprint of your product, fill in the "Carbon footprint" sheet.',
    'If you have an EPD, enter the sum of modules A1, A2 and A3. Pick the unit of your value in the footprint unit column.',
    'A cradle-to-gate value covers raw materials, their transport and your production.', '',
    '2. If you do not know it, fill in the "Production data" sheet and we will calculate it.',
    'Enter quantities used only for the material in that row, as the total of one year.',
    'Process emissions: CO2 from chemical reactions other than fuel use, such as calcination.', '',
    '3. Fill in the CBAM columns only for iron and steel, aluminium, cement, fertiliser and hydrogen products.', '',
    'An industry average is used for materials you leave blank.',
  ],
}
export interface FormSheet { name: string; head: string[]; rows: (string | number | null)[][]; cols: { width: number; input: boolean; list?: string[]; date?: boolean; num?: boolean }[] }
export interface FormBook { guide: { name: string; lines: string[] }; sheets: FormSheet[] }
const perOptions = (unit: string) => [`kg CO2e / ${unit}`, `t CO2e / ${unit}`, ...(normUnit(unit) === 't' ? ['kg CO2e / kg'] : normUnit(unit) === 'kg' ? ['kg CO2e / t', 't CO2e / t'] : [])]

export function buildForm(s: AppState, partnerId: string, materials: Material[], year: number, lang: FormLang): FormBook {
  const p = s.partners.find(x => x.id === partnerId)!, prefilled = new Set([...ID.map(c => c.key)])
  const sheet = (name: string, cols: Col[]): FormSheet => ({
    name, head: cols.map(c => c[lang]),
    rows: materials.map(m => cols.map(c => ({ partner: p.code, code: m.code, name: m.name, unit: m.unit, year, per: `kg CO2e / ${m.unit}`, country: p.country }[c.key] ?? null))),
    cols: cols.map(c => ({ width: c.width ?? Math.max(14, Math.min(24, c[lang].length + 2)), input: !prefilled.has(c.key), date: c.date, num: c.num, list: c.key === 'per' ? [...new Set(materials.flatMap(m => perOptions(m.unit)))].slice(0, 9) : c.list?.[lang] })),
  })
  return {
    guide: { name: lang === 'tr' ? 'Nasıl doldurulur' : 'How to fill in', lines: GUIDE[lang](s.company.name, `${p.code} ${p.name}`, year) },
    sheets: [sheet(lang === 'tr' ? 'Karbon ayak izi' : 'Carbon footprint', VALUE), sheet(lang === 'tr' ? 'Üretim verisi' : 'Production data', PROD)],
  }
}

/* ---------- Dönen form ---------- */
export interface ProdInput { key: string; name: string; qty: number; unit: string; factorId: string }
export interface Production { output: number; inputs: ProdInput[]; grid: number | null; processT: number }
/** Onay bekleyen değer; formdan okunur ya da elle girilir */
export interface Draft {
  key: string
  partnerId: string; materialId: string
  /** Formda yazan kod ve ad, ana veride bulunamazsa gösterilir */
  label: string; partnerText: string
  value: number | null; per: string
  boundary: '' | 'kapi' | 'kismi'; transport: '' | 'evet' | 'hayir'
  docType: string; docNo: string; verifier: string
  from: string; to: string
  country: string; installation: string; cn: string
  seeDirect: number | null; seeIndirect: number | null
  prod?: Production
  /** Okunamayan hücreler */
  problems: string[]
  file?: string
}
export const emptyDraft = (key: string, year: number): Draft => ({ key, partnerId: '', materialId: '', label: '', partnerText: '', value: null, per: '', boundary: 'kapi', transport: '', docType: '', docNo: '', verifier: '', from: `${year}-01`, to: '', country: '', installation: '', cn: '', seeDirect: null, seeIndirect: null, problems: [] })

const match = (cols: Col[], columns: string[]) => { const by = new Map(columns.map(c => [fold(c), c])); return new Map(cols.flatMap((c): [string, string][] => { const h = by.get(fold(c.tr)) ?? by.get(fold(c.en)); return h ? [[c.key, h]] : [] })) }
const yes = (t: string): boolean | null => /^(evet|yes|e|y|x)$/.test(fold(t)) ? true : /^(hayir|no|h|n)$/.test(fold(t)) ? false : null
/** Dosyadaki sayfaları tanır. Doldurulmamış satırlar sayılır, taslağa dönmez. */
export function readForm(sheets: { columns: string[]; rows: RawRow[] }[], s: AppState, factors: Map<string, Factor>, uid: () => string, file?: string): { drafts: Draft[]; blank: string[] } {
  const partners = new Map(s.partners.map(p => [codeKey(p.code), p])), mats = new Map(s.materials.map(m => [codeKey(m.code), m]))
  const lib = [...factors.values()].filter(f => f.scope === 3 && f.s3cat === 1), out: Draft[] = [], blank = new Map<string, string>()
  let known = false
  // Aynı malzemede verilen değer üretim verisinden önce gelir
  const done = new Set<string>()
  for (const [cols, main] of [[VALUE, 'value'], [PROD, 'output']] as const) for (const sh of sheets) {
    const at = match(cols as Col[], sh.columns)
    if (!at.has('partner') || !at.has('code') || !at.has(main)) continue
    known = true
    for (const r of sh.rows) {
      const cell = (k: string) => at.has(k) ? r[at.get(k)!] : '', text = (k: string) => String(cell(k) ?? '').trim(), problems: string[] = []
      const label = (k: string) => (cols as Col[]).find(c => c.key === k)!.tr
      const num = (k: string): number | null => {
        const v = cell(k)
        if (v == null || String(v).trim() === '') return null
        // "2.100" iki türlü okunur; yanlış okumak değeri bin kat değiştirir
        const n = typeof v === 'string' && detectDecimal([v]) === null ? null : parseNumber(v, typeof v === 'string' ? detectDecimal([v]) ?? 'auto' : 'auto')
        if (n == null) problems.push(typeof v === 'string' && detectDecimal([v]) === null ? `${label(k)} iki türlü okunuyor: "${v}"` : `${label(k)} okunamadı: "${String(v)}"`)
        return n
      }
      const month = (k: string) => { const v = cell(k); if (v == null || String(v).trim() === '') return ''; const p = parsePeriod(v); if (!p) problems.push(`${label(k)} okunamadı: "${String(v)}"`); return p ?? '' }
      const code = text('code'), partner = partners.get(codeKey(text('partner'))), m = mats.get(codeKey(code)), id = `${codeKey(text('partner'))}|${codeKey(code)}`, name = `${code} ${m?.name ?? text('name')}`.trim()
      if (!code && !text('name')) continue
      const year = Number(text('year')) || s.company.year
      const base: Draft = { ...emptyDraft(uid(), year), partnerId: partner?.id ?? '', materialId: m?.id ?? '', label: name, partnerText: text('partner'), country: text('country'), problems, file }
      if (main === 'value') {
        const see = { seeDirect: num('seeDirect'), seeIndirect: num('seeIndirect') }, value = num('value')
        if (value == null && !problems.length) { if (!blank.has(id)) blank.set(id, name); if (see.seeDirect != null || see.seeIndirect != null) { problems.push('CBAM değerleri var, karbon ayak izi boş'); out.push({ ...base, ...see }); done.add(id) } continue }
        const b = yes(text('boundary')), t = yes(text('transport')), doc = text('docType'), k = DOCS.en.findIndex(x => fold(x) === fold(doc))
        done.add(id)
        out.push({ ...base, ...see, value, per: text('per') || `kg CO2e / ${m?.unit ?? text('unit')}`, boundary: b == null ? '' : b ? 'kapi' : 'kismi', transport: t == null ? '' : t ? 'evet' : 'hayir', docType: k >= 0 ? DOCS.tr[k] : doc, docNo: text('docNo'), verifier: text('verifier'), from: month('from') || base.from, to: month('to'), installation: text('installation'), cn: text('cn') })
      } else {
        const inputs = ENERGY.flatMap((e): ProdInput[] => { const q = num(e.key); return q ? [{ key: e.key, name: e.tr, qty: q, unit: e.unit, factorId: e.factorId }] : [] })
        for (const i of RAWS) { const n = text(`raw${i}`), q = num(`raw${i}q`); if (n && q) inputs.push({ key: `raw${i}`, name: n, qty: q, unit: 't', factorId: guessFactor(n, 't', lib) ?? '' }); else if (n || q) problems.push(`Hammadde ${i}: ad ya da miktar eksik`) }
        const output = num('output'), grid = num('grid'), processT = num('process') ?? 0
        if (output == null && !inputs.length && !processT && !problems.length) { if (!done.has(id)) blank.set(id, name); continue }
        if (done.has(id)) continue
        done.add(id)
        out.push({ ...base, boundary: inputs.some(i => i.key.startsWith('raw')) ? 'kapi' : 'kismi', transport: 'hayir', docType: 'Üretim verisi', docNo: String(year), to: `${year}-12`, prod: { output: output ?? 0, inputs, grid, processT } })
      }
    }
  }
  if (!known) throw new Error('Bu dosya tedarikçi formu değil. Programın oluşturduğu formun doldurulmuş hâlini seçin.')
  return { drafts: out, blank: [...blank].filter(([id]) => !done.has(id)).map(([, n]) => n) }
}

/* ---------- İnternet formu ---------- */
// Sayfa alanları buradan öğrenir, cevap da Excel formunun satırlarına çevrilip aynı okumadan ve denetimden geçer
export interface WebField { key: string; label: string; type: 'num' | 'text' | 'date' | 'list'; list?: string[] }
export type WebMode = 'value' | 'prod' | 'skip'
export interface WebItem { mode: WebMode; f: Record<string, string | number> }
export interface WebAnswer { v: 1; by: string; items: WebItem[] }
export interface WebForm {
  v: 1; lang: FormLang; co: string; partner: { code: string; name: string }; year: number; note: string
  mats: { code: string; name: string; unit: string; per: string[]; country: string; /** API ile gelen kayıtta değerin yılı */ year?: number }[]
  fields: { value: WebField[]; prod: WebField[] }
  /** Düzeltme istenirken önceki cevap hazır gelir */
  prev?: WebAnswer
}
/** Programın sakladığı gönderilmiş form */
export interface SentForm { id: string; form: WebForm; created: string; expires: string; opened?: string; answered?: string; answer?: unknown; broken?: boolean; seen?: string; /** Tedarikçinin sistemi API ile gönderdi */ api?: boolean }
/** Tedarikçinin sistemine verilen API anahtarı; anahtarın kendisi işletim sisteminin anahtarlığında durur */
export interface ApiKey { id: string; form: WebForm; created: string; expires: string; used?: string; last?: string; count?: number }

const WEB = { value: VALUE, prod: PROD }, idKeys = new Set(ID.map(c => c.key))
const webFields = (cols: Col[], lang: FormLang): WebField[] => cols.filter(c => !idKeys.has(c.key)).map(c => ({ key: c.key, label: c[lang], type: c.num ? 'num' : c.date ? 'date' : c.list || c.key === 'per' ? 'list' : 'text', ...(c.list && { list: c.list[lang] }) }))
export function webForm(s: AppState, partnerId: string, materials: Material[], year: number, lang: FormLang, note = ''): WebForm {
  const p = s.partners.find(x => x.id === partnerId)!
  return {
    v: 1, lang, co: s.company.name, partner: { code: p.code, name: p.name }, year, note: note.trim().slice(0, 1000),
    mats: materials.map(m => ({ code: m.code, name: m.name, unit: m.unit, per: perOptions(m.unit), country: p.country ?? '' })),
    fields: { value: webFields(VALUE, lang), prod: webFields(PROD, lang) },
  }
}
/** Cevap dışarıdan gelir: yalnızca formda sorulan alanlar, beklenen türde ve sınırlı uzunlukta alınır */
export function cleanAnswer(form: WebForm, x: unknown): WebAnswer | null {
  const a = x as Partial<WebAnswer> | null
  if (!a || typeof a !== 'object' || !Array.isArray(a.items)) return null
  const line = (v: unknown, n = 200) => String(v ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, n)
  return { v: 1, by: typeof a.by === 'string' ? line(a.by) : '', items: form.mats.map((m, i) => {
    const it = a.items![i] as Partial<WebItem> | undefined, mode: WebMode = it?.mode === 'value' || it?.mode === 'prod' ? it.mode : 'skip', f: WebItem['f'] = {}
    if (mode !== 'skip' && it?.f && typeof it.f === 'object') for (const c of form.fields[mode]) {
      const v = Object.hasOwn(it.f, c.key) ? it.f[c.key] : undefined
      if (c.type === 'num') { if (typeof v === 'number' && Number.isFinite(v)) f[c.key] = v } else if (typeof v === 'string' && line(v)) {
        const t = line(v), list = c.key === 'per' ? m.per : c.list
        if (c.type === 'date' ? /^\d{4}-(0[1-9]|1[0-2])$/.test(t) : !list || list.includes(t)) f[c.key] = t
      }
    }
    return { mode, f }
  }) }
}
/** Cevabı taslaklara çevirir. Malzeme ve tedarikçi cevaptan değil, gönderilen formdan alınır. */
export function readAnswer(sent: SentForm, s: AppState, factors: Map<string, Factor>, uid: () => string): { drafts: Draft[]; blank: string[]; by: string } {
  const { form } = sent, a = cleanAnswer(form, sent.answer)
  if (!a) throw new Error('Bu cevap okunamadı. Tedarikçiye yeni bir form gönderin.')
  const sheet = (kind: 'value' | 'prod') => ({ columns: WEB[kind].map(c => c.tr), rows: form.mats.flatMap((m, i): RawRow[] => {
    const it = a.items[i]
    if (it.mode !== kind && !(it.mode === 'skip' && kind === 'value')) return []
    const id: Record<string, string | number> = { partner: form.partner.code, code: m.code, name: m.name, unit: m.unit, year: m.year ?? form.year }
    return [Object.fromEntries(WEB[kind].map(c => [c.tr, id[c.key] ?? it.f[c.key] ?? null])) as RawRow]
  }) })
  return { ...readForm([sheet('value'), sheet('prod')], s, factors, uid, `${form.partner.name}, ${sent.api ? 'API' : 'internet formu'}`), by: a.by }
}
export type SentState = 'bekliyor' | 'acildi' | 'geldi' | 'okunamadi' | 'bitti' | 'doldu'
export const sentState = (x: SentForm, now: number): SentState => x.broken ? 'okunamadi' : x.answered ? x.seen ? 'bitti' : 'geldi' : Date.parse(x.expires) <= now ? 'doldu' : x.opened ? 'acildi' : 'bekliyor'

/* ---------- Denetim ---------- */
/** "t CO2e / t", "kg CO₂e/kg" gibi birimi, malzemenin birimi başına kg'a çeviren çarpan */
export function footprintUnit(per: string, unit: string): number | null {
  const m = per.trim().match(/^(kg|g|t|ton|tonne)\.?\s*co.*?\/\s*(?:1\s+)?(.+)$/i)
  if (!m) return null
  const base = m[2].trim(), rate = fold(base) === fold(unit) ? 1 : convert(1, unit, base)
  return rate == null ? null : rate * ({ kg: 1, g: .001 }[m[1].toLowerCase()] ?? 1000)
}
export interface Check {
  /** kontrol: işaretlenmeden onaylanmaz */
  status: 'hazir' | 'kontrol' | 'hata' | 'ayni'
  notes: { level: 'hata' | 'uyari' | 'bilgi'; text: string }[]
  /** kg CO2e / malzeme birimi */
  co2e: number | null
  average: number | null
  parts?: { name: string; kg: number }[]
}
const n2 = (v: number) => v.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const isTR = (c: string) => /^(tr|tur|turkiye|turkey)$/.test(fold(c))

export function production(p: Production, m: Material, factors: Map<string, Factor>, gwp: GwpSet, country: string): { co2e: number | null; parts: { name: string; kg: number }[]; errors: string[] } {
  const errors: string[] = [], parts: { name: string; kg: number }[] = []
  if (!(p.output > 0)) errors.push('Üretim miktarı boş')
  for (const i of p.inputs) {
    if (i.key === 'el') {
      if (p.grid != null) { parts.push({ name: i.name, kg: i.qty * p.grid }); continue }
      if (!isTR(country)) { errors.push(country ? `${country} için elektrik faktörü gerekli` : 'Üretildiği ülke ya da elektrik faktörü gerekli'); continue }
    }
    const f = factors.get(i.factorId), r = f && convert(1, i.unit, f.unit), up = ENERGY.find(e => e.key === i.key)?.up, u = up ? factors.get(up) : undefined
    if (!f) { errors.push(`${i.name}: emisyon faktörü seçilmedi`); continue }
    if (r == null) { errors.push(`${i.name}: ${i.unit} birimi ${f.unit} birimine çevrilemiyor`); continue }
    parts.push({ name: i.name, kg: i.qty * (r * unitEmission(f, gwp).co2e + (u ? unitEmission(u, gwp).co2e : 0)) })
  }
  if (p.processT) parts.push({ name: 'Proses', kg: p.processT * 1000 })
  if (!parts.length && !errors.length) errors.push('Tüketim girilmedi')
  return { co2e: errors.length ? null : parts.reduce((a, x) => a + x.kg, 0) / p.output, parts, errors }
}

/** Ortalamanın yarısından az ya da iki katından çok olan değer gözden geçirilir */
const ODD = 2
export function checkDraft(s: AppState, factors: Map<string, Factor>, d: Draft, now: string): Check {
  const notes: Check['notes'] = [], bad = (text: string) => { notes.push({ level: 'hata', text }) }, warn = (text: string) => { notes.push({ level: 'uyari', text }) }, info = (text: string) => { notes.push({ level: 'bilgi', text }) }
  const m = s.materials.find(x => x.id === d.materialId), p = s.partners.find(x => x.id === d.partnerId)
  for (const x of d.problems) bad(x)
  if (!p) bad(d.partnerText ? `Tedarikçi ana veride yok: ${d.partnerText}` : 'Tedarikçi seçilmedi')
  if (!m) { bad(d.label ? `Malzeme ana veride yok: ${d.label}` : 'Malzeme seçilmedi'); return { status: 'hata', notes, co2e: null, average: null } }
  if (!isBought(m, factors)) bad(`Bu malzeme yakıt ya da enerji olarak Kapsam ${factors.get(m.factorId)!.scope} içinde hesaplanıyor. Tedarikçinin ayak izi yanma emisyonunun yerine geçmez.`)
  let co2e: number | null = null, parts: Check['parts']
  if (d.prod) { const r = production(d.prod, m, factors, s.company.gwp, d.country); co2e = r.co2e; parts = r.parts; r.errors.forEach(bad) }
  else if (d.value == null) { if (!d.problems.length) bad('Karbon ayak izi değeri boş') }
  else {
    const k = footprintUnit(d.per, m.unit)
    if (k == null) bad(`Değerin birimi ${m.unit} birimine çevrilemiyor: "${d.per}"`)
    else if (d.value <= 0) bad('Karbon ayak izi sıfırdan büyük olmalı')
    else co2e = +(d.value * k).toPrecision(12)
  }
  if (!/^\d{4}-\d\d$/.test(d.from)) bad('Geçerlilik başlangıcı boş')
  else if (d.to && d.to < d.from) bad('Geçerlilik bitişi başlangıçtan önce')
  const plain = resolveMaterial(m, factors), average = plain.factor ? plain.rate * unitEmission(plain.factor, s.company.gwp).co2e : null
  let check = false
  const look = (t: string) => { check = true; warn(t) }
  if (co2e != null) {
    if (average) { const x = co2e / average; if (x > ODD || x < 1 / ODD) look(x > 100 || x < .01 ? 'Ortalama değerden çok uzak, birimini denetleyin (kg ile ton karışmış olabilir)' : x > 1 ? `Ortalama değerin ${n2(x)} katı` : `Ortalama değerden %${Math.round((1 - x) * 100)} düşük`) }
    else info('Malzemenin ortalama faktörü yok, değer karşılaştırılamadı')
    if (d.boundary !== 'kapi') look(d.prod ? 'Hammadde girilmedi, değer yalnızca üretimi kapsıyor' : d.boundary ? 'Değer beşikten kapıya değil' : 'Değerin sınırı yazılmamış')
    if (!d.prod && !d.docNo.trim()) look('Belge numarası yok')
    if (d.to && d.to < now) look('Belgenin süresi dolmuş, yalnızca geçerli olduğu aylarda kullanılır')
    if (!d.prod && !d.verifier.trim()) info('Doğrulayan kuruluş yok, tedarikçinin kendi beyanı')
    if (!d.to) info('Bitiş tarihi yok, yeni belge gelene kadar geçerli')
    if (d.transport === '' && !d.prod) info('Nakliyenin dahil olup olmadığı yazılmamış')
    if (d.transport === 'evet' && transportTwice(s, factors, m.id, +d.from.slice(0, 4))) warn('Değer nakliyeyi içeriyor ve gelen nakliye ayrıca hesaplanıyor. Bu malzemenin nakliyesi iki kez sayılmasın.')
    const loose = m.partnerId === d.partnerId ? 0 : actsOf(s.activities, m.id).filter(a => a.partnerId === undefined && a.period >= d.from && (!d.to || a.period <= d.to)).length
    if (loose) info(`${loose} alım kaydında tedarikçi yazmıyor, ortalama faktörde kalır. Malzeme yalnızca bu tedarikçiden geliyorsa ana veride malzemenin tedarikçisini seçin.`)
    if (d.prod) info('Yakıtlarda üretim ve taşınma payı yalnızca doğal gaz ile motorinde var')
    const twin = valuesOf(factors, m.id).find(f => { const x = f.supplier!; return x.partnerId === d.partnerId && x.from === d.from && (x.to ?? '') === d.to && Math.abs(unitEmission(f, s.company.gwp).co2e * (materialRate(m, f) ?? 1) / co2e! - 1) < 1e-9 && x.docNo === d.docNo.trim() })
    if (twin && !notes.some(n => n.level === 'hata')) return { status: 'ayni', notes: [{ level: 'bilgi', text: 'Bu değer zaten onaylı' }], co2e, average, parts }
  }
  return { status: notes.some(n => n.level === 'hata') ? 'hata' : check ? 'kontrol' : 'hazir', notes, co2e, average, parts }
}
/** Gelen nakliye o yıl ayrıca giriliyor mu: faaliyet kaydı ya da malzemeyi kullanan üründe taşıma kalemi */
const transportTwice = (s: AppState, factors: Map<string, Factor>, materialId: string, year: number) =>
  s.activities.some(a => a.period.startsWith(String(year)) && factors.get(a.factorId)?.s3cat === 4) || s.shipments.some(x => x.direction === 'gelen' && x.materialId === materialId && x.date.startsWith(String(year))) || s.products.some(p => p.lines.some(l => l.materialId === materialId) && p.lines.some(l => l.stage === 'tasima'))

/* ---------- Onay ---------- */
const GROUP = 'Tedarikçi değerleri'
const catOf = (m: Material, factors: Map<string, Factor>) => { const f = factors.get(m.factorId); return f?.scope === 3 && f.s3cat && S3_CATEGORIES[f.s3cat] ? f.s3cat : 1 }
const amount = (q: number, u: string) => `${q.toLocaleString(loc(), { maximumFractionDigits: 3 })} ${u}`

function toFactor(s: AppState, factors: Map<string, Factor>, d: Draft, co2e: number, id: string, at: string): Factor {
  const m = s.materials.find(x => x.id === d.materialId)!, p = s.partners.find(x => x.id === d.partnerId)!, t = (v: string) => v.trim() || undefined
  const calc = d.prod && [`${amount(d.prod.output, m.unit)} üretim`, ...d.prod.inputs.map(i => `${i.name} ${amount(i.qty, i.unit)}`), ...(d.prod.processT ? [`proses ${amount(d.prod.processT, 't CO₂')}`] : []), ...(d.prod.grid != null ? [`elektrik ${d.prod.grid.toLocaleString(loc(), { maximumFractionDigits: 4 })} kg CO₂e/kWh`] : [])].join(', ')
  return {
    id, name: `${m.name}, ${p.name}`, group: GROUP, scope: 3, s3cat: catOf(m, factors), unit: m.unit, basis: { kind: 'direct', co2e }, year: +d.from.slice(0, 4), verification: 'tedarikci',
    source: d.prod ? `${p.name} ${d.docNo.trim()} üretim verisinden hesap` : [[d.docType.trim() || 'Tedarikçi beyanı', d.docNo.trim()].filter(Boolean).join(' '), t(d.verifier)].filter(Boolean).join(', '),
    supplier: { materialId: m.id, partnerId: p.id, from: d.from, ...(d.to && { to: d.to }), method: d.prod ? 'hesap' : 'beyan', boundary: d.boundary === 'kapi' ? 'kapi' : 'kismi', ...(d.transport && { transport: d.transport === 'evet' }), docType: d.docType.trim(), docNo: d.docNo.trim(), verifier: t(d.verifier), country: t(d.country), installation: t(d.installation), cn: t(d.cn), ...(d.seeDirect != null && { seeDirect: d.seeDirect }), ...(d.seeIndirect != null && { seeIndirect: d.seeIndirect }), calc: calc || undefined, file: d.file, approvedAt: at },
  }
}
const withFactors = (factors: Map<string, Factor>, add: Factor[], drop?: string) => { const m = new Map(factors); if (drop) m.delete(drop); for (const f of add) m.set(f.id, f); return m }
const unknown = (a: Activity) => a.partnerId === '' ? null : a.partnerId
/** Kaydı yeni faktöre taşır; miktar eski faktörün birimindedir */
const move = (a: Activity, m: Material, from: Factor | undefined, to: Factor): Activity | null => {
  const x = from && materialRate(m, from), y = materialRate(m, to)
  return x && y ? { ...a, factorId: to.id, quantity: x === y ? a.quantity : +(a.quantity / x * y).toPrecision(12), partnerId: to.supplier?.partnerId ?? a.partnerId } : null
}

/** Değerleri ekler ve geçerli oldukları aylardaki alım kayıtlarını bu değerlere bağlar. Geçerlilikten önceki aylar değişmez. */
export function approve(s: AppState, factors: Map<string, Factor>, list: { draft: Draft; co2e: number }[], uid: () => string, at: string): AppState {
  const add = list.map(x => toFactor(s, factors, x.draft, x.co2e, uid(), at)), all = withFactors(factors, add), fresh = new Set(add.map(f => f.id)), touched = new Set(add.map(f => f.supplier!.materialId))
  const mats = new Map(s.materials.map(m => [m.id, m]))
  return {
    ...s, customFactors: [...s.customFactors, ...add],
    activities: s.activities.map(a => {
      if (!a.materialId || !touched.has(a.materialId)) return a
      const m = mats.get(a.materialId)!, to = resolvePurchase(m, unknown(a), a.period, all).factor
      return to && fresh.has(to.id) ? move(a, m, factors.get(a.factorId), to) ?? a : a
    }),
  }
}
/** Ortalama faktörle duran ama artık onaylı tedarikçi değeri bulunan kayıtlar (malzemenin tedarikçisi sonradan seçildiyse) */
export function relink(s: AppState, factors: Map<string, Factor>): { state: AppState; count: number } {
  const mats = new Map(s.materials.filter(m => valuesOf(factors, m.id).length).map(m => [m.id, m]))
  let count = 0
  if (!mats.size) return { state: s, count }
  const activities = s.activities.map(a => {
    const m = a.materialId ? mats.get(a.materialId) : undefined
    if (!m || factors.get(a.factorId)?.supplier) return a
    const to = resolvePurchase(m, unknown(a), a.period, factors).factor, n = to?.supplier ? move(a, m, factors.get(a.factorId), to) : null
    if (n) count++
    return n ?? a
  })
  return { state: count ? { ...s, activities } : s, count }
}
/** Onaylı değeri kaldırır; onu kullanan kayıtlar sıradaki geçerli değere ya da ortalamaya döner. Dönecek değer yoksa null. */
export function withdraw(s: AppState, factors: Map<string, Factor>, id: string): AppState | null {
  const all = withFactors(factors, [], id), mats = new Map(s.materials.map(m => [m.id, m])), out: Activity[] = []
  for (const a of s.activities) {
    if (a.factorId !== id) { out.push(a); continue }
    const m = a.materialId ? mats.get(a.materialId) : undefined, to = m && resolvePurchase(m, unknown(a), a.period, all).factor, n = m && to && move(a, m, factors.get(id), to)
    if (!n) return null
    out.push(n)
  }
  return { ...s, customFactors: s.customFactors.filter(f => f.id !== id), activities: out }
}
/** İki durum arasında faktörü değişen kayıtların sayısı ve emisyonu, kg */
export function effect(a: AppState, b: AppState, fa: Map<string, Factor>, fb: Map<string, Factor>): { count: number; before: number; after: number } {
  const old = new Map(a.activities.map(x => [x.id, x])), kg = (x: Activity, f: Map<string, Factor>) => { const y = f.get(x.factorId); return y ? x.quantity * unitEmission(y, a.company.gwp).co2e : 0 }, out = { count: 0, before: 0, after: 0 }
  if (a.activities === b.activities) return out
  for (const x of b.activities) { const o = old.get(x.id); if (o && o.factorId !== x.factorId) { out.count++; out.before += kg(o, fa); out.after += kg(x, fb) } }
  return out
}
