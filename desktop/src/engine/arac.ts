import { siteShare, unitEmission } from './calc'
import { FUELS, OWNERS, plateKey, showPlate } from './plaka'
import { convert } from './units'
import type { Activity, AppState, Factor, FuelLog, Leg, Ownership, Term, Truck } from './types'

export * from './plaka'

/* ---------- Sahiplik ---------- */
/** Aracı biz işletiyorsak yakıtı Kapsam 1'dir; öz mal ya da kiralık olması değiştirmez */
export const isOurs = (t: Pick<Term, 'own'>) => t.own !== 'nakliyeci'
export const weFuel = (t: Term) => isOurs(t) || t.fuelBy === 'biz'
export const termAt = (x: Truck, day: string): Term | undefined => [x, ...x.past ?? []].find(t => (!t.from || t.from <= day) && (!t.to || day <= t.to))
/** Aylık yakıtta ayın sonundaki sahiplik geçerlidir; kira ay içinde bittiyse ayın başındaki */
const termIn = (x: Truck, period: string) => termAt(x, `${period}-31`) ?? termAt(x, `${period}-01`)
const fleets = new WeakMap<Truck[], Map<string, Truck>>()
export const fleetOf = (s: Pick<AppState, 'trucks'>) => { let m = fleets.get(s.trucks); if (!m) fleets.set(s.trucks, m = new Map(s.trucks.map(x => [plateKey(x.plate), x]))); return m }

const before = (day: string) => new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10)
const termOf = (x: Term): Term => ({ own: x.own, ...(x.fuelBy && { fuelBy: x.fuelBy }), ...(x.from && { from: x.from }), ...(x.to && { to: x.to }) })
/** Sahiplik yeni bir başlangıç tarihiyle değişirse eski dönem saklanır ve geçmiş ayların hesabı aynı kalır. Tarihsiz değişiklik düzeltme sayılır. */
export function renew(old: Truck, next: Truck): Truck {
  const changed = old.own !== next.own || (old.fuelBy ?? 'nakliyeci') !== (next.fuelBy ?? 'nakliyeci'), later = !!next.from && next.from > (old.from ?? '')
  if (!later || !changed && !(old.to && next.from! > old.to)) return next
  const x: Truck = { ...next, past: [{ ...termOf(old), to: old.to && old.to < next.from! ? old.to : before(next.from!) }, ...old.past ?? []] }
  // Eski sözleşmenin bitişi yeni döneme taşınmaz
  if (next.to && next.to === old.to && next.to < next.from!) delete x.to
  return x
}

export interface Owner { own?: Ownership; term?: Term; truck?: Truck; /** Sahipliğin nereden bilindiği */ by?: 'liste' | 'sevkiyat' }
/** Seferin aracı kimin: önce araç listesi, sonra sevkiyattaki nakliyeci. İkisi de yoksa karar verilmez. Plaka yazmayan sevkiyatta eski kural geçerlidir. */
export function ownerOf(fleet: Map<string, Truck>, l: Pick<Leg, 'plate' | 'own' | 'carrierId'>, day: string): Owner {
  const truck = l.plate ? fleet.get(plateKey(l.plate)) : undefined, term = truck && termAt(truck, day)
  if (term) return { own: term.own, term, truck, by: 'liste' }
  if (l.own) return { own: 'ozmal', truck, by: 'sevkiyat' }
  return !l.plate || l.carrierId || l.own === false ? { own: 'nakliyeci', truck, by: 'sevkiyat' } : { truck }
}

/* ---------- Aylık yakıt ---------- */
export type FuelStatus = 'ok' | 'sahipsiz' | 'celiski' | 'tesis' | 'faktor'
export interface FuelResult {
  log: FuelLog; truck?: Truck; term?: Term; siteId: string; factor?: Factor; status: FuelStatus
  scope: 1 | 2 | 3 | null
  /** Yakıtın tamamının emisyonu, kg CO2e; konsolidasyon payı uygulanmıştır */
  kg: number
  /** Kendi satırında sayılan miktar, faktörün biriminde: nakliyecinin yakıtında sevkiyatlara dağıtılamayan kısım, kendi aracımızda yakıtın tamamı */
  counted: number
  /** Sayılan kısmın yakıta oranı, 0 ile 1 arası */
  part: number
}
export interface FuelPlan { list: FuelResult[]; /** Ayağa düşen yakıt payı, faktörün biriminde */ legs: Map<Leg, { factor: Factor; quantity: number }> }
const plans = new WeakMap<AppState, { factors: Map<string, Factor>; plan: FuelPlan }>()
/**
 * Plakanın aylık yakıtını o ayki seferlerine yük ve km oranında (t.km) dağıtır. Kendi yakıtı ölçülmüş sefer önce düşülür.
 * Kendi aracımızda yakıtın tamamı Kapsam 1'dir, dağıtım yalnızca güzergâh ve ürün içindir. Mazotunu bizim verdiğimiz
 * nakliyecide yakıt sevkiyatların Kapsam 3 satırlarına gider; seferi olmayan ayın yakıtı kendi satırında kalır.
 */
