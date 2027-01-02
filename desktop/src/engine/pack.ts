import { en } from '../dil/cevir'
import { S3_CATEGORIES, unitEmission } from './calc'
import { detectDecimal, fold, parseNumber, type RawRow } from './importer'
import { codeKey, MAT, materialRate } from './master'
import { convert, normUnit } from './units'
import type { AppState, Factor, FactorPack, GwpSet, Material, Scope } from './types'

/* ---------- Paket dosyasını okuma ---------- */
export type PackField = 'code' | 'name' | 'name2' | 'name3' | 'name4' | 'unit' | 'value' | 'gas' | 'scope' | 's3cat' | 'group' | 'gj' | 'source' | 'year'
export const PACK_FIELDS: { key: PackField; label: string; required?: boolean; hint?: string; guess: string[] }[] = [
  { key: 'code', label: 'Faktör kodu', hint: 'Yeni sürüm bu kodla eşlenir. Yoksa ad ve birim kullanılır.', guess: ['kod', 'faktor kodu', 'code', 'id', 'uuid', 'factor id', 'activity id'] },
  { key: 'name', label: 'Ad', required: true, guess: ['ad', 'faktor', 'faktor adi', 'emisyon faktoru', 'name', 'factor name', 'activity name', 'aktivite', 'malzeme', 'level 2'] },
  { key: 'name2', label: 'Ada eklenecek 1', guess: ['level 3'] }, { key: 'name3', label: 'Ada eklenecek 2', guess: ['level 4'] }, { key: 'name4', label: 'Ada eklenecek 3', guess: ['column text'] },
  { key: 'value', label: 'Faktör değeri', required: true, guess: ['deger', 'faktor degeri', 'kg co2e', 'kgco2e', 'co2e', 'value', 'factor', 'emission factor', 'gwp'] },
  { key: 'unit', label: 'Birim', required: true, hint: 'kg, ton, kWh ya da kg CO₂e/kWh', guess: ['birim', 'unit', 'uom', 'activity unit', 'declared unit'] },
  { key: 'gas', label: 'Gaz türü', hint: 'Seçilirse yalnızca toplam CO₂e satırları alınır', guess: ['ghg/unit', 'ghg', 'gaz', 'gas'] },
  { key: 'scope', label: 'Kapsam', guess: ['kapsam', 'scope'] },
  { key: 's3cat', label: 'Kapsam 3 kategorisi', hint: 'Yoksa grup adından tahmin edilir', guess: ['kategori', 'kapsam 3 kategorisi', 'scope 3 category'] },
  { key: 'group', label: 'Grup', guess: ['grup', 'group', 'level 1', 'sektor', 'sector'] },
  { key: 'gj', label: 'Enerji içeriği, GJ/birim', hint: 'Yakıtlarda GRI enerji toplamı için', guess: ['gj', 'enerji icerigi', 'isil deger', 'ncv'] },
  { key: 'source', label: 'Kaynak', hint: 'Yoksa paketin kaynağı yazılır', guess: ['kaynak', 'source', 'dataset'] },
  { key: 'year', label: 'Yıl', hint: 'Yoksa paketin yılı yazılır', guess: ['yil', 'year', 'valid from'] },
]
export type PackCols = Partial<Record<PackField, string>>

export function guessPackColumns(columns: string[]): PackCols {
  const out: PackCols = {}, used = new Set<string>(), cols = columns.map(c => [c, fold(c).replace(/\s+/g, ' ')] as const)
  const take = (k: PackField, hit?: readonly [string, string]) => { if (hit) { out[k] = hit[0]; used.add(hit[0]) } }
  const tests: ((f: typeof PACK_FIELDS[0], c: string) => boolean)[] = [(f, c) => fold(f.label) === c || fold(en(f.label)) === c, (f, c) => f.guess.includes(c)]
  for (const t of tests) for (const f of PACK_FIELDS) if (!out[f.key]) take(f.key, cols.find(([c, x]) => !used.has(c) && t(f, x)))
  if (!out.value) take('value', cols.find(([c, x]) => !used.has(c) && /co2|conversion factor|emisyon fakt|emission factor/.test(x)))
  return out
}
/** Dosyadaki faktör sayfası: zorunlu alanların en çoğu bulunan sayfa */
export const packScore = (columns: string[]) => { const g = guessPackColumns(columns); return PACK_FIELDS.filter(f => g[f.key]).length + PACK_FIELDS.filter(f => f.required && g[f.key]).length * 10 }

