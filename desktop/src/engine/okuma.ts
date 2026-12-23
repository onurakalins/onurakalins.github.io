import { guessFactor } from './importer'
import type { AppState, Factor } from './types'
import { convert } from './units'

export interface MeterYear { tag: string; name: string; siteId: string; medium: string; unit: string; known: boolean; months: (number | null)[]; total: number }
/** Yılın okumaları: sayaç başına on iki ay. Ana veride olmayan etiket de listelenir, birimi boş kalır. */
export function meterYears(s: Pick<AppState, 'readings' | 'meters'>, year: number): MeterYear[] {
  const by = new Map(s.meters.map(m => [m.tag, m])), out = new Map<string, MeterYear>()
  for (const r of s.readings) {
    if (!r.period.startsWith(`${year}-`)) continue
    const m = by.get(r.tag), row = out.get(r.tag) ?? { tag: r.tag, name: m?.name ?? '', siteId: m?.siteId ?? '', medium: m?.medium ?? '', unit: m?.unit ?? '', known: !!m, months: Array<number | null>(12).fill(null), total: 0 }
    const i = +r.period.slice(5, 7) - 1
    row.months[i] = (row.months[i] ?? 0) + r.value; row.total += r.value; out.set(r.tag, row)
  }
  return [...out.values()].sort((a, b) => a.siteId.localeCompare(b.siteId) || a.medium.localeCompare(b.medium, 'tr') || a.tag.localeCompare(b.tag, 'tr', { numeric: true }))
}

export interface MeterCheck { siteId: string; medium: string; unit: string; meters: number; measured: number; billed: number }
/**
 * Aynı tesiste aynı kaynağın sayaç toplamı ile faaliyet kaydı. Yalnızca ikisinin de bulunduğu aylar karşılaştırılır.
 * Karşılığı faaliyet verisinde olmayan ölçümler (su kantarı, basınçlı hava gibi) listelenmez.
 */
export function checkMeters(s: Pick<AppState, 'activities'>, rows: MeterYear[], factors: Map<string, Factor>, year: number): MeterCheck[] {
  const list = [...factors.values()], groups = new Map<string, { f: Factor; medium: string; siteId: string; meters: number; months: (number | null)[] }>()
  for (const r of rows) {
    if (!r.known || !r.medium) continue
    const id = guessFactor(r.medium, r.unit, list), f = id ? factors.get(id) : undefined
    if (!f || convert(1, r.unit, f.unit) == null) continue
    const key = `${r.siteId}|${f.id}`, g = groups.get(key) ?? { f, medium: r.medium, siteId: r.siteId, meters: 0, months: Array<number | null>(12).fill(null) }
    g.meters++; r.months.forEach((v, i) => { if (v != null) g.months[i] = (g.months[i] ?? 0) + convert(v, r.unit, f.unit)! }); groups.set(key, g)
  }
  return [...groups.values()].flatMap(g => {
    const bill = Array<number | null>(12).fill(null)
    for (const a of s.activities) {
      if (a.siteId !== g.siteId || !a.period.startsWith(`${year}-`)) continue
      const f = factors.get(a.factorId)
      // Dağıtım ve iletim hattı elektriği aynı sayaçtan geçer
      if (!f || !(f.id === g.f.id || (g.f.energy === 'electricity' && f.energy === 'electricity' && f.scope === g.f.scope))) continue
      const q = convert(a.quantity, f.unit, g.f.unit), i = +a.period.slice(5, 7) - 1
      if (q != null) bill[i] = (bill[i] ?? 0) + q
    }
    const both = bill.map((b, i) => b != null && g.months[i] != null), sum = (x: (number | null)[]) => x.reduce<number>((t, v, i) => both[i] ? t + v! : t, 0)
    return both.some(Boolean) ? [{ siteId: g.siteId, medium: g.medium, unit: g.f.unit, meters: g.meters, measured: sum(g.months), billed: sum(bill) }] : []
  })
}