export function fuelPlan(s: AppState, factors: Map<string, Factor>): FuelPlan {
  const have = plans.get(s); if (have?.factors === factors) return have.plan
  const plan: FuelPlan = { list: [], legs: new Map() }; plans.set(s, { factors, plan })
  if (!s.fuelLogs.length) return plan
  const fleet = fleetOf(s), want = new Set(s.fuelLogs.map(x => `${plateKey(x.plate)}|${x.period}`)), km = new Map(s.routes.map(r => [r.id, r.km])), trips = new Map<string, { leg: Leg; tkm: number; ours: boolean }[]>(), sites = new Map<string, string>()
  for (const x of s.shipments) for (const leg of x.legs) if (leg.plate) {
    const plate = plateKey(leg.plate), key = `${plate}|${x.date.slice(0, 7)}`; if (!sites.has(plate)) sites.set(plate, x.siteId)
    const o = want.has(key) ? ownerOf(fleet, leg, x.date) : undefined; if (!o?.term || !weFuel(o.term)) continue
    const t = { leg, tkm: x.tons * (leg.km ?? km.get(leg.routeId) ?? 0), ours: isOurs(o.term) }, l = trips.get(key); if (l) l.push(t); else trips.set(key, [t])
  }
  const only = s.sites.length === 1 ? s.sites[0].id : '', known = new Set(s.sites.map(x => x.id)), given = new Set<string>()
  // Aynı ayda iki yakıt varsa seferlere çok olanı dağıtılır
  for (const log of [...s.fuelLogs].sort((a, b) => b.quantity - a.quantity)) {
    const plate = plateKey(log.plate), key = `${plate}|${log.period}`, truck = fleet.get(plate), term = truck && termIn(truck, log.period), factor = factors.get(log.fuelId), siteId = [truck?.siteId, sites.get(plate), only].find(x => x && known.has(x)) ?? ''
    const to = (q: number) => factor ? convert(q, FUELS.find(f => f.id === log.fuelId)?.unit ?? factor.unit, factor.unit) : null, amount = to(log.quantity)
    const status: FuelStatus = !term ? 'sahipsiz' : !weFuel(term) ? 'celiski' : !factor || amount == null ? 'faktor' : !siteId ? 'tesis' : 'ok', kg = factor && amount != null ? amount * unitEmission(factor, s.company.gwp).co2e * (siteId ? siteShare(s, siteId) : 1) : 0
    const ours = !!term && isOurs(term), r: FuelResult = { log, truck, term, siteId, factor, status, scope: !term ? null : ours ? factor?.scope === 2 ? 2 : 1 : 3, kg, counted: status === 'ok' ? amount! : 0, part: status === 'ok' ? 1 : 0 }
    plan.list.push(r)
    if (status !== 'ok' || given.has(key)) continue
    const mine = (trips.get(key) ?? []).filter(t => t.ours === ours), rest = mine.filter(t => !(t.leg.fuel! > 0)), own = mine.reduce((a, t) => a + (t.leg.fuel! > 0 && t.leg.fuelId === log.fuelId ? to(t.leg.fuel!) ?? 0 : 0), 0), left = Math.max(0, amount! - own), tkm = rest.reduce((a, t) => a + t.tkm, 0)
    given.add(key)
    for (const t of rest) plan.legs.set(t.leg, { factor: factor!, quantity: left * (tkm > 0 ? t.tkm / tkm : 1 / rest.length) })
    if (!ours) { r.counted = rest.length ? 0 : left; r.part = amount ? r.counted / amount : 0 }
  }
  const at = new Map(s.fuelLogs.map((x, i) => [x, i])); plan.list.sort((a, b) => at.get(a.log)! - at.get(b.log)!)
  return plan
}
/** Aylık yakıtın Faaliyet verilerine ve raporlara giden satırları. Kayıt olarak saklanmaz, her hesapta yakıt listesinden üretilir. */
export function fuelEntries(s: AppState, factors: Map<string, Factor>, filter: { year?: number; siteId?: string }, hired: (f: Factor) => Factor): { activity: Activity; factor: Factor; fuelLogId: string }[] {
  return fuelPlan(s, factors).list.flatMap(r => {
    if (!(r.counted > 1e-9) || filter.year && !r.log.period.startsWith(String(filter.year)) || filter.siteId && r.siteId !== filter.siteId) return []
    const factor = r.scope === 3 ? hired(r.factor!) : r.factor!
    return [{ factor, fuelLogId: r.log.id, activity: { id: `yakit|${r.log.id}`, siteId: r.siteId, period: r.log.period, factorId: factor.id, quantity: r.counted, source: r.log.source, ref: showPlate(r.log.plate), note: `${OWNERS[r.term!.own]} araç` } }]
  })
}