export interface PackOptions { source: string; year: number; scope: Scope; s3cat: number; mass: 'kg' | 't' | 'g' }
export interface PackRow { row: number; status: 'yeni' | 'guncel' | 'ayni' | 'atla' | 'hata'; name: string; group: string; message?: string; factor?: Factor; old?: Factor; /** Kapsam 3 kategorisi varsayılandan geldi */ loose?: boolean }

const MASS = { kg: 1, t: 1000, g: 0.001 } as const
const CAT: [RegExp, number][] = [[/hotel|otel|travel|is seyahat/, 6], [/freight|tasima|nakliye|lojistik/, 4], [/^wtt|yukari yonlu|transmission|t&d|iletim kayb/, 3], [/homework|employee commut|ise gidis|servis/, 7], [/omur sonu|end.of.life/, 12], [/waste|water treatment|atik/, 5], [/managed assets|kiralanan/, 8], [/material|malzeme|hammadde|water supply|purchased goods/, 1]]
const catOf = (group: string) => CAT.find(([r]) => r.test(fold(group)))?.[1]

/** "kg CO2e/kWh" → 1 ve kWh; "kWh (Net CV)" → kWh ve ada eklenecek "Net CV" */
export function parseUnit(raw: string): { unit: string; mass?: 'kg' | 't' | 'g'; extra: string } | null {
  let t = raw.trim().replace(/\s+/g, ' '), mass: 'kg' | 't' | 'g' | undefined
  const per = t.match(/^(kg|g|t|ton|tonnes?)?\s*-?\s*CO[2₂]\s*-?\s*(?:e|eq|eş)?\.?\s*(?:\/|per)\s*(.+)$/i)
  if (per) { const m = (per[1] ?? 'kg').toLowerCase(); mass = m === 'kg' || m === 'g' ? m : 't'; t = per[2] }
  if (!t) return null
  const whole = normUnit(t)
  if (whole) return { unit: whole, mass, extra: '' }
  const p = t.match(/^(.+?)\s*\((.+)\)$/), base = p && normUnit(p[1])
  return base ? { unit: base, mass, extra: p![2] } : { unit: t, mass, extra: '' }
}
const scopeOf = (t: string): Scope | null | undefined => { const x = fold(t); if (!x) return undefined; const m = x.match(/(?:^|scope|kapsam)\s*-?\s*([123])\b/); return m ? +m[1] as Scope : null }
const gasRow = (t: string): 'kg' | 't' | 'g' | null => { const m = fold(t).replace(/₂/g, '2').match(/^(kg|t|g|ton)?\s*co2\s*-?(?:e|eq|es)$/); return m ? m[1] === 't' || m[1] === 'ton' ? 't' : m[1] === 'g' ? 'g' : 'kg' : null }

const keyOf = (code: string, name: string, unit: string, scope: number) => code ? codeKey(code) : `${fold(name)}|${unit}|${scope}`
const sameFactor = (a: Factor, b: Factor) => (['name', 'group', 'scope', 's3cat', 'unit', 'source', 'year', 'energy', 'verification'] as const).every(k => a[k] === b[k]) && JSON.stringify(a.basis) === JSON.stringify(b.basis)

