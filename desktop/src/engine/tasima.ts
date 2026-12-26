import { VEHICLES } from '../data/araclar'
import { siteShare, unitEmission } from './calc'
import { detectDecimal, fold, parseNumber, parsePeriod, type RawRow } from './importer'
import { convert, normUnit } from './units'
import type { Activity, AppState, Carrier, DataSource, Direction, Factor, Leg, Mode, Route, Shipment, Vehicle } from './types'

export const MODES: Record<Mode, string> = { kara: 'Kara yolu', deniz: 'Deniz yolu', demir: 'Demir yolu', hava: 'Hava yolu' }
export const DIRECTIONS: Record<Direction, string> = { gelen: 'Gelen', giden: 'Giden', tesisler: 'Tesisler arası' }
export type Level = 'yakit' | 'nakliyeci' | 'ortalama'
export const LEVELS: Record<Level, string> = { yakit: 'Harcanan yakıt', nakliyeci: 'Nakliyeci değeri', ortalama: 'Araç tipi ortalaması' }
/** Sevkiyatta girilebilen yakıtlar. up: yakıtın üretimini veren faktör; bilinmiyorsa yok */
export const FUELS: { id: string; label: string; unit: string; up?: string; guess: RegExp }[] = [
  { id: 'diesel-car', label: 'Motorin', unit: 'L', up: 'wtt-diesel', guess: /motorin|mazot|dizel|diesel/ }, { id: 'petrol-car', label: 'Benzin', unit: 'L', up: 'wtt-petrol', guess: /benzin|petrol|gasoline/ },
  { id: 'lpg-car', label: 'Otogaz (LPG)', unit: 'L', guess: /lpg|otogaz/ }, { id: 'el-dist', label: 'Elektrik', unit: 'kWh', guess: /elektrik|electric/ },
]

/* ---------- Araç tipleri ---------- */
const LIBRARY = new Map(VEHICLES.map(v => [v.id, v]))
export const libraryVehicle = (id: string) => LIBRARY.get(id)
const merged = new WeakMap<Vehicle[], Vehicle[]>()
/** Hazır tipler ile kuruluşunkiler. Aynı kimlikteki kuruluş kaydı hazır olanın yerine geçer. */
export function vehiclesOf(s: Pick<AppState, 'vehicles'>): Vehicle[] {
  let r = merged.get(s.vehicles)
  if (!r) { const own = new Map(s.vehicles.map(v => [v.id, v])); merged.set(s.vehicles, r = [...VEHICLES.map(v => own.get(v.id) ?? v), ...s.vehicles.filter(v => !LIBRARY.has(v.id))]) }
  return r
}

/* ---------- Hesap ---------- */
type Cat = 4 | 9
/** Kullanıcı kapsam seçmez: gelen, tesisler arası ve bizim ödediğimiz giden 4, müşterinin ödediği giden 9 */
export const freightCategory = (x: Pick<Shipment, 'direction' | 'payer'>): Cat => x.direction === 'giden' && x.payer === 'musteri' ? 9 : 4
const made = new WeakMap<object, Partial<Record<Cat, Factor>>>()
/** Aynı kaynaktan hep aynı nesne döner; kategori özetleri ona göre toplanır */
const once = (key: object, cat: Cat, make: () => Factor) => { let m = made.get(key); if (!m) made.set(key, m = {}); return m[cat] ??= make() }
const yearIn = (t: string) => +(t.match(/\b(?:19|20)\d\d\b/)?.[0] ?? 0), STATED = {}
const factorOf = {
  vehicle: (v: Vehicle, cat: Cat) => once(v, cat, () => ({ id: `tasima-${cat}-${v.id}`, name: v.name, group: 'Taşıma', scope: 3, s3cat: cat, unit: 't.km', basis: { kind: 'direct', co2e: v.burn }, source: v.source, year: yearIn(v.source), verification: LIBRARY.get(v.id) === v ? 'veritabani' : 'kullanici' })),
  fuel: (f: Factor, cat: Cat) => once(f, cat, () => ({ id: `tasima-${cat}-${f.id}`, name: `Nakliyecinin yakıtı: ${FUELS.find(x => x.id === f.id)?.label ?? f.name}`, group: 'Taşıma', scope: 3, s3cat: cat, unit: f.unit, basis: f.basis, source: f.source, year: f.year, verification: f.verification })),
  stated: (cat: Cat) => once(STATED, cat, () => ({ id: `tasima-${cat}-beyan`, name: 'Nakliyecinin verdiği değer', group: 'Taşıma', scope: 3, s3cat: cat, unit: 'kg CO₂e', basis: { kind: 'direct', co2e: 1 }, source: 'Nakliyeci beyanı', year: 0, verification: 'tedarikci' })),
}