/* ---------- Denetim ---------- */
export const per100 = (x: Pick<FuelLog, 'quantity' | 'km'>) => x.km && x.km > 0 ? x.quantity / x.km * 100 : null
/** Aracın kendi ortalamasından bu kadar sapan ay, yanlış litre ya da km işaretidir */
const ODD = .35
/** Aracın öteki aylarına göre tüketimi alışılmışın dışında olan kayıtlar */
export function oddFuel(list: FuelLog[]): Map<string, number> {
  const groups = new Map<string, FuelLog[]>(), out = new Map<string, number>()
  for (const x of list) if (per100(x) != null) { const k = `${plateKey(x.plate)}|${x.fuelId}`; groups.get(k)?.push(x) ?? groups.set(k, [x]) }
  for (const g of groups.values()) if (g.length > 3) for (const x of g) {
    const o = g.filter(y => y !== x), mean = o.reduce((a, y) => a + y.quantity, 0) / o.reduce((a, y) => a + y.km!, 0) * 100, d = per100(x)! / mean - 1
    if (Math.abs(d) > ODD) out.set(x.id, mean)
  }
  return out
}

export type Clue = 'yakit' | 'ikisi' | 'sefer' | 'celiski'
export interface Unknown { plate: string; clue: Clue; carrierId?: string; siteId: string; litre: number; trips: number; /** Kaydın ilk günü */ since: string; truck?: Truck }
/** Sahipliği bilinmeyen ya da listeyle çelişen plakalar. Bunların yakıtı ve seferi toplama girmez. */
export function unknownPlates(s: AppState, factors: Map<string, Factor>, year?: number): Unknown[] {
  const fleet = fleetOf(s), out = new Map<string, Unknown>(), carriers = new Map<string, string>(), y = year ? String(year) : '', only = s.sites.length === 1 ? s.sites[0].id : ''
  const put = (plate: string, clue: Clue, day: string, siteId: string) => { const k = plateKey(plate); let u = out.get(k); if (!u) out.set(k, u = { plate: showPlate(plate), clue, siteId: siteId || only, litre: 0, trips: 0, since: day, truck: fleet.get(k) }); u.siteId ||= siteId; if (day < u.since) u.since = day; return u }
  for (const r of fuelPlan(s, factors).list) if (r.log.period.startsWith(y) && (r.status === 'sahipsiz' || r.status === 'celiski')) put(r.log.plate, r.status === 'celiski' ? 'celiski' : 'yakit', `${r.log.period}-01`, r.siteId).litre += r.log.quantity
  for (const x of s.shipments) if (x.date.startsWith(y)) for (const l of x.legs) if (l.plate) {
    if (l.carrierId) carriers.set(plateKey(l.plate), l.carrierId)
    if (out.has(plateKey(l.plate)) || !ownerOf(fleet, l, x.date).own) { const u = put(l.plate, 'sefer', x.date, x.siteId); u.trips++ }
  }
  for (const [k, u] of out) { const c = carriers.get(k); if (c) { u.carrierId = c; if (u.clue !== 'celiski') u.clue = 'ikisi' } }
  const order: Record<Clue, number> = { ikisi: 0, celiski: 1, sefer: 2, yakit: 3 }
  return [...out.values()].sort((a, b) => order[a.clue] - order[b.clue] || a.plate.localeCompare(b.plate, 'tr'))
}
/** Cevabı araç listesine yazar */
export function setOwner(s: AppState, plates: Unknown[], t: Term, siteId: string, uid: () => string): AppState {
  const byKey = new Map(plates.map(p => [plateKey(p.plate), p])), term = { own: t.own, fuelBy: t.own === 'nakliyeci' ? t.fuelBy : undefined, from: t.from || undefined, to: t.to || undefined }
  const clean = (x: Truck): Truck => { const r = { ...x }; for (const k of Object.keys(r) as (keyof Truck)[]) if (r[k] === undefined || r[k] === '') delete r[k]; return r }
  const has = new Set(s.trucks.map(x => plateKey(x.plate)))
  return { ...s, trucks: [...s.trucks.map(x => byKey.has(plateKey(x.plate)) ? clean(renew(x, { ...x, ...term, siteId: x.siteId || siteId })) : x),
    ...plates.filter(p => !has.has(plateKey(p.plate))).map(p => clean({ id: uid(), plate: p.plate, name: p.plate, siteId: siteId || p.siteId, carrierId: t.own === 'nakliyeci' ? p.carrierId : undefined, ...term }))] }
}