/** Dosya satırlarını faktöre çevirir. `mine` güncellenen paketin var olan faktörleridir. */
export function planPack(rows: RawRow[], cols: PackCols, opt: PackOptions, mine: Factor[] = []): PackRow[] {
  const old = new Map(mine.map(f => [keyOf(f.code ?? '', f.name, f.unit, f.scope), f])), seen = new Map<string, string>()
  const dec = Object.fromEntries((['value', 'gj'] as const).filter(k => cols[k]).map(k => [k, detectDecimal(rows.map(r => r[cols[k]!]))]))
  const number = (raw: RawRow, k: 'value' | 'gj'): number | string => {
    const v = raw[cols[k]!], t = String(v ?? '').trim()
    if (dec[k] === null && typeof v === 'string' && /[.,]/.test(v)) return `"${t}" iki türlü okunabiliyor. Sütunu Excel'de sayı olarak biçimlendirin`
    const n = parseNumber(v, dec[k] ?? 'auto')
    return n == null ? `"${t}" sayı değil` : n < 0 ? `Eksi değer alınmaz: ${t}` : n
  }
  return rows.map((raw, i): PackRow => {
    const cell = (k: PackField) => cols[k] ? String(raw[cols[k]!] ?? '').trim().replace(/\s+/g, ' ') : ''
    const base = { row: i + 1, name: [...new Set((['name', 'name2', 'name3', 'name4'] as const).map(cell).filter(Boolean))].join(', '), group: cell('group') || 'Grupsuz' }
    const skip = (message: string): PackRow => ({ ...base, status: 'atla', message }), bad = (message: string): PackRow => ({ ...base, status: 'hata', message })
    const gas = cols.gas ? gasRow(cell('gas')) : undefined
    if (gas === null) return skip('Tek gaz ya da enerji satırı')
    if (!cell('value')) return skip('Değeri boş')
    if (!base.name) return bad('Ad boş')
    const v = number(raw, 'value')
    if (typeof v === 'string') return bad(v)
    const u = parseUnit(cell('unit'))
    if (!u) return bad('Birim boş')
    const sc = scopeOf(cell('scope'))
    if (sc === null) return skip('Kapsam 1, 2 ya da 3 değil')
    const scope = sc ?? opt.scope, given = cell('s3cat').match(/^\D*(\d{1,2})\b/), guessed = given ? +given[1] : catOf(base.group)
    if (scope === 3 && guessed && !S3_CATEGORIES[guessed]) return bad(`Kapsam 3 kategorisi geçersiz: "${cell('s3cat')}"`)
    const gjCell = cell('gj') ? number(raw, 'gj') : null
    if (typeof gjCell === 'string') return bad(`Enerji içeriği: ${gjCell}`)
    const gj = scope === 3 ? undefined : gjCell ?? convert(1, u.unit, 'GJ') ?? undefined
    const year = cell('year').match(/\b(19|20)\d\d\b/)
    const name = u.extra ? `${base.name} (${u.extra})` : base.name, code = cell('code')
    const factor: Factor = {
      id: '', name, group: base.group, scope, ...(scope === 3 && { s3cat: guessed ?? opt.s3cat }), unit: u.unit,
      basis: { kind: 'direct', co2e: +(v * MASS[gas ?? u.mass ?? opt.mass]).toPrecision(12), ...(gj != null && { gj }) },
      source: cell('source') || opt.source, year: year ? +year[0] : opt.year, verification: 'paket', ...(code && { code }),
      ...(gj != null && { energy: scope === 1 ? 'fuel' as const : /buhar|isi\b|isitma|steam|heat/.test(fold(`${base.group} ${name}`)) ? 'heat' as const : 'electricity' as const }),
    }
    const key = keyOf(code, name, u.unit, scope), print = JSON.stringify(factor)
    if (seen.has(key)) return seen.get(key) === print ? skip('Aynı satır yineleniyor') : bad(code ? `"${code}" kodu farklı bilgilerle ikinci kez geçiyor` : 'Aynı ad ve birim farklı değerle ikinci kez geçiyor. Kod sütunu seçin')
    seen.set(key, print)
    const o = old.get(key)
    return { ...base, name, factor, old: o, status: !o ? 'yeni' : sameFactor(o, factor) ? 'ayni' : 'guncel', loose: scope === 3 && !guessed }
  })
}
const packWrites = (plan: PackRow[], groups?: Set<string>) => plan.filter(p => (p.status === 'yeni' || p.status === 'guncel') && (!groups || groups.has(p.group)))
export { packWrites }

/** Paketi ekler ya da günceller. Güncellemede faktörün kimliği değişmez, dosyada olmayan faktör silinmez. */
export function applyPack(s: AppState, pack: FactorPack, plan: PackRow[], uid: () => string, groups?: Set<string>): AppState {
  const w = packWrites(plan, groups), upd = new Map(w.filter(p => p.old).map(p => [p.old!.id, p.factor!]))
  return {
    ...s, packs: s.packs.some(p => p.id === pack.id) ? s.packs.map(p => p.id === pack.id ? pack : p) : [...s.packs, pack],
    customFactors: [...s.customFactors.map(f => { const n = upd.get(f.id); return n ? { ...n, id: f.id, packId: pack.id } : f }), ...w.filter(p => !p.old).map(p => ({ ...p.factor!, id: uid(), packId: pack.id }))],
  }
}

