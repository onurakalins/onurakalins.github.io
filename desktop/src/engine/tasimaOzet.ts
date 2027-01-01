import { fuelPlan } from './arac'
import { DIRECTIONS, freightCalculator, MODES, type LegResult, type Level } from './tasima'
import type { AppState, Direction, Factor, Mode } from './types'

export interface FreightLine { key: string; label: string; mode?: Mode; count: number; tkm: number; kg: number; /** Yakıt üretimiyle; bir ayağında bilinmiyorsa null */ full: number | null; /** t.km'si bilinen ayakların emisyonu, yoğunluk bundan bulunur */ paired: number }
export interface FreightSummary {
  shipments: number; missing: number
  /** Toplama giren emisyon, kg CO2e. Kendi araçları içermez */
  kg: number; up: number; down: number
  /** Kendi araçların emisyonu; Kapsam 1'deki yakıt kaydında sayılır */
  own: number; /** Nakliyeciye verilip hiçbir sefere bağlanamayan yakıt; Kapsam 3'te sayılır, dökümlere girmez */ idle: number; hasOwn: boolean; hasHired: boolean
  /** Buradan sonrası dökümler: withOwn verilirse kendi araçlar da içindedir */
  all: FreightLine; months: Record<Direction, number>[]; routes: FreightLine[]; carriers: FreightLine[]; modes: FreightLine[]; levels: Record<Level, number>
}
/** 1 ton yükü 1 km taşımanın emisyonu, kg CO2e */
export const intensity = (l: FreightLine) => l.tkm > 0 ? l.paired / l.tkm : null

export function freightSummary(s: AppState, factors: Map<string, Factor>, year: number, siteId = '', withOwn = false): FreightSummary {
  const calc = freightCalculator(s, factors), names = new Map(s.carriers.map(c => [c.id, c.name])), line = (key: string, label: string, mode?: Mode): FreightLine => ({ key, label, mode, count: 0, tkm: 0, kg: 0, full: 0, paired: 0 })
  const out: FreightSummary = { shipments: 0, missing: 0, kg: 0, up: 0, down: 0, own: 0, idle: fuelPlan(s, factors).list.reduce((a, r) => a + (r.scope === 3 && r.counted > 0 && r.log.period.startsWith(String(year)) && (!siteId || r.siteId === siteId) ? r.kg * r.counted / r.log.quantity : 0), 0), hasOwn: false, hasHired: false, all: line('', ''), months: Array.from({ length: 12 }, () => Object.fromEntries(Object.keys(DIRECTIONS).map(k => [k, 0])) as Record<Direction, number>), routes: [], carriers: [], modes: [], levels: { yakit: 0, aylik: 0, nakliyeci: 0, ortalama: 0 } }
  const routes = new Map<string, FreightLine>(), carriers = new Map<string, FreightLine>(), modes = new Map<string, FreightLine>()
  const add = (o: FreightLine, l: LegResult) => { o.count++; o.tkm += l.tkm; o.kg += l.kg; o.full = o.full == null || l.full == null ? null : o.full + l.full; if (l.tkm > 0) o.paired += l.kg }
  const at = (m: Map<string, FreightLine>, key: string, label: string, mode?: Mode) => { let o = m.get(key); if (!o) m.set(key, o = line(key, label, mode)); return o }
  for (const x of s.shipments) {
    if (!x.date.startsWith(String(year)) || siteId && x.siteId !== siteId) continue
    const r = calc(x); out.shipments++; if (r.error) out.missing++
    out.kg += r.kg; out.own += r.ownKg; if (r.category === 4) out.up += r.kg; else out.down += r.kg
    for (const l of r.legs) {
      if (l.ours) out.hasOwn = true; else if (l.owner.own) out.hasHired = true
      if (l.error || l.ours && !withOwn) continue
      add(out.all, l); out.months[+x.date.slice(5, 7) - 1][x.direction] += l.kg; out.levels[l.level] += l.kg
      add(at(routes, l.route?.id ?? '', l.route ? `${l.route.origin} → ${l.route.destination}` : 'Güzergâh yok', l.route?.mode), l)
      add(l.ours ? at(carriers, 'kendi', 'Kendi aracınız') : at(carriers, l.leg.carrierId ?? '', names.get(l.leg.carrierId ?? '') ?? 'Belirtilmemiş'), l)
      if (l.vehicle) add(at(modes, l.vehicle.mode, MODES[l.vehicle.mode], l.vehicle.mode), l)
    }
  }
  const sorted = (m: Map<string, FreightLine>) => [...m.values()].sort((a, b) => b.kg - a.kg)
  return { ...out, routes: sorted(routes), carriers: sorted(carriers), modes: sorted(modes) }
}
