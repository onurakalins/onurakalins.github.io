import { fuelEntries } from './arac'
import { factorOf, shipmentEntries } from './tasima'
import type { Activity, AppState, Factor, GasKey, GwpSet, Scope } from './types'

/**
 * 100 yıllık küresel ısınma potansiyelleri.
 * AR6: IPCC AR6 WG1 Tablo 7.SM.7 / GHG Protocol özeti. AR5: IPCC AR5 WG1 Tablo 8.A.1 (iklim-karbon geri beslemesiz).
 */
export const GWP: Record<GwpSet, Record<string, number>> = {
  AR6: { CO2: 1, CH4: 29.8, CH4bio: 27, N2O: 273, SF6: 24300, NF3: 17400, CF4: 7380, C2F6: 12400,
    'HFC-134a': 1530, 'HFC-32': 771, 'HFC-125': 3740, 'HFC-143a': 5810, 'HFC-227ea': 3600, 'HFC-1234yf': 0.501 },
  AR5: { CO2: 1, CH4: 28, CH4bio: 28, N2O: 265, SF6: 23500, NF3: 16100, CF4: 6630, C2F6: 11100,
    'HFC-134a': 1300, 'HFC-32': 677, 'HFC-125': 3170, 'HFC-143a': 4800, 'HFC-227ea': 3350, 'HFC-1234yf': 1 },
}

export interface UnitEmission {
  /** kg CO2e / birim, biyojenik CO2 hariç */
  co2e: number
  biogenic: number
  gases: Partial<Record<GasKey, number>>
  /** GJ / birim */
  gj: number
}

const gasFamily = (g: string): GasKey =>
  g.startsWith('HFC') ? 'HFC' : g === 'CF4' || g === 'C2F6' ? 'PFC' : (g as GasKey)

export function unitEmission(f: Factor, set: GwpSet): UnitEmission {
  const g = GWP[set]
  const b = f.basis
  if (b.kind === 'fuel') {
    const co2 = b.ncv * b.co2
    const ch4 = (b.ncv * b.ch4 / 1000) * (b.biogenic ? g.CH4bio : g.CH4)
    const n2o = (b.ncv * b.n2o / 1000) * g.N2O
    const gases = { CO2: b.biogenic ? 0 : co2, CH4: ch4, N2O: n2o }
    return { co2e: gases.CO2 + ch4 + n2o, biogenic: b.biogenic ? co2 : 0, gases, gj: b.ncv }
  }
  if (b.kind === 'gas') {
    const gases: Partial<Record<GasKey, number>> = {}
    let sum = 0
    for (const [name, share] of Object.entries(b.mix)) {
      const v = (share ?? 0) * (g[name] ?? 0)
      const fam = gasFamily(name)
      gases[fam] = (gases[fam] ?? 0) + v
      sum += v
    }
    return { co2e: sum, biogenic: 0, gases, gj: 0 }
  }
  return { co2e: b.co2e, biogenic: 0, gases: { [b.gas ?? 'CO2e']: b.co2e }, gj: b.gj ?? 0 }
}

export interface Row {
  activity: Activity
  factor: Factor
  scope: Scope
  /** Konsolidasyon payı uygulanmış kg CO2e (Kapsam 2: konum bazlı) */
  kg: number
  /** Kapsam 2 için piyasa bazlı; diğerlerinde kg ile aynı */
  marketKg: number
  /** Bir birimin emisyonu, kg CO2e; konsolidasyon payı uygulanmadan */
  unitKg: number
  biogenicKg: number
  gj: number
  gases: Partial<Record<GasKey, number>>
  /** Satır bir sevkiyattan geliyorsa onun kimliği; kayıt listesinde değil Sevkiyatlar ekranında değiştirilir */
  shipmentId?: string
  /** Satır araç yakıtı listesinden geliyorsa kaydın kimliği */
  fuelLogId?: string
}

export interface Totals {
  s1: number; s2: number; s2m: number; s3: number
  /** konum bazlı toplam */
  total: number
  totalMarket: number
  biogenic: number; gj: number
  gases1: Partial<Record<GasKey, number>>
  s3cat: Record<number, number>
}

/**
 * Konsolidasyon payı yalnızca sermaye payı yaklaşımında orantılıdır.
 * Kontrol yaklaşımlarında kontrol edilen tesis %100, edilmeyen %0 sayılır.
 */
