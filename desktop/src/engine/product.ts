import { loc } from './bicim'
import { unitEmission } from './calc'
import { computeFlow, flowByProduct } from './flow'
import { inboundOf, isFreightFactor, outboundOf, type Hauled } from './tasimaUrun'
import { yearLine } from './tedarikci'
import type { AppState, Factor, Product, StageKey } from './types'

export const STAGES: { key: StageKey; label: string; gate: boolean }[] = [
  { key: 'hammadde', label: 'Hammadde', gate: true },
  { key: 'tasima', label: 'Tedarik taşıması', gate: true },
  { key: 'uretim', label: 'Üretim', gate: true },
  { key: 'dagitim', label: 'Dağıtım', gate: false },
  { key: 'kullanim', label: 'Kullanım', gate: false },
  { key: 'omursonu', label: 'Ömür sonu', gate: false },
]
export type Boundary = 'kapi' | 'mezar'
export interface PcfItem { stage: StageKey; name: string; kg: number; origin: 'satir' | 'akis' | 'sevkiyat'; factor?: Factor; /** Sevkiyattan gelen kalemde hesabın açıklaması */ note?: string }
export interface Pcf {
  /** kg CO2e / ürün birimi */
  stages: Record<StageKey, number>
  gate: number; grave: number
  items: PcfItem[]
  /** Hammadde emisyonunun tedarikçi verisine dayanan payı; hammadde yoksa null */
  real: number | null
  /** Gerçek sevkiyatların reçetedeki taşıma satırlarının yerini aldığı aşamalar */
  hauled: { tasima: Hauled; dagitim: Hauled }
  /** Reçete satırının hesaba giren payı; 1 olanlar yazılmaz */
  kept: Map<string, number>
  warnings: string[]
}

const two = (v: number) => v.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function computePcf(state: AppState, factors: Map<string, Factor>, p: Product, year: number): Pcf {
  const stages = Object.fromEntries(STAGES.map(s => [s.key, 0])) as Record<StageKey, number>
  const items: PcfItem[] = [], warnings: string[] = []
  let real = 0
  const hauled = { tasima: inboundOf(state, factors, p, year, warnings), dagitim: outboundOf(state, factors, p, year, warnings) }, kept = new Map<string, number>()
  for (const l of p.lines) {
    const r = yearLine(state, factors, l, year), f = r.factor
    if (!f) { warnings.push(r.error); continue }
    const keep = (l.stage === 'tasima' || l.stage === 'dagitim') && isFreightFactor(f) ? hauled[l.stage].keep : 1
    if (keep < 1) kept.set(l.id, keep)
    if (keep <= 0) continue
    const kg = l.qty * r.rate * unitEmission(f, state.company.gwp).co2e * keep
    stages[l.stage] += kg
    if (l.stage === 'hammadde') real += kg * (r.real ?? 0)
    if (f.supplier?.transport && hauled.tasima.keep > 0 && p.lines.some(x => x.stage === 'tasima')) warnings.push(`${l.name || f.name}: tedarikçinin değeri nakliyeyi içeriyor. Tedarik taşımasında yeniden saymayın.`)
    items.push({ stage: l.stage, name: l.name, kg, origin: 'satir', factor: f })
  }
  for (const stage of ['tasima', 'dagitim'] as const) for (const h of hauled[stage].lines) {
    const rate = h.kg / h.tons, kg = rate * h.perUnit
    stages[stage] += kg
    items.push({ stage, name: stage === 'tasima' ? `${h.name}, gelen sevkiyatlar` : h.name, kg, origin: 'sevkiyat', note: `${h.count.toLocaleString(loc())} sevkiyat, ${two(h.tons)} t, ton başına ${two(rate)} kg CO₂e` })
  }
  const flow = state.flows.find(f => f.id === p.flowId)
  if (flow) {
    const qty = p.production[flow.year] ?? 0
    if (flow.year !== year) warnings.push(`Üretim emisyonu ${flow.year} yılı enerji akışından alındı.`)
    if (!qty) warnings.push(`${flow.year} üretim miktarı girilmedi; üretim aşaması hesaplanamadı.`)
    else {
      const res = computeFlow(state, flow, factors, state.company.gwp)
      const share = flowByProduct(flow, res, state.products)[p.id]
      if (!share) warnings.push('Ürün, bağlı enerji akışında hiçbir üretim adımına atanmamış.')
      else for (const s of share.steps) {
        stages.uretim += s.kg / qty
        items.push({ stage: 'uretim', name: s.name, kg: s.kg / qty, origin: 'akis' })
      }
      if (res.issues.some(i => i.level === 'hata')) warnings.push('Enerji akışında düzeltilmesi gereken hatalar var.')
    }
  } else if (!stages.uretim) warnings.push('Üretim aşaması için enerji akışı bağlanmadı.')
  const gate = STAGES.filter(s => s.gate).reduce((a, s) => a + stages[s.key], 0)
  const grave = STAGES.reduce((a, s) => a + stages[s.key], 0)
  return { stages, gate, grave, items, warnings, hauled, kept, real: stages.hammadde > 0 ? real / stages.hammadde : null }
}