export interface LegResult {
  leg: Leg; route?: Route; vehicle?: Vehicle; km: number; tkm: number; level: Level
  /** Yakılan yakıtın emisyonu, kg CO2e. Konsolidasyon payı uygulanmıştır */
  kg: number
  /** Yakıtın üretimiyle birlikte (ISO 14083'ün istediği sınır); üretim değeri yoksa null */
  full: number | null
  /** Toplama giren satırın faktörü ve miktarı; kendi aracında yok */
  factor?: Factor; quantity: number
  error?: string
}
export interface ShipmentResult { legs: LegResult[]; tkm: number; category: Cat; kg: number; ownKg: number; full: number | null; error?: string }

export function freightCalculator(s: AppState, factors: Map<string, Factor>) {
  const routes = new Map(s.routes.map(r => [r.id, r])), vehicles = new Map(vehiclesOf(s).map(v => [v.id, v])), shares = new Map(s.sites.map(x => [x.id, siteShare(s, x.id)]))
  const co2 = (f: Factor) => unitEmission(f, s.company.gwp).co2e
  const legOf = (x: Shipment, leg: Leg, share: number, cat: Cat): LegResult => {
    const route = routes.get(leg.routeId), vehicle = vehicles.get(leg.vehicleId), km = leg.km ?? route?.km ?? 0, tkm = x.tons * km, base = { leg, route, vehicle, km, tkm }
    const fuel = leg.fuel && leg.fuel > 0 ? FUELS.find(f => f.id === leg.fuelId) : undefined, f = fuel && factors.get(fuel.id)
    if (fuel && f) {
      const q = convert(leg.fuel!, fuel.unit, f.unit) ?? 0, up = fuel.up ? factors.get(fuel.up) : undefined, kg = q * co2(f)
      return { ...base, level: 'yakit', kg: kg * share, full: up ? (kg + q * co2(up)) * share : fuel.id === 'el-dist' ? kg * share : null, quantity: q, factor: leg.own ? undefined : factorOf.fuel(f, cat) }
    }
    if (leg.carrierKg && leg.carrierKg > 0) {
      // Nakliyecinin değeri yakıt üretimini içeriyorsa yakma payı araç tipinin iki değerinin oranından bulunur; içermiyorsa üretim aynı oranla eklenir
      const part = vehicle?.upstream != null && vehicle.burn > 0 ? vehicle.burn / (vehicle.burn + vehicle.upstream) : null, kg = leg.carrierFull ? leg.carrierKg * (part ?? 1) : leg.carrierKg
      return { ...base, level: 'nakliyeci', kg: kg * share, full: leg.carrierFull ? leg.carrierKg * share : part == null ? null : kg / part * share, quantity: kg, factor: leg.own ? undefined : factorOf.stated(cat) }
    }
    const error = !vehicle ? 'Araç tipi seçilmedi' : !(km > 0) ? 'Mesafe yok' : !(x.tons > 0) ? 'Ağırlık yok' : undefined
    if (error) return { ...base, level: 'ortalama', kg: 0, full: 0, quantity: 0, error }
    const kg = tkm * vehicle!.burn * share
    return { ...base, level: 'ortalama', kg, full: vehicle!.upstream == null ? null : kg + tkm * vehicle!.upstream * share, quantity: tkm, factor: leg.own ? undefined : factorOf.vehicle(vehicle!, cat) }
  }
  return (x: Shipment): ShipmentResult => {
    const category = freightCategory(x), share = shares.get(x.siteId) ?? 0, legs = x.legs.map(l => legOf(x, l, share, category)), sum = (list: LegResult[]) => list.reduce((a, l) => a + l.kg, 0)
    return { legs, category, tkm: legs.reduce((a, l) => a + l.tkm, 0), kg: sum(legs.filter(l => !l.leg.own)), ownKg: sum(legs.filter(l => l.leg.own)), full: legs.some(l => l.full == null) ? null : legs.reduce((a, l) => a + l.full!, 0), error: !shares.has(x.siteId) ? 'Tesis seçilmedi' : !legs.length ? 'Ayak yok' : legs.find(l => l.error)?.error }
  }
}

/** Sevkiyatların Faaliyet verilerine ve raporlara giden satırları. Kayıt olarak saklanmaz, her hesapta sevkiyattan üretilir. */
export function shipmentEntries(s: AppState, factors: Map<string, Factor>, filter: { year?: number; siteId?: string }): { activity: Activity; factor: Factor; shipmentId: string }[] {
  if (!s.shipments.length) return []
  const calc = freightCalculator(s, factors), out: { activity: Activity; factor: Factor; shipmentId: string }[] = []
  for (const x of s.shipments) {
    if (filter.year && !x.date.startsWith(String(filter.year)) || filter.siteId && x.siteId !== filter.siteId) continue
    for (const l of calc(x).legs) if (l.factor) out.push({ factor: l.factor, shipmentId: x.id, activity: { id: `sevkiyat|${x.id}|${l.leg.id}`, siteId: x.siteId, period: x.date.slice(0, 7), factorId: l.factor.id, materialId: x.materialId, partnerId: x.partnerId, quantity: l.quantity, source: x.source, ref: x.no, note: l.route ? `Sevkiyat: ${l.route.name}` : 'Sevkiyat' } })
  }
  return out
}

