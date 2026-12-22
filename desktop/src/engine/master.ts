import { fold, parseNumber, detectDecimal, type RawRow } from './importer'
import { convert, normUnit } from './units'
import type { AppState, Factor, Material, StageLine } from './types'

export type MasterKind = 'tesis' | 'urun' | 'malzeme' | 'sayac' | 'ekipman' | 'tedarikci'
export type ListKey = 'sites' | 'products' | 'materials' | 'meters' | 'assets' | 'partners'
export type Rec = { id: string } & Record<string, unknown>
export interface MasterField {
  key: string; label: string
  type: 'metin' | 'sayi' | 'birim' | 'tesis' | 'faktor' | 'tedarikci' | 'tur'
  required?: boolean
  hint?: string
  suffix?: string
  /** Listede gösterilmez, yalnızca formda ve Excel'de */
  detail?: boolean
  /** Sütun başlığı tahmini; SAP alan adları dahil */
  guess: string[]
}
export interface MasterDef { list: ListKey; title: string; one: string; sub: string; code: string; fields: MasterField[]; blank: Record<string, unknown> }

export const ASSET_KINDS = { hat: 'Üretim adımı', altyapi: 'Altyapı' } as const

export const MASTER: Record<MasterKind, MasterDef> = {
  tesis: {
    list: 'sites', title: 'Tesisler', one: 'Tesis', code: 'code', sub: 'Koda SAP üretim yeri kodunu yazarsanız aktarımlar kendiliğinden eşlenir.',
    blank: { code: '', name: '', city: '', country: 'Türkiye', share: 100 },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['werks', 'plant', 'uretim yeri', 'tesis kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name1', 'name', 'tesis adi', 'tesis', 'tanim'] },
      { key: 'address', label: 'Adres', type: 'metin', detail: true, guess: ['stras', 'address'] }, { key: 'city', label: 'Şehir', type: 'metin', guess: ['ort01', 'city', 'il'] }, { key: 'country', label: 'Ülke', type: 'metin', guess: ['land1', 'country'] },
      { key: 'unlocode', label: 'UN/LOCODE', type: 'metin', detail: true, hint: 'CBAM için', guess: ['locode'] }, { key: 'lat', label: 'Enlem', type: 'metin', detail: true, guess: ['latitude', 'lat'] }, { key: 'lon', label: 'Boylam', type: 'metin', detail: true, guess: ['longitude', 'lon'] },
      { key: 'share', label: 'Pay', type: 'sayi', suffix: '%', hint: 'Sahiplik payı. Toplamları etkiler.', guess: ['share', 'sahiplik'] },
    ],
  },
  urun: {
    list: 'products', title: 'Ürünler', one: 'Ürün', code: 'sku', sub: 'Üretip sattığınız mallar. Ayak izi, "Ürün ayak izi" ekranında hesaplanır.',
    blank: { sku: '', name: '', unit: 'adet', massKg: 1, siteId: '', cn: '', production: {}, lines: [] },
    fields: [
      { key: 'sku', label: 'Ürün kodu', type: 'metin', required: true, guess: ['matnr', 'sku', 'material', 'malzeme', 'malzeme no', 'kod', 'stok kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['maktx', 'name', 'urun adi', 'tanim', 'description', 'malzeme tanimi'] },
      { key: 'unit', label: 'Birim', type: 'birim', guess: ['meins', 'unit', 'uom', 'temel olcu birimi'] }, { key: 'massKg', label: 'Birim kütlesi', type: 'sayi', suffix: 'kg', hint: 'Akıştaki emisyon ürünlere kütle oranında bölünür', guess: ['ntgew', 'net agirlik', 'mass', 'kutle'] },
      { key: 'siteId', label: 'Tesis', type: 'tesis', required: true, guess: ['werks', 'plant', 'uretim yeri'] }, { key: 'cn', label: 'CN kodu', type: 'metin', hint: 'CBAM için', guess: ['stawn', 'gtip', 'cn code', 'commodity code'] },
    ],
  },
  malzeme: {
    list: 'materials', title: 'Malzemeler', one: 'Malzeme', code: 'code', sub: 'Satın alınan hammadde, yardımcı malzeme, yakıt ve ambalaj. Her birine bir emisyon faktörü bağlanır.',
    blank: { code: '', name: '', unit: 'kg', factorId: '', perUnit: null, partnerId: '' },
    fields: [
      { key: 'code', label: 'Malzeme kodu', type: 'metin', required: true, guess: ['matnr', 'material', 'malzeme', 'malzeme no', 'kod', 'stok kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['maktx', 'name', 'malzeme adi', 'tanim', 'description', 'malzeme tanimi'] },
      { key: 'unit', label: 'Birim', type: 'birim', required: true, guess: ['meins', 'unit', 'uom', 'temel olcu birimi'] }, { key: 'factorId', label: 'Emisyon faktörü', type: 'faktor', guess: ['faktor', 'factor'] },
      { key: 'perUnit', label: 'Birim dönüşümü', type: 'sayi', detail: true, guess: ['donusum'] }, { key: 'partnerId', label: 'Tedarikçi', type: 'tedarikci', guess: ['lifnr', 'satici', 'supplier', 'vendor'] },
    ],
  },
  sayac: {
    list: 'meters', title: 'Sayaçlar', one: 'Sayaç', code: 'tag', sub: "Etiket, MII'deki ya da Excel'deki etiketle birebir aynı olmalı.",
    blank: { tag: '', name: '', siteId: '', medium: '', unit: 'kWh' },
    fields: [
      { key: 'tag', label: 'Etiket', type: 'metin', required: true, guess: ['tag', 'tagname', 'sayac', 'sayac etiketi', 'meter', 'equnr'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name', 'sayac adi', 'tanim', 'description', 'eqktx'] },
      { key: 'siteId', label: 'Tesis', type: 'tesis', required: true, guess: ['werks', 'plant', 'uretim yeri', 'swerk'] }, { key: 'medium', label: 'Ölçülen', type: 'metin', hint: 'Doğal gaz, elektrik, basınçlı hava', guess: ['enerji', 'medium', 'enerji turu'] },
      { key: 'unit', label: 'Birim', type: 'birim', required: true, guess: ['unit', 'uom', 'meins', 'msehi'] },
    ],
  },
  ekipman: {
    list: 'assets', title: 'Ekipman', one: 'Ekipman', code: 'code', sub: "Fırın, pres, kompresör gibi iş merkezleri. Enerji akışında adım olarak seçilir.",
    blank: { code: '', name: '', siteId: '', kind: 'hat' },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['arbpl', 'equnr', 'is yeri', 'is merkezi', 'work center', 'equipment', 'ekipman'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name', 'ktext', 'eqktx', 'ekipman adi', 'tanim', 'description'] },
      { key: 'siteId', label: 'Tesis', type: 'tesis', required: true, guess: ['werks', 'plant', 'uretim yeri', 'swerk'] }, { key: 'kind', label: 'Tür', type: 'tur', guess: ['type', 'kind'] },
    ],
  },
  tedarikci: {
    list: 'partners', title: 'Tedarikçiler', one: 'Tedarikçi', code: 'code', sub: 'Malzemelerin nereden geldiği. Tedarikçiden faktör aldıysanız "Emisyon faktörleri"ne ekleyip malzemeye bağlayın.',
    blank: { code: '', name: '', country: '', contact: '' },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['lifnr', 'partner', 'vendor', 'supplier', 'satici', 'satici no'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name1', 'name', 'unvan', 'tedarikci', 'satici adi'] },
      { key: 'country', label: 'Ülke', type: 'metin', guess: ['land1', 'country'] }, { key: 'contact', label: 'İletişim', type: 'metin', guess: ['smtp_addr', 'email', 'e-posta', 'contact'] },
    ],
  },
}
export const KINDS = Object.keys(MASTER) as MasterKind[]
export const records = (s: AppState, k: MasterKind) => s[MASTER[k].list] as unknown as Rec[]

/** SAP kodlarındaki baştaki sıfırlar Excel'de düşebilir. Sayaç etiketi ise okumalarla birebir karşılaştırılır. */
export const codeKey = (v: unknown) => { const t = fold(String(v ?? '')); return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t }
const keyOf = (k: MasterKind, v: unknown) => k === 'sayac' ? String(v ?? '').trim() : codeKey(v)
export const findByCode = (s: AppState, k: MasterKind, code: unknown) => { const c = keyOf(k, code); return c ? records(s, k).find(r => keyOf(k, r[MASTER[k].code]) === c) : undefined }

/* ---------- Malzeme → faktör ---------- */
/** Bir malzeme biriminin kaç faktör birimi ettiği */
export const materialRate = (m: Pick<Material, 'unit' | 'perUnit'>, f: Factor): number | null => convert(1, m.unit, f.unit) ?? (m.perUnit && m.perUnit > 0 ? m.perUnit : null)

export type Resolved = { factor: Factor; rate: number; unit: string; material?: Material; error?: undefined } | { error: string; unit?: string; material?: Material; factor?: undefined; rate?: undefined }
export function resolveMaterial(m: Material, factors: Map<string, Factor>): Resolved {
  const factor = factors.get(m.factorId)
  if (!factor) return { error: `${m.name}: malzemenin emisyon faktörü seçilmedi.`, unit: m.unit, material: m }
  const rate = materialRate(m, factor)
  return rate == null ? { error: `${m.name}: ${m.unit} birimi ${factor.unit} birimine çevrilemiyor, malzemeye birim dönüşümü girin.`, unit: m.unit, material: m } : { factor, rate, unit: m.unit, material: m }
}
export function resolveLine(s: Pick<AppState, 'materials'>, factors: Map<string, Factor>, l: StageLine): Resolved {
  if (l.materialId) {
    const m = s.materials.find(x => x.id === l.materialId)
    return m ? resolveMaterial(m, factors) : { error: `${l.name || 'Adsız satır'}: malzeme ana veride yok.` }
  }
  const factor = factors.get(l.factorId)
  return factor ? { factor, rate: 1, unit: factor.unit } : { error: `${l.name || 'Adsız satır'}: emisyon faktörü seçilmedi.` }
}
/** Eşlemede ve seçim listelerinde malzemeyi faktörden ayırır */
export const MAT = 'mat:'

/* ---------- Kullanım, kayıt, silme ---------- */
export function usage(s: AppState, k: MasterKind, r: Rec): string[] {
  const nodes = s.flows.flatMap(f => f.nodes), n = (c: number, t: string) => c ? [`${c} ${t}`] : []
  switch (k) {
    case 'tesis': return [...n(s.activities.filter(a => a.siteId === r.id).length, 'faaliyet kaydı'), ...n(s.products.filter(p => p.siteId === r.id).length, 'ürün'), ...n(s.flows.filter(f => f.siteId === r.id).length, 'akış'), ...n(s.meters.filter(m => m.siteId === r.id).length, 'sayaç'), ...n(s.assets.filter(a => a.siteId === r.id).length, 'ekipman'), ...(s.cbam.installationSiteId === r.id ? ['CBAM tesisi'] : [])]
    case 'urun': return [...n(nodes.filter(x => x.productIds?.includes(r.id)).length, 'üretim adımı'), ...n(s.cbam.goods.filter(g => g.productId === r.id).length, 'CBAM kaydı')]
    case 'malzeme': return [...n(s.products.filter(p => p.lines.some(l => l.materialId === r.id)).length, 'ürün'), ...n(s.activities.filter(a => a.materialId === r.id).length, 'faaliyet kaydı'), ...n(s.connections.filter(c => Object.values(c.mapping?.values.factor ?? {}).includes(MAT + r.id) || c.mapping?.fixed.factor === MAT + r.id).length, 'bağlantı')]
    case 'sayac': return [...n(nodes.filter(x => x.kind === 'sayac' && x.tag === r.tag).length, 'akış adımı'), ...n(s.readings.filter(x => x.tag === r.tag).length, 'okuma')]
    case 'ekipman': return n(nodes.filter(x => x.assetId === r.id).length, 'akış adımı')
    case 'tedarikci': return n(s.materials.filter(m => m.partnerId === r.id).length, 'malzeme')
  }
}

export function problem(s: AppState, k: MasterKind, r: Rec): string | null {
  const d = MASTER[k], miss = d.fields.find(f => f.required && !String(r[f.key] ?? '').trim())
  if (miss) return `${miss.label} boş olamaz.`
  const old = records(s, k).find(x => x.id === r.id)
  if (old && k === 'ekipman' && old.kind !== r.kind && usage(s, k, old).length) return 'Akışta kullanılan ekipmanın türü değişmez.'
  if (old && k === 'sayac' && old.tag !== r.tag && usage(s, k, old).length) return 'Okuması ya da akışı olan sayacın etiketi değişmez.'
  const other = findByCode(s, k, r[d.code])
  if (other && other.id !== r.id) return `"${String(r[d.code])}" kodu zaten kullanılıyor: ${String(other.name)}`
  return null
}

/** Kaydeder ve adı, birimi değişen kaydı kullanan akış adımlarını günceller. */
export function saveRecord(s: AppState, k: MasterKind, r: Rec): AppState {
  const list = MASTER[k].list, old = records(s, k).find(x => x.id === r.id)
  const next = { ...s, [list]: old ? records(s, k).map(x => x.id === r.id ? r : x) : [...records(s, k), r] } as AppState
  if (k !== 'sayac' && k !== 'ekipman') return next
  const hit = (n: AppState['flows'][0]['nodes'][0]) => k === 'sayac' ? n.kind === 'sayac' && n.tag === r.tag : n.assetId === r.id
  if (!next.flows.some(f => f.nodes.some(hit))) return next
  // Yeni kaydedilen sayaçta tuvaldeki ad korunur, yalnızca birim ana veriden gelir
  return { ...next, flows: next.flows.map(f => f.nodes.some(hit) ? { ...f, nodes: f.nodes.map(n => hit(n) ? { ...n, ...(k === 'ekipman' || old && old.name !== r.name ? { name: String(r.name) } : {}), ...(k === 'sayac' ? { unit: String(r.unit) } : {}) } : n) } : f) }
}
export const removeRecord = (s: AppState, k: MasterKind, id: string): AppState => ({ ...s, [MASTER[k].list]: records(s, k).filter(x => x.id !== id) }) as AppState

/** Okumalarda ya da akışlarda geçen ama ana veride olmayan etiketler */
export function unregisteredMeters(s: AppState): Rec[] {
  const known = new Set(s.meters.map(m => m.tag)), out = new Map<string, Rec>()
  for (const f of s.flows) for (const n of f.nodes) if (n.kind === 'sayac' && n.tag && !known.has(n.tag) && !out.has(n.tag)) out.set(n.tag, { id: '', tag: n.tag, name: n.name || n.tag, siteId: f.siteId, medium: '', unit: n.unit ?? 'kWh', sure: true })
  for (const r of s.readings) if (!known.has(r.tag) && !out.has(r.tag)) out.set(r.tag, { id: '', tag: r.tag, name: r.tag, siteId: s.sites.length === 1 ? s.sites[0].id : '', medium: '', unit: '', sure: false })
  return [...out.values()]
}

/* ---------- Excel ---------- */
const BLANKS = ['', '-', 'yok']
export const cellOut = (s: AppState, factors: Map<string, Factor>, f: MasterField, r: Rec): string | number => {
  const v = r[f.key]
  if (v == null || v === '') return ''
  if (f.type === 'sayi') return v as number
  if (f.type === 'tesis') return s.sites.find(x => x.id === v)?.code ?? ''
  if (f.type === 'tedarikci') return s.partners.find(x => x.id === v)?.code ?? ''
  if (f.type === 'faktor') return factors.get(String(v))?.name ?? ''
  if (f.type === 'tur') return ASSET_KINDS[v as 'hat'] ?? ''
  return String(v)
}
export function guessColumns(k: MasterKind, columns: string[]): Record<string, string> {
  const out: Record<string, string> = {}, used = new Set<string>(), cols = columns.map(c => [c, fold(c)] as const)
  const tests = [(f: MasterField, c: string) => fold(f.label) === c, (f: MasterField, c: string) => f.guess.includes(c), (f: MasterField, c: string) => f.guess.some(g => g.length > 3 && c.includes(g))]
  for (const t of tests) for (const f of MASTER[k].fields) if (!out[f.key]) { const h = cols.find(([c, x]) => !used.has(c) && t(f, x)); if (h) { out[f.key] = h[0]; used.add(h[0]) } }
  return out
}
export interface MasterRow { row: number; status: 'yeni' | 'guncel' | 'ayni' | 'hata'; code: string; name: string; message?: string; rec?: Rec }
/** Kod eşleşirse günceller, yoksa ekler. Boş hücre var olan değeri silmez. */
export function planMaster(s: AppState, factors: Map<string, Factor>, k: MasterKind, rows: RawRow[], cols: Record<string, string>): MasterRow[] {
  const d = MASTER[k], seen = new Set<string>()
  const dec = Object.fromEntries(d.fields.filter(f => f.type === 'sayi' && cols[f.key]).map(f => [f.key, detectDecimal(rows.map(r => r[cols[f.key]]))]))
  return rows.map((raw, i): MasterRow => {
    const cell = (key: string) => cols[key] ? String(raw[cols[key]] ?? '').trim() : ''
    const base = { row: i + 1, code: cell(d.code), name: cell('name') }, bad = (message: string): MasterRow => ({ ...base, status: 'hata', message })
    if (!base.code) return bad('Kod boş')
    const id = keyOf(k, base.code)
    if (seen.has(id)) return bad('Aynı kod dosyada ikinci kez geçiyor')
    seen.add(id)
    const old = findByCode(s, k, base.code), rec: Rec = old ? { ...old } : { ...structuredClone(d.blank), id: '' }
    let mass = !!old
    for (const f of d.fields) {
      const t = cell(f.key)
      if (f.key === d.code) { if (!old) rec[f.key] = ['malzeme', 'urun', 'tedarikci'].includes(k) && /^0+\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t; continue }
      if (BLANKS.includes(fold(t))) continue
      if (f.type === 'metin') rec[f.key] = t
      else if (f.type === 'birim') { const u = normUnit(t); if (!u) return bad(`Birim tanınmadı: "${t}"`); rec[f.key] = u }
      else if (f.type === 'sayi') {
        const v = raw[cols[f.key]], n = dec[f.key] === null && typeof v === 'string' && /[.,]/.test(v) ? NaN : parseNumber(v, dec[f.key] ?? 'auto')
        if (n == null) return bad(`${f.label} okunamadı: "${t}"`)
        if (Number.isNaN(n)) return bad(`${f.label}: "${t}" iki türlü okunabiliyor. Sütunu Excel'de sayı olarak biçimlendirin`)
        if (n < 0 || (f.key === 'share' && n > 100)) return bad(`${f.label} geçersiz: ${t}`)
        rec[f.key] = n; if (f.key === 'massKg') mass = true
      } else if (f.type === 'tur') { const x = fold(t); if (/altyapi|kazan|kompresor|sogutma|utility/.test(x)) rec[f.key] = 'altyapi'; else if (/uretim|hat|line|production/.test(x)) rec[f.key] = 'hat'; else return bad(`Tür "Üretim adımı" ya da "Altyapı" olmalı: "${t}"`) }
      else if (f.type === 'faktor') { const x = fold(t), h = [...factors.values()].filter(o => fold(o.name) === x); if (h.length !== 1) return bad(h.length ? `"${t}" adında birden çok faktör var` : `Emisyon faktörü bulunamadı: "${t}"`); rec[f.key] = h[0].id }
      else { const kind = f.type === 'tesis' ? 'tesis' : 'tedarikci', byName = records(s, kind).filter(x => fold(String(x.name)) === fold(t)), h = findByCode(s, kind, t) ?? (byName.length === 1 ? byName[0] : undefined); if (!h) return bad(`${f.label} ana veride yok: "${t}"`); rec[f.key] = h.id }
    }
    if (k === 'urun' && !mass) { const kg = convert(1, String(rec.unit), 'kg'); if (kg == null) return bad('Birim kütlesi (kg) gerekli'); rec.massKg = kg }
    if ('siteId' in rec && !rec.siteId && s.sites.length === 1) rec.siteId = s.sites[0].id
    const p = problem(s, k, rec)
    if (p) return bad(p)
    return { ...base, name: String(rec.name), rec, status: !old ? 'yeni' : d.fields.every(f => (old[f.key] ?? '') === (rec[f.key] ?? '')) ? 'ayni' : 'guncel' }
  })
}
export const applyMaster = (s: AppState, k: MasterKind, plan: MasterRow[], uid: () => string): AppState =>
  plan.filter(p => p.status === 'yeni' || p.status === 'guncel').reduce((a, p) => saveRecord(a, k, { ...p.rec!, id: p.rec!.id || uid() }), s)