/* ---------- Kullanım ---------- */
export function usedFactors(s: AppState): Set<string> {
  const maps = [...s.mappings.map(m => m.mapping), ...s.connections.flatMap(c => c.mapping ? [c.mapping] : [])]
  return new Set([...s.materials.map(m => m.factorId), ...s.activities.map(a => a.factorId), ...s.products.flatMap(p => p.lines.map(l => l.factorId)), ...s.flows.flatMap(f => f.nodes.map(n => n.factorId ?? '')),
    ...maps.flatMap(m => [...Object.values(m.values.factor), m.fixed.factor ?? ''])].filter(x => x && !x.startsWith(MAT)))
}
export const packFactors = (s: Pick<AppState, 'customFactors'>, id: string) => s.customFactors.filter(f => f.packId === id)
export const removePack = (s: AppState, id: string): AppState => ({ ...s, packs: s.packs.filter(p => p.id !== id), customFactors: s.customFactors.filter(f => f.packId !== id) })

/* ---------- Eşleme ---------- */
export type MapView = 'malzeme' | 'urun' | 'faaliyet'
export interface MapTarget {
  key: string; code: string; name: string; sub?: string; unit: string
  factorId: string
  /** Eşlemenin değiştirebileceği kapsam; faaliyette kapsam kaymasın */
  scope?: Scope
  materialId?: string; productId?: string; lineId?: string
  /** Üründe henüz kalem yok, seçilen faktör yeni kalem açar */
  fresh?: boolean
}
export function mapTargets(s: AppState, factors: Map<string, Factor>, view: MapView, year: number): MapTarget[] {
  if (view === 'malzeme') return s.materials.map(m => ({ key: m.id, code: m.code, name: m.name, unit: m.unit, factorId: factors.has(m.factorId) ? m.factorId : '', materialId: m.id }))
  if (view === 'urun') return s.products.flatMap((p): MapTarget[] => {
    const base = { code: p.sku, productId: p.id }
    // Malzemeye bağlı kalem faktörünü malzemeden alır, orada eşlenir
    const lines = p.lines.filter(l => !l.materialId).map(l => ({ ...base, key: l.id, name: p.name, sub: l.name || 'Adsız kalem', unit: factors.get(l.factorId)?.unit ?? '', factorId: factors.has(l.factorId) ? l.factorId : '', lineId: l.id }))
    return p.lines.length || p.flowId ? lines : [{ ...base, key: p.id, name: p.name, sub: 'Hazır ürün faktörü', unit: p.unit, factorId: '', fresh: true }]
  })
  const n = new Map<string, number>()
  for (const a of s.activities) if (!a.materialId && a.period.startsWith(String(year))) n.set(a.factorId, (n.get(a.factorId) ?? 0) + 1)
  return [...n].flatMap(([id, count]) => { const f = factors.get(id); return f ? [{ key: id, code: '', name: f.name, sub: `${count} kayıt`, unit: f.unit, factorId: id, scope: f.scope }] : [] })
}

export type Reason = 'kod' | 'karsilik' | 'ad' | 'benzer'
export const REASON: Record<Reason, { label: string; sure: boolean }> = { kod: { label: 'Kod aynı', sure: true }, karsilik: { label: 'Aynı faktörün bu paketteki değeri', sure: true }, ad: { label: 'Ad aynı', sure: true }, benzer: { label: 'Benzer ad', sure: false } }
const words = (t: string) => [...new Set(fold(t).split(/[^\p{L}\d]+/u).filter(x => x.length > 2))]