/** Aynı taşımanın iki kez sayılabileceği ya da eksik kalabileceği yerler */
export function freightWarnings(s: AppState, factors: Map<string, Factor>, year: number, mobile: (f: Factor) => boolean): { text: string; page?: 'faaliyet' }[] {
  const y = String(year), list = s.shipments.filter(x => x.date.startsWith(y)), out: { text: string; page?: 'faaliyet' }[] = []
  if (!list.length) return out
  const acts = s.activities.filter(a => a.period.startsWith(y)), n = (v: number) => v.toLocaleString('tr-TR')
  const hand = acts.filter(a => { const f = factors.get(a.factorId); return f?.scope === 3 && (f.s3cat === 4 || f.s3cat === 9) }).length
  if (hand) out.push({ text: `Faaliyet verilerinde ${year} için ${n(hand)} ayrı taşıma kaydı var. Bu sevkiyatları da içeriyorlarsa silin, yoksa aynı taşıma iki kez sayılır.`, page: 'faaliyet' })
  if (list.some(x => x.legs.some(l => l.own && l.fuelId !== 'el-dist')) && !acts.some(a => { const f = factors.get(a.factorId); return f && mobile(f) })) out.push({ text: `Kendi aracınızla sevkiyat var ama ${year} için araç yakıtı kaydı yok. Kendi araçların emisyonu yakıt kaydından sayılır, yakıtı Faaliyet verilerine ekleyin.`, page: 'faaliyet' })
  const covered = new Set(acts.filter(a => a.materialId && factors.get(a.factorId)?.supplier?.transport).map(a => a.materialId)), twice = list.filter(x => x.direction === 'gelen' && x.materialId && covered.has(x.materialId))
  if (twice.length) out.push({ text: `${n(twice.length)} gelen sevkiyatın malzemesinde tedarikçinin değeri nakliyeyi zaten içeriyor (${[...new Set(twice.map(x => s.materials.find(m => m.id === x.materialId)?.name))].slice(0, 3).join(', ')}). Bu sevkiyatlar iki kez sayılıyor olabilir.` })
  return out
}

/* ---------- Kayıt ---------- */
export interface DraftLeg extends Omit<Leg, 'routeId' | 'km'> { origin: string; destination: string; km: number | null }
export interface Draft extends Omit<Shipment, 'legs'> { legs: DraftLeg[] }
export const placeKey = (origin: string, destination: string, mode: Mode) => `${fold(origin)}|${fold(destination)}|${mode}`
/** Kayıtlı mesafeler. Ters yön ayrıca kayıtlı değilse aynı mesafe önerilir. */
export function routeIndex(routes: Route[]) {
  const m = new Map<string, Route>()
  for (const r of routes) { const k = placeKey(r.origin, r.destination, r.mode); if (!m.has(k)) m.set(k, r) }
  return { exact: (o: string, d: string, mode: Mode) => m.get(placeKey(o, d, mode)), km: (o: string, d: string, mode: Mode) => (m.get(placeKey(o, d, mode)) ?? m.get(placeKey(d, o, mode)))?.km ?? null }
}
export const draftOf = (s: AppState, x: Shipment): Draft => ({ ...x, legs: x.legs.map(({ routeId, km, ...l }) => { const r = s.routes.find(r => r.id === routeId); return { ...l, origin: r?.origin ?? '', destination: r?.destination ?? '', km: km ?? r?.km ?? null } }) })
const slim = <T extends object>(o: T): T => { const r = { ...o }; for (const k of Object.keys(r) as (keyof T)[]) if (r[k] === undefined || r[k] === '') delete r[k]; return r }
/** Sevkiyatları yazar. Mesafesi ilk kez girilen güzergâh ana veriye eklenir, sonrakilerde kendiliğinden gelir. */
export function settle(s: AppState, drafts: Draft[], uid: () => string): AppState {
  const modes = new Map(vehiclesOf(s).map(v => [v.id, v.mode])), routes = [...s.routes], known = new Map<string, Route>(), codes = new Set(routes.map(r => fold(r.code)))
  for (const r of routes) { const k = placeKey(r.origin, r.destination, r.mode); if (!known.has(k)) known.set(k, r) }
  let n = 0
  const code = () => { let c; do c = `G-${String(++n).padStart(3, '0')}`; while (codes.has(fold(c))); codes.add(fold(c)); return c }
  const next = drafts.map((d): Shipment => ({ ...slim(d), id: d.id || uid(), legs: d.legs.map(({ origin, destination, km, ...l }): Leg => {
    const mode = modes.get(l.vehicleId) ?? 'kara', o = origin.trim(), t = destination.trim(), key = placeKey(o, t, mode)
    let r = known.get(key)
    if (r && !r.km && km) { r = { ...r, km }; routes[routes.findIndex(x => x.id === r!.id)] = r; known.set(key, r) }
    if (!r) { r = { id: uid(), code: code(), name: `${o} → ${t}`, origin: o, destination: t, mode, km: km ?? 0 }; routes.push(r); known.set(key, r) }
    return slim({ ...l, id: l.id || uid(), routeId: r.id, km: km == null || km === r.km ? undefined : km })
  }) }))
  const byId = new Map(next.map(x => [x.id, x])), old = new Set(s.shipments.map(x => x.id))
  return { ...s, routes: routes.length === s.routes.length && routes.every((r, i) => r === s.routes[i]) ? s.routes : routes, shipments: [...s.shipments.map(x => byId.get(x.id) ?? x), ...next.filter(x => !old.has(x.id))] }
}
export function draftProblem(d: Draft, s: AppState): string | null {
  if (!d.no.trim()) return 'Sevkiyat no boş olamaz.'
  if (s.shipments.some(x => x.id !== d.id && fold(x.no) === fold(d.no))) return `"${d.no.trim()}" numaralı sevkiyat zaten var.`
  if (!/^\d{4}-\d\d-\d\d$/.test(d.date)) return 'Tarih girin.'
  if (!s.sites.some(x => x.id === d.siteId)) return 'Tesis seçin.'
  if (!(d.tons > 0)) return 'Ağırlık girin.'
  if (!d.legs.length) return 'En az bir ayak ekleyin.'
  for (const [i, l] of d.legs.entries()) {
    const at = d.legs.length > 1 ? `${i + 1}. ayak: ` : ''
    if (!l.origin.trim() || !l.destination.trim()) return `${at}nereden ve nereye gittiğini yazın.`
    if (!l.vehicleId) return `${at}araç tipini seçin.`
    if (!(l.km! > 0) && !(l.fuel! > 0) && !(l.carrierKg! > 0)) return `${at}mesafeyi girin.`
  }
  return null
}