export function siteShare(state: AppState, siteId: string): number {
  const s = state.sites.find(x => x.id === siteId)
  if (!s) return 0
  if (state.company.consolidation === 'sermaye') return s.share / 100
  return s.share > 0 ? 1 : 0
}

export interface RowFilter { year?: number; siteId?: string }

export function computeRows(state: AppState, factors: Map<string, Factor>, filter: RowFilter = {}): Row[] {
  const out: Row[] = []
  const cache = new Map<string, UnitEmission>()
  const shares = new Map(state.sites.map(s => [s.id, siteShare(state, s.id)]))
  const put = (a: Activity, f: Factor, from?: Pick<Row, 'shipmentId' | 'fuelLogId'>) => {
    let u = cache.get(f.id)
    if (!u) { u = unitEmission(f, state.company.gwp); cache.set(f.id, u) }
    const q = a.quantity * (shares.get(a.siteId) ?? 0)
    const kg = q * u.co2e
    const gases: Partial<Record<GasKey, number>> = {}
    for (const k in u.gases) gases[k as GasKey] = q * u.gases[k as GasKey]!
    out.push({
      activity: a, factor: f, scope: f.scope, kg, unitKg: u.co2e,
      marketKg: f.scope === 2 && a.marketFactor != null ? q * a.marketFactor : kg,
      biogenicKg: q * u.biogenic, gj: f.energy ? q * u.gj : 0, gases, ...from,
    })
  }
  for (const a of state.activities) {
    if (filter.year && !a.period.startsWith(String(filter.year))) continue
    if (filter.siteId && a.siteId !== filter.siteId) continue
    const f = factors.get(a.factorId)
    if (f) put(a, f)
  }
  for (const x of shipmentEntries(state, factors, filter)) put(x.activity, x.factor, { shipmentId: x.shipmentId })
  for (const x of fuelEntries(state, factors, filter, f => factorOf.fuel(f, 4))) put(x.activity, x.factor, { fuelLogId: x.fuelLogId })
  return out
}

export function sumRows(rows: Row[]): Totals {
  const t: Totals = { s1: 0, s2: 0, s2m: 0, s3: 0, total: 0, totalMarket: 0, biogenic: 0, gj: 0, gases1: {}, s3cat: {} }
  for (const r of rows) {
    if (r.scope === 1) {
      t.s1 += r.kg
      for (const k in r.gases) t.gases1[k as GasKey] = (t.gases1[k as GasKey] ?? 0) + r.gases[k as GasKey]!
    } else if (r.scope === 2) { t.s2 += r.kg; t.s2m += r.marketKg }
    else { t.s3 += r.kg; const c = r.factor.s3cat ?? 0; t.s3cat[c] = (t.s3cat[c] ?? 0) + r.kg }
    t.biogenic += r.biogenicKg
    if (r.scope !== 3) t.gj += r.gj
  }
  t.total = t.s1 + t.s2 + t.s3
  t.totalMarket = t.s1 + t.s2m + t.s3
  return t
}

/** Temel yılın toplamı: Kuruluş ayarlarında elle girilmişse o, değilse o yılın kayıtları. İkisi de yoksa null */
export function baseTotals(s: AppState, factors: Map<string, Factor>): Totals | null {
  const b = s.company.baseline
  if (b) { const total = (b.s1 + b.s2 + b.s3) * 1000; return { ...sumRows([]), s1: b.s1 * 1000, s2: b.s2 * 1000, s2m: b.s2 * 1000, s3: b.s3 * 1000, total, totalMarket: total } }
  const r = computeRows(s, factors, { year: s.company.baseYear })
  return r.length ? sumRows(r) : null
}

export const S3_CATEGORIES: Record<number, string> = {
  1: 'Satın alınan mal ve hizmetler', 2: 'Sermaye malları', 3: 'Yakıt ve enerji ile ilgili faaliyetler',
  4: 'Yukarı akış taşıma ve dağıtım', 5: 'Faaliyetlerde oluşan atıklar', 6: 'İş seyahatleri',
  7: 'Çalışanların işe gidiş gelişi', 8: 'Yukarı akış kiralanan varlıklar', 9: 'Aşağı akış taşıma ve dağıtım',
  10: 'Satılan ürünlerin işlenmesi', 11: 'Satılan ürünlerin kullanımı', 12: 'Satılan ürünlerin ömür sonu',
  13: 'Aşağı akış kiralanan varlıklar', 14: 'Franchise', 15: 'Yatırımlar',
}