/** Faktör listesini bir kez dizinler; binlerce malzemede her satır için bütün paketi taramaz. */
export function suggester(pool: Factor[], factors: Map<string, Factor>) {
  const byCode = new Map<string, Factor[]>(), byName = new Map<string, Factor[]>(), byWord = new Map<string, Factor[]>(), size = new Map<string, number>(), ids = new Set(pool.map(f => f.id))
  const put = (m: Map<string, Factor[]>, k: string, f: Factor) => { const o = m.get(k); if (o) o.push(f); else m.set(k, [f]) }
  for (const f of pool) {
    if (f.code) put(byCode, codeKey(f.code), f)
    for (const n of new Set([fold(f.name), ...(f.aliases ?? [])])) put(byName, n, f)
    const w = words(f.name); size.set(f.id, w.length); for (const x of w) put(byWord, x, f)
  }
  return (t: MapTarget): { factor: Factor; reason: Reason } | null => {
    const cur = factors.get(t.factorId), fits = (f: Factor) => !t.unit || convert(1, t.unit, f.unit) != null
    // Birimi çevrilebilen önce gelir; hâlâ birden çoksa seçim kullanıcınındır
    const one = (l: Factor[] | undefined): Factor | null => { const a = (l ?? []).filter(f => !t.scope || f.scope === t.scope), b = a.filter(fits), c = b.length ? b : a; return c.length === 1 ? c[0] : null }
    const out = (factor: Factor | null, reason: Reason) => factor && factor.id !== t.factorId ? { factor, reason } : null
    if (cur && ids.has(cur.id)) return null
    return (cur?.code ? out(one(byCode.get(codeKey(cur.code))), 'karsilik') : null) ?? (t.code && t.materialId ? out(one(byCode.get(codeKey(t.code))), 'kod') : null)
      ?? out(one(byName.get(fold(t.lineId ? t.sub! : t.name))), 'ad') ?? (cur ? out(one(byName.get(fold(cur.name))), 'karsilik') : null) ?? similar()
    function similar() {
      const w = words(t.lineId ? t.sub! : t.name), score = new Map<Factor, number>()
      // Yüzlerce faktörde geçen sözcük ("çelik", "average") ayırt etmez
      for (const x of w) { const l = byWord.get(x) ?? []; if (l.length <= 300) for (const f of l) if (!t.scope || f.scope === t.scope) score.set(f, (score.get(f) ?? 0) + 1) }
      // Yarısı yetmez: "birincil alüminyum" ile "ikincil alüminyum" bir sözcük paylaşır
      const near = [...score].filter(([, n]) => n / w.length > 0.5), ok = near.filter(([f]) => fits(f))
      const best = (ok.length ? ok : near).map(([f, n]) => [f, n / w.length + n / size.get(f.id)!] as const).sort((a, b) => b[1] - a[1])
      return best.length && (best.length === 1 || best[0][1] > best[1][1]) ? out(best[0][0], 'benzer') : null
    }
  }
}

export interface MapPick { target: MapTarget; factorId: string; perUnit?: number | null }
/** 1 hedef birimi kaç faktör birimi eder. null: kullanıcı dönüşüm girmeli ya da eşlenemez */
export function pickRate(s: AppState, factors: Map<string, Factor>, p: MapPick): number | null {
  const f = factors.get(p.factorId), t = p.target
  if (!f) return null
  if (t.materialId) { const m = s.materials.find(x => x.id === t.materialId); return m ? materialRate({ unit: m.unit, perUnit: p.perUnit ?? m.perUnit }, f) : null }
  if (t.fresh) { const x = s.products.find(o => o.id === t.productId); return convert(1, t.unit, f.unit) ?? (x?.massKg ? convert(x.massKg, 'kg', f.unit) : null) }
  return t.unit ? convert(1, t.unit, f.unit) : 1
}
/** Bir hedef birimi başına kg CO2e; önce ve sonra */
export function pickEffect(s: AppState, factors: Map<string, Factor>, p: MapPick, gwp: GwpSet): { before: number | null; after: number | null } {
  const kg = (id: string) => { const f = factors.get(id), m = p.target.materialId && s.materials.find(x => x.id === p.target.materialId); if (!f) return null; const r = m ? materialRate(m, f) : 1; return r == null ? null : r * unitEmission(f, gwp).co2e }
  const f = factors.get(p.factorId), r = pickRate(s, factors, p)
  return { before: kg(p.target.factorId), after: f && r != null ? r * unitEmission(f, gwp).co2e : null }
}