/* ---------- Excel ---------- */
export type ShipField = 'no' | 'date' | 'direction' | 'site' | 'party' | 'item' | 'weight' | 'unit' | 'origin' | 'destination' | 'route' | 'vehicle' | 'km' | 'carrier' | 'own' | 'payer' | 'fuelType' | 'fuel' | 'carrierKg' | 'note'
export const SHIP_FIELDS: { key: ShipField; label: string; required?: boolean; hint?: string; guess: string[] }[] = [
  { key: 'no', label: 'Sevkiyat no', required: true, guess: ['tknum', 'vbeln', 'sevkiyat', 'nakliye no', 'irsaliye no', 'irsaliye', 'teslimat', 'teslimat no', 'shipment', 'delivery'] },
  { key: 'date', label: 'Tarih', required: true, guess: ['wadat_ist', 'dtabf', 'wadat', 'sevk tarihi', 'date'] },
  { key: 'origin', label: 'Nereden', guess: ['cikis', 'cikis yeri', 'yukleme yeri', 'kalkis', 'origin', 'from'] },
  { key: 'destination', label: 'Nereye', guess: ['varis', 'varis yeri', 'bosaltma yeri', 'teslim yeri', 'destination', 'to'] },
  { key: 'route', label: 'Güzergâh kodu', hint: 'Nereden ve nereye sütunları yoksa', guess: ['route', 'guzergah'] },
  { key: 'km', label: 'Mesafe, km', hint: 'Boşsa güzergâh kaydından gelir', guess: ['mesafe', 'distz', 'km', 'distance'] },
  { key: 'vehicle', label: 'Araç tipi', guess: ['arac', 'arac tipi', 'nakliye turu', 'tasima turu', 'vsart', 'vehicle', 'transport mode'] },
  { key: 'weight', label: 'Ağırlık', required: true, guess: ['btgew', 'ntgew', 'brut agirlik', 'net agirlik', 'tonaj', 'weight'] },
  { key: 'unit', label: 'Ağırlık birimi', guess: ['gewei', 'birim', 'unit'] },
  { key: 'direction', label: 'Yön', hint: 'Boşsa çıkış ve varış yerinden bulunur', guess: ['yon', 'direction', 'giris cikis'] },
  { key: 'site', label: 'Tesis', guess: ['werks', 'tesis', 'uretim yeri', 'plant'] },
  { key: 'party', label: 'Tedarikçi / müşteri', guess: ['kunnr', 'lifnr', 'musteri', 'tedarikci', 'karsi taraf', 'customer', 'supplier'] },
  { key: 'item', label: 'Malzeme / ürün', guess: ['matnr', 'malzeme', 'urun', 'material', 'product'] },
  { key: 'carrier', label: 'Nakliyeci', guess: ['tdlnr', 'nakliyeci', 'tasiyici', 'lojistik firmasi', 'carrier'] },
  { key: 'own', label: 'Kendi aracımız', hint: 'Evet ya da hayır', guess: ['kendi aracimiz', 'ozmal'] },
  { key: 'payer', label: 'Navlunu ödeyen', hint: 'Biz, müşteri ya da teslim şekli (EXW, CIF)', guess: ['inco1', 'incoterm', 'incoterms', 'teslim sekli', 'navlun', 'navlunu odeyen'] },
  { key: 'fuelType', label: 'Yakıt türü', guess: ['yakit turu', 'yakit cinsi', 'fuel type'] },
  { key: 'fuel', label: 'Harcanan yakıt', hint: 'Litre, elektrikte kWh', guess: ['harcanan yakit', 'yakit miktari', 'yakit', 'fuel'] },
  { key: 'carrierKg', label: 'Nakliyecinin değeri, kg CO₂e', guess: ['nakliyeci emisyonu', 'nakliyecinin degeri', 'kg co2e', 'co2e'] },
  { key: 'note', label: 'Not', guess: ['aciklama', 'not', 'note'] },
]
export interface ShipMap { cols: Partial<Record<ShipField, string>>; fixed: { direction?: Direction; site?: string; unit?: string; vehicle?: string }; vehicles: Record<string, string>; km: Record<string, number> }
const plain = (c: string) => fold(c).replace(/[₀-₉]/g, d => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(d))).replace(/\(.*?\)|,.*$/g, '').replace(/\s+/g, ' ').trim()
/** "Ağırlık (kg)" ya da "Ağırlık, t" başlığındaki birim */
const headUnit = (c?: string) => { const u = c?.match(/[(,\[]\s*([^\s)\],]+)\s*[)\]]?\s*$/)?.[1]; const n = u ? normUnit(u) : null; return n && convert(1, n, 't') != null ? n : undefined }
export function guessShipColumns(columns: string[]): ShipMap['cols'] {
  const out: ShipMap['cols'] = {}, used = new Set<string>(), cols = columns.map(c => [c, plain(c)] as const)
  for (const t of [(f: typeof SHIP_FIELDS[number], c: string) => plain(f.label) === c, (f: typeof SHIP_FIELDS[number], c: string) => f.guess.includes(c), (f: typeof SHIP_FIELDS[number], c: string) => f.guess.some(g => g.length > 4 && c.includes(g))])
    for (const f of SHIP_FIELDS) if (!out[f.key]) { const h = cols.find(([c, x]) => !used.has(c) && t(f, x)); if (h) { out[f.key] = h[0]; used.add(h[0]) } }
  return out
}
const WORDS: [RegExp, string][] = [
  [/kamyonet|panelvan|\bvan\b/, 'KMT'], [/sogutuculu.*kamyon|frigo.*kamyon|kamyon.*(sogutuculu|frigo)/, 'KMY-SGK'], [/frigo|sogutuculu|reefer/, 'TIR-SGK'], [/ro-?ro/, 'GEMI-RORO'], [/dokme|bulk/, 'GEMI-DOK'], [/genel kargo/, 'GEMI-GNL'],
  [/gemi|deniz|sea|vessel|ship|konteyner/, 'GEMI-KNT'], [/tren|demir ?yol|rail/, 'TREN'], [/ucak|hava|air/, 'UCAK'], [/kirkayak|10 ?teker|kamyon.*17/, 'KMY-17P'], [/^tir\b|treyler|cekici|trailer|articulated/, 'TIR-33P'], [/kamyon|kara ?yolu|truck|road/, 'KARA'],
]
/** Dosyadaki araç adını koda, ada, sonra yaygın sözcüklere göre tanır. "Kamyon" tek başına boyutu söylemediği için kara yolu ortalaması alınır. */
export function guessVehicle(text: string, vehicles: Vehicle[]): string | undefined {
  const t = fold(text); if (!t) return undefined
  const hit = vehicles.find(v => fold(v.code) === t) ?? vehicles.find(v => fold(v.name) === t); if (hit) return hit.id
  const code = WORDS.find(([r]) => r.test(t))?.[1]; return code && vehicles.find(v => v.code === code)?.id
}
export function parseDay(v: unknown): string | null {
  const iso = (d: Date) => isNaN(+d) ? null : d.toISOString().slice(0, 10), at = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return y >= 1990 && y <= 2100 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? iso(x) : null }
  if (v instanceof Date) return iso(v)
  if (typeof v === 'number' && v > 32000 && v < 75000) return iso(new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5))
  const t = String(v ?? '').trim(); let m
  if ((m = t.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/)) || (m = t.match(/^(\d{4})(\d\d)(\d\d)$/))) return at(+m[1], +m[2], +m[3])
  if ((m = t.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})(?!\d)/))) return at(+m[3], +m[2], +m[1])
  if ((m = t.match(/^\/Date\((\d+)/))) return iso(new Date(+m[1]))
  const p = parsePeriod(v); return p && `${p}-01`
}
const direction = (t: string): Direction | null => /tesis|transfer|ic sevk|inter/.test(t) ? 'tesisler' : /gelen|giris|satin ?al|inbound|tedarik/.test(t) ? 'gelen' : /giden|cikis|satis|musteri|outbound/.test(t) ? 'giden' : null
const payer = (t: string): 'biz' | 'musteri' | null => /^(exw|fca|fas|fob)\b|musteri|alici|collect/.test(t) ? 'musteri' : /^(cfr|cif|cpt|cip|dap|dpu|dat|ddp)\b|\bbiz|satici|gonderen|prepaid/.test(t) ? 'biz' : null
const yes = (t: string): boolean | null => !t || /^(hayir|h|no|n|0|false|-)$/.test(t) ? false : /^(evet|e|yes|y|x|1|true|kendi|ozmal)\b/.test(t) ? true : null

