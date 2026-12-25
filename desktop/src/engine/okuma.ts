import { fold, guessFactor } from './importer'
import type { AppState, Asset, Factor } from './types'
import { convert } from './units'

const MEDIA: [RegExp, string][] = [[/^(elk|elek|elektrik|elec|el|kwh)$/, 'Elektrik'], [/^(gaz|gas|dg|dgaz|dogalgaz|ng)$/, 'Doğal gaz'], [/^(ptk|petrokok|petcoke)$/, 'Petrokok'], [/^(kmr|komur|coal)$/, 'Kömür'], [/^(mot|mzt|motorin|dizel|diesel)$/, 'Motorin'], [/^lpg$/, 'LPG'], [/^(su|water|wtr)$/, 'Su'], [/^(bhr|buhar|steam|stm)$/, 'Buhar'], [/^(hava|air|bhv)$/, 'Basınçlı hava'], [/^(knt|kantar|scale)$/, 'Hammadde besleme']]
const parts = (t: string) => fold(t).split(/[^a-z0-9]+/).filter(Boolean)
const plainName = (a: Asset) => a.name.replace(/\s*\(.*?\)\s*$/, '')

export interface MeterGuess { tag: string; name: string; siteId: string; medium: string; unit: string }
/**
 * Okuması olup ana veride olmayan sayaçlara ad, tesis, enerji ve birim önerir.
 * KTH-GAZ-F1: KTH ile başlayan ekipmanların tesisi, GAZ doğal gaz, F1 ise KTH-DF1 ekipmanı.
 * Birim yalnızca toplamı aynı tesisin faaliyet kaydına yakın çıkıyorsa önerilir, yoksa boş bırakılır.
 */
export function guessMeters(s: Pick<AppState, 'readings' | 'meters' | 'assets' | 'sites' | 'activities'>, factors: Map<string, Factor>): MeterGuess[] {
  const known = new Set(s.meters.map(m => m.tag)), tags = [...new Set(s.readings.map(r => r.tag))].filter(t => !known.has(t))
  const out = tags.map(tag => {
    const p = parts(tag), medium = MEDIA.find(([re]) => p.some(x => re.test(x)))?.[1] ?? '', rest = p.filter(x => !MEDIA.some(([re]) => re.test(x)))
    const near = p.length > 1 ? s.assets.filter(a => parts(a.code)[0] === p[0]) : [], ids = [...new Set(near.map(a => a.siteId))]
    const siteId = s.sites.find(x => x.code && p.includes(fold(x.code)))?.id ?? (ids.length === 1 ? ids[0] : s.sites.length === 1 ? s.sites[0].id : '')
    const last = rest.length > 1 ? rest.at(-1)! : '', code = (a: Asset) => parts(a.code).at(-1)!, pool = near.filter(a => !siteId || a.siteId === siteId)
    const hit = last ? [(a: Asset) => code(a) === last, (a: Asset) => code(a).endsWith(last), (a: Asset) => code(a).startsWith(last)].map(t => pool.filter(t)).find(x => x.length) ?? [] : []
    const what = medium === 'Hammadde besleme' ? 'kantarı' : medium.toLocaleLowerCase('tr').replace('lpg', 'LPG')
    const name = hit.length && hit.length < 4 ? `${hit.map(plainName).join(' ve ')} ${what}`.trim() : medium ? `${medium}${last ? ` (${last.toUpperCase()})` : ''}` : tag
    return { tag, name, siteId, medium, unit: medium === 'Hammadde besleme' ? 't' : '' }
  })
  const groups = new Map<string, MeterGuess[]>()
  for (const g of out) if (g.siteId && g.medium && !g.unit) groups.set(`${g.siteId}|${g.medium}`, [...groups.get(`${g.siteId}|${g.medium}`) ?? [], g])
  for (const list of groups.values()) {
    const { siteId, medium } = list[0], acts = s.activities.filter(a => a.siteId === siteId), id = guessFactor(medium, null, [...new Set(acts.map(a => a.factorId))].flatMap(x => factors.get(x) ?? [])), f = id ? factors.get(id) : undefined
    if (!f) continue
    const mine = new Set(list.map(g => g.tag)), bill = acts.filter(a => a.factorId === f.id), read = s.readings.filter(r => mine.has(r.tag)), months = new Set(bill.map(a => a.period).filter(x => read.some(r => r.period === x)))
    const billed = bill.reduce((t, a) => months.has(a.period) ? t + a.quantity : t, 0), measured = read.reduce((t, r) => months.has(r.period) ? t + r.value : t, 0)
    const best = [...new Set([f.unit, 'kWh', 'MWh', 'GJ', 'm³', 'bin m³', 'kg', 't', 'L'])].map(u => ({ u, r: (convert(measured, u, f.unit) ?? 0) / (billed || Infinity) })).filter(x => x.r > .5 && x.r < 1.2).sort((a, b) => Math.abs(1 - a.r) - Math.abs(1 - b.r))[0]
    if (best) for (const g of list) g.unit = best.u
  }
  return out
}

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