/** Seçilen eşlemeleri uygular. `year` verilirse malzemenin o yılki faaliyet kayıtları da yeni faktöre geçer. */
export function applyMapping(s: AppState, factors: Map<string, Factor>, picks: MapPick[], year: number, alsoActivities: boolean, uid: () => string): AppState {
  const ok = picks.filter(p => factors.has(p.factorId) && pickRate(s, factors, p) != null)
  const mats = new Map(ok.filter(p => p.target.materialId).map(p => [p.target.materialId!, p])), lines = new Map(ok.filter(p => p.target.lineId).map(p => [p.target.lineId!, p])), fresh = new Map(ok.filter(p => p.target.fresh).map(p => [p.target.productId!, p]))
  const acts = new Map(ok.filter(p => !p.target.materialId && !p.target.productId).map(p => [p.target.key, { to: p.factorId, rate: pickRate(s, factors, p)! }]))
  const scale = (n: number, r: number) => r === 1 ? n : +(n * r).toPrecision(12), y = String(year)
  const oldMat = new Map(s.materials.map(m => [m.id, m]))
  const materials = s.materials.map((m): Material => { const p = mats.get(m.id), f = p && factors.get(p.factorId); return f ? { ...m, factorId: f.id, perUnit: convert(1, m.unit, f.unit) != null ? null : p!.perUnit ?? m.perUnit } : m })
  const newMat = new Map(materials.map(m => [m.id, m]))
  const activities = s.activities.map(a => {
    if (!a.period.startsWith(y)) return a
    if (!a.materialId) { const x = acts.get(a.factorId); return x ? { ...a, factorId: x.to, quantity: scale(a.quantity, x.rate), ...(a.marketFactor != null && { marketFactor: a.marketFactor / x.rate }) } : a }
    // Tedarikçinin onaylı değeri ortalama faktörle ezilmez
    if (!alsoActivities || !mats.has(a.materialId) || factors.get(a.factorId)?.supplier) return a
    // Kayıttaki miktar eski faktörün birimindedir
    const from = factors.get(a.factorId), to = factors.get(newMat.get(a.materialId)!.factorId)!
    const r = from && (convert(1, from.unit, to.unit) ?? ((o, n) => o && n ? n / o : null)(materialRate(oldMat.get(a.materialId)!, from), materialRate(newMat.get(a.materialId)!, to)))
    return r ? { ...a, factorId: to.id, quantity: scale(a.quantity, r) } : a
  })
  const swap = (v: string) => acts.get(v)?.to ?? v
  // Kayıtlı aktarım eşlemesi eski faktörde kalırsa sonraki aktarım aynı tüketimi ikinci kez yazar
  const remap = <T extends { mapping?: AppState['mappings'][0]['mapping'] }>(x: T): T => !acts.size || !x.mapping ? x : { ...x, mapping: { ...x.mapping, values: { ...x.mapping.values, factor: Object.fromEntries(Object.entries(x.mapping.values.factor).map(([k, v]) => [k, swap(v)])) }, fixed: x.mapping.fixed.factor ? { ...x.mapping.fixed, factor: swap(x.mapping.fixed.factor) } : x.mapping.fixed } }
  return {
    ...s, materials, activities, mappings: s.mappings.map(remap), connections: s.connections.map(remap),
    flows: !acts.size ? s.flows : s.flows.map(f => f.year !== year ? f : { ...f, nodes: f.nodes.map(n => { const x = n.kind === 'kaynak' && n.factorId ? acts.get(n.factorId) : undefined; return x ? { ...n, factorId: x.to, ...(n.quantity != null && { quantity: scale(n.quantity, x.rate) }) } : n }) }),
    products: s.products.map(p => {
      const n = fresh.get(p.id)
      if (n) return { ...p, lines: [{ id: uid(), stage: 'hammadde' as const, name: factors.get(n.factorId)!.name, qty: scale(1, pickRate(s, factors, n)!), factorId: n.factorId }] }
      return p.lines.some(l => lines.has(l.id)) ? { ...p, lines: p.lines.map(l => { const x = lines.get(l.id); return x ? { ...l, factorId: x.factorId, qty: scale(l.qty, pickRate(s, factors, x)!) } : l }) } : p
    }),
  }
}
/** Faaliyette yeni faktör enerji içeriği taşımıyorsa GRI enerji toplamı eksilir */
export const losesEnergy = (from: Factor | undefined, to: Factor | undefined, gwp: GwpSet) => !!from?.energy && !!to && (!to.energy || !unitEmission(to, gwp).gj)