export interface ShipItem { no: string; rows: number[]; status: 'yeni' | 'guncel' | 'ayni' | 'hata'; message?: string; draft?: Draft }
export interface ShipPlan { items: ShipItem[]; /** Dosyada geçen, karşılığı bulunamayan araç adları */ unknown: string[]; /** Mesafesi hiçbir yerde olmayan güzergâhlar */ missing: { key: string; origin: string; destination: string; mode: Mode; count: number }[]; repeated: number }
const canon = (x: Shipment | Draft, s: AppState): string => { const d = 'legs' in x && x.legs[0] && 'routeId' in x.legs[0] ? draftOf(s, x as Shipment) : x as Draft; return JSON.stringify([d.no, d.date, d.direction, d.siteId, d.partnerId ?? '', d.party ?? '', d.materialId ?? '', d.productId ?? '', d.tons, d.payer ?? '', d.note ?? '', d.legs.map(l => [fold(l.origin), fold(l.destination), l.vehicleId, l.km, l.carrierId ?? '', !!l.own, l.fuelId ?? '', l.fuel ?? 0, l.carrierKg ?? 0, !!l.carrierFull])]) }

/** Numarası aynı olan satırlar tek sevkiyattır: güzergâhı farklı satırlar ayakları, aynı olanlar kalemleri verir. Var olan numara güncellenir. */
export function planShipments(s: AppState, rows: RawRow[], m: ShipMap, source: DataSource = 'excel'): ShipPlan {
  const { cols, fixed } = m, vehicles = vehiclesOf(s), modes = new Map(vehicles.map(v => [v.id, v])), index = routeIndex(s.routes), codes = new Map(s.routes.map(r => [fold(r.code), r])), have = new Map(s.shipments.map(x => [fold(x.no), x]))
  const cell = (r: RawRow, k: ShipField) => cols[k] ? String(r[cols[k]!] ?? '').trim() : ''
  const bare = (t: string) => { const x = fold(t); return /^\d+$/.test(x) ? x.replace(/^0+(?=\d)/, '') : x }
  const finder = <T extends { id: string; name: string }>(list: T[], code: (x: T) => string) => { const a = new Map(list.map(x => [bare(code(x)), x.id])), b = new Map(list.map(x => [fold(x.name), x.id])); return (t: string) => t ? a.get(bare(t)) ?? b.get(fold(t)) : undefined }
  const site = finder(s.sites, x => x.code), partner = finder(s.partners, x => x.code), carrier = finder<Carrier>(s.carriers, x => x.code), material = finder(s.materials, x => x.code), product = finder(s.products, x => x.sku)
  const ours = (t: string) => { const x = fold(t); return !x ? undefined : site(t) ?? (x.length > 3 ? s.sites.find(y => fold(y.name).split(/[\s,]+/).includes(x))?.id : undefined) }
  const dec = Object.fromEntries((['weight', 'km', 'fuel', 'carrierKg'] as const).map(k => [k, cols[k] ? detectDecimal(rows.map(r => r[cols[k]!])) : '.'])) as Record<string, ',' | '.' | null>
  const number = (r: RawRow, k: 'weight' | 'km' | 'fuel' | 'carrierKg', label: string): number | null => {
    const v = cols[k] ? r[cols[k]!] : ''; if (v == null || String(v).trim() === '') return null
    if (dec[k] === null && typeof v === 'string' && /[.,]/.test(v)) throw `${label}: "${v}" iki türlü okunabiliyor. Sütunu Excel'de sayı olarak biçimlendirin`
    const n = parseNumber(v, dec[k] ?? 'auto'); if (n == null || n < 0) throw `${label} okunamadı: "${v}"`
    return n
  }
  const groups = new Map<string, { no: string; list: { at: number; row: RawRow }[] }>(), items: ShipItem[] = [], unknown = new Set<string>(), missing = new Map<string, ShipPlan['missing'][number]>()
  let repeated = 0
  rows.forEach((row, i) => { const no = cell(row, 'no'); if (!no) { if (Object.values(cols).some(c => c && String(row[c] ?? '').trim())) items.push({ no: '', rows: [i + 1], status: 'hata', message: 'Sevkiyat no boş' }); return } const k = fold(no); let g = groups.get(k); if (!g) groups.set(k, g = { no, list: [] }); g.list.push({ at: i + 1, row }) })
  const read = (no: string, list: { at: number; row: RawRow }[]): Draft => {
    const seen = new Set<string>(), old = have.get(fold(no)), first = list[0].row, legs = new Map<string, { leg: DraftLeg; tons: number; mode: Mode }>(), things = new Set<string>()
    for (const { row } of list) {
      const print = JSON.stringify(Object.values(cols).map(c => c && String(row[c] ?? '')))
      if (seen.has(print)) { repeated++; continue }
      seen.add(print); things.add(cell(row, 'item'))
      const w = number(row, 'weight', 'Ağırlık'); if (!w) throw 'Ağırlık boş'
      const unit = cell(row, 'unit') || headUnit(cols.weight) || fixed.unit; if (!unit) throw 'Ağırlığın birimini seçin'
      const tons = convert(w, unit, 't'); if (tons == null) throw `Ağırlık birimi tanınmadı: "${unit}"`
      const code = cell(row, 'route'), known = code ? codes.get(fold(code)) : undefined, origin = cell(row, 'origin') || known?.origin || '', destination = cell(row, 'destination') || known?.destination || ''
      if (code && !known && !origin) throw `Güzergâh ana veride yok: "${code}"`
      if (!origin || !destination) throw 'Nereden ve nereye gittiği yazmıyor'
      const text = cell(row, 'vehicle'), vehicleId = text ? m.vehicles[text] || guessVehicle(text, vehicles) : fixed.vehicle, v = vehicleId ? modes.get(vehicleId) : undefined
      if (!v) { if (text) unknown.add(text); throw text ? `Araç tipi tanınmadı: "${text}"` : 'Araç tipi yok' }
      const own = yes(fold(cell(row, 'own'))); if (own === null) throw `"Kendi aracımız" evet ya da hayır olmalı: "${cell(row, 'own')}"`
      const who = cell(row, 'carrier'), carrierId = carrier(who); if (who && !carrierId) throw `Nakliyeci ana veride yok: "${who}"`
      const ft = cell(row, 'fuelType'), fuel = number(row, 'fuel', 'Harcanan yakıt'), f = ft ? FUELS.find(x => x.guess.test(fold(ft))) : fuel ? FUELS[0] : undefined; if (ft && fuel && !f) throw `Yakıt türü tanınmadı: "${ft}"`
      const carrierKg = number(row, 'carrierKg', 'Nakliyecinin değeri'), key = placeKey(origin, destination, v.mode), given = number(row, 'km', 'Mesafe'), km = given || (known && known.mode === v.mode ? known.km : null) || m.km[key] || index.km(origin, destination, v.mode)
      if (!km && !fuel && !carrierKg) { const x = missing.get(key); if (x) x.count++; else missing.set(key, { key, origin, destination, mode: v.mode, count: 1 }) }
      const id = [key, v.id, carrierId, own].join('|'), was = legs.get(id)
      if (was) { was.tons += tons; if (fuel) was.leg.fuel = (was.leg.fuel ?? 0) + fuel; if (carrierKg) was.leg.carrierKg = (was.leg.carrierKg ?? 0) + carrierKg; continue }
      legs.set(id, { tons, mode: v.mode, leg: slim({ id: old?.legs[legs.size]?.id ?? '', origin, destination, km, vehicleId: v.id, carrierId, own: own || undefined, fuelId: fuel ? f!.id : undefined, fuel: fuel || undefined, carrierKg: carrierKg || undefined, carrierFull: carrierKg && old?.legs[legs.size]?.carrierFull || undefined }) as DraftLeg })
    }
    const all = [...legs.values()], tons = +all[0].tons.toPrecision(12); if (all.some(l => Math.abs(l.tons / tons - 1) > 1e-6)) throw 'Ayakların ağırlığı birbirinden farklı'
    if (all.some(l => !l.leg.km && !l.leg.fuel && !l.leg.carrierKg)) throw 'Mesafe bilinmiyor'
    const date = parseDay(cols.date ? first[cols.date] : null); if (!date) throw `Tarih okunamadı: "${cell(first, 'date')}"`
    const text = cell(first, 'party'), partnerId = partner(text), from = ours(all[0].leg.origin), to = ours(all.at(-1)!.leg.destination), word = cell(first, 'direction')
    const dir = word ? direction(fold(word)) : fixed.direction ?? (from && to && !text ? 'tesisler' : to && (partnerId || !from) ? 'gelen' : from ? 'giden' : null); if (!dir) throw word ? `Yön tanınmadı: "${word}"` : 'Yön anlaşılamadı, sütununu ya da değerini seçin'
    const where = cell(first, 'site'), siteId = where ? site(where) : fixed.site || (dir === 'gelen' ? to : from) || (s.sites.length === 1 ? s.sites[0].id : undefined); if (!siteId) throw where ? `Tesis ana veride yok: "${where}"` : 'Tesis anlaşılamadı, sütununu ya da değerini seçin'
    const p = cell(first, 'payer'), pays = p ? payer(fold(p)) : 'biz'; if (dir === 'giden' && !pays) throw `Navlunu ödeyen tanınmadı: "${p}"`
    const thing = things.size === 1 ? [...things][0] : '', supplier = dir !== 'giden' && partnerId
    return slim({ id: old?.id ?? '', no, date, direction: dir, siteId, partnerId: supplier || undefined, party: supplier ? undefined : text, materialId: material(thing), productId: material(thing) ? undefined : product(thing), tons, payer: dir === 'giden' && pays === 'musteri' ? 'musteri' as const : undefined, note: cell(first, 'note'), source, legs: all.map(l => l.leg) })
  }
  for (const { no, list } of groups.values()) {
    const at = list.map(x => x.at), old = have.get(fold(no))
    try { const draft = read(no, list); items.push({ no, rows: at, draft, status: !old ? 'yeni' : canon(old, s) === canon(draft, s) ? 'ayni' : 'guncel' }) }
    catch (e) { if (typeof e !== 'string') throw e; items.push({ no, rows: at, status: 'hata', message: e }) }
  }
  return { items, unknown: [...unknown], missing: [...missing.values()], repeated }
}
export const applyShipments = (s: AppState, plan: ShipPlan, uid: () => string) => settle(s, plan.items.filter(x => x.status === 'yeni' || x.status === 'guncel').map(x => x.draft!), uid)

/** Excel çıktısı. İlk sütunlar içeri alınan dosyayla aynıdır, düzeltilip geri yüklenebilir. */
export function shipmentSheets(s: AppState, factors: Map<string, Factor>, list: Shipment[]) {
  const calc = freightCalculator(s, factors), name = (l: { id: string; name: string }[], id?: string) => l.find(x => x.id === id)?.name ?? '', code = (l: { id: string }[], id: string | undefined, k: string) => String((l.find(x => x.id === id) as unknown as Record<string, unknown> | undefined)?.[k] ?? '')
  return [{ name: 'Sevkiyatlar', head: [...SHIP_HEAD, 't.km', 'Kapsam', 'Kategori', 'Hesabın dayanağı', 'Toplama giren kg CO2e', 'Kendi aracımız kg CO2e', 'Yakıt üretimi dahil kg CO2e'], rows: list.flatMap(x => { const r = calc(x); return r.legs.map(l => [
    x.no, x.date.split('-').reverse().join('.'), DIRECTIONS[x.direction], code(s.sites, x.siteId, 'code'), x.partnerId ? code(s.partners, x.partnerId, 'code') : x.party ?? '', x.materialId ? code(s.materials, x.materialId, 'code') : code(s.products, x.productId, 'sku'), x.tons, 't', l.route?.origin ?? '', l.route?.destination ?? '', l.vehicle?.name ?? '', l.km, name(s.carriers, l.leg.carrierId), l.leg.own ? 'Evet' : '', x.direction === 'giden' ? x.payer ? 'Müşteri' : 'Biz' : '',
    l.level === 'yakit' ? FUELS.find(f => f.id === l.leg.fuelId)?.label ?? '' : '', l.level === 'yakit' ? l.leg.fuel! : '', l.leg.carrierKg ?? '', x.note ?? '', l.tkm, l.leg.own ? l.leg.fuelId === 'el-dist' ? 2 : 1 : 3, l.leg.own ? '' : r.category, l.error ?? LEVELS[l.level], l.leg.own ? 0 : l.kg, l.leg.own ? l.kg : 0, l.full ?? '']) }) }]
}
const SHIP_HEAD = ['Sevkiyat no', 'Tarih', 'Yön', 'Tesis', 'Tedarikçi / müşteri', 'Malzeme / ürün', 'Ağırlık', 'Ağırlık birimi', 'Nereden', 'Nereye', 'Araç tipi', 'Mesafe, km', 'Nakliyeci', 'Kendi aracımız', 'Navlunu ödeyen', 'Yakıt türü', 'Harcanan yakıt', 'Nakliyecinin değeri, kg CO2e', 'Not']
/** Boş programa verilen örnek dosya: gelen, üç ayaklı ihracat, müşterinin ödediği satış, kendi aracı */
export const shipmentTemplate = (year: number, site: string, place: string): { head: string[]; rows: (string | number)[][] } => ({ head: SHIP_HEAD, rows: [
  ['SVK-0001', `12.01.${year}`, 'Gelen', site, 'Örnek Metal', '', 24, 't', 'Konya', place, 'Tır', 610, '', '', '', '', '', '', ''],
  ['SVK-0002', `15.01.${year}`, 'Giden', site, 'Musterman GmbH', '', 22, 't', place, 'Ambarlı Limanı', 'Tır', 75, '', '', 'Biz', '', '', '', 'Üç ayaklı ihracat'],
  ['SVK-0002', `15.01.${year}`, 'Giden', site, 'Musterman GmbH', '', 22, 't', 'Ambarlı Limanı', 'Hamburg Limanı', 'Konteyner gemisi', 5900, '', '', 'Biz', '', '', '', ''],
  ['SVK-0002', `15.01.${year}`, 'Giden', site, 'Musterman GmbH', '', 22, 't', 'Hamburg Limanı', 'Hannover', 'Tır', 150, '', '', 'Biz', '', '', '', ''],
  ['SVK-0003', `20.01.${year}`, 'Giden', site, 'Örnek Yapı', '', 14, 't', place, 'Ankara', 'Kamyon, 17 ton üzeri', 400, '', '', 'EXW', '', '', '', 'Navlunu müşteri ödüyor'],
  ['SVK-0004', `22.01.${year}`, 'Giden', site, 'Örnek İnşaat', '', 8, 't', place, 'Bursa', 'Kamyon, 7,5 ile 17 ton arası', 140, '', 'Evet', 'Biz', 'Motorin', 42, '', 'Kendi aracımız'],
] })
