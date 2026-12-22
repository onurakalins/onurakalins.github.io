import { computeFlow, flowByProduct } from './flow'
import type { AppState, CbamGood, CbamSector, Factor, Precursor } from './types'

export const SECTORS: Record<CbamSector, { label: string; indirect: boolean; prefixes: string[] }> = {
  'demir-celik': { label: 'Demir ve çelik', indirect: false, prefixes: ['72', '73', '2601'] },
  aluminyum: { label: 'Alüminyum', indirect: false, prefixes: ['76'] },
  cimento: { label: 'Çimento', indirect: true, prefixes: ['2523', '2507'] },
  gubre: { label: 'Gübre', indirect: true, prefixes: ['2808', '2814', '2834', '3102', '3105'] },
  hidrojen: { label: 'Hidrojen', indirect: false, prefixes: ['280410'] },
}
export function sectorOf(cn: string): CbamSector | null {
  const c = cn.replace(/\D/g, '')
  let best: CbamSector | null = null, len = 0
  for (const [k, s] of Object.entries(SECTORS)) for (const p of s.prefixes) if (c.startsWith(p) && p.length > len) { best = k as CbamSector; len = p.length }
  return best
}

/** ETS Direktifi md. 10a(1a) takvimi: ücretsiz tahsisin kalan oranı */
export const CBAM_FACTOR: Record<number, number> = { 2026: .975, 2027: .95, 2028: .90, 2029: .775, 2030: .515, 2031: .39, 2032: .265, 2033: .14 }
export const cbamFactor = (y: number) => y < 2026 ? 1 : CBAM_FACTOR[y] ?? 0
export const markup = (sector: CbamSector, y: number) => sector === 'gubre' ? .01 : y <= 2026 ? .10 : y === 2027 ? .20 : .30

/**
 * CBAM hesabı kurumsal hesaptan ayrılır: yanmadan kaynaklanan CH4 ve N2O sayılmaz, KIP değerleri AB setidir (AR5),
 * satın alınan ısı doğrudan emisyona girer, yalnızca elektrik dolaylıdır, yukarı yönlü Kapsam 3 kalemleri dışarıdadır.
 */
export function cbamFactors(factors: Map<string, Factor>, gridKgPerMWh: number | null): Map<string, Factor> {
  const m = new Map<string, Factor>()
  for (const [id, f] of factors) {
    if (f.scope === 3) { m.set(id, { ...f, basis: { kind: 'direct', co2e: 0 } }); continue }
    if (f.basis.kind === 'fuel') m.set(id, { ...f, basis: { ...f.basis, ch4: 0, n2o: 0 } })
    else if (f.energy === 'heat') m.set(id, { ...f, scope: 1 })
    else if (f.energy === 'electricity' && gridKgPerMWh != null && f.basis.kind === 'direct')
      m.set(id, { ...f, basis: { ...f.basis, co2e: f.unit === 'kWh' ? gridKgPerMWh / 1000 : gridKgPerMWh } })
    else m.set(id, f)
  }
  return m
}

export interface CbamResult {
  good: CbamGood
  productName: string
  productionT: number
  /** t CO2e / t ürün */
  ownDirect: number; ownIndirect: number
  preDirect: number; preIndirect: number
  seeDirect: number; seeIndirect: number
  /** Yükümlülüğe esas gömülü emisyon: sektör gerektiriyorsa dolaylı dahil */
  seeRelevant: number
  totalT: number
  defaultWithMarkup: number | null
  defaultShare: number
  freeAdj: number | null
  /** Tahmini sertifika maliyeti, € */
  cost: number | null
  warnings: string[]
}

const sumPre = (ps: Precursor[], k: 'seeDirect' | 'seeIndirect') => ps.reduce((s, p) => s + p.ratio * p[k], 0)

export function computeCbam(state: AppState, factors: Map<string, Factor>, year: number): CbamResult[] {
  const cf = cbamFactors(factors, state.cbam.gridFactor)
  return state.cbam.goods.map(good => {
    const w: string[] = []
    const p = state.products.find(x => x.id === good.productId)
    const flow = state.flows.find(f => f.id === p?.flowId)
    let ownDirect = 0, ownIndirect = 0, productionT = 0
    if (!p) w.push('Ürün seçilmedi.')
    else if (!flow) w.push('Ürüne enerji akışı bağlı değil; tesis içi emisyon hesaplanamadı.')
    else {
      productionT = (p.production[flow.year] ?? 0) * p.massKg / 1000
      if (flow.year !== year) w.push(`Enerji akışı ${flow.year} yılına ait; raporlama dönemi ${year}.`)
      if (!productionT) w.push(`${flow.year} üretim miktarı girilmedi.`)
      else {
        const res = computeFlow(state, flow, cf, 'AR5')
        const s = flowByProduct(flow, res, state.products)[p.id]
        if (s) { ownDirect = s.s1 / 1000 / productionT; ownIndirect = s.s2 / 1000 / productionT }
        else w.push('Ürün enerji akışında bir üretim adımına atanmamış.')
        const manual = flow.nodes.filter(n => n.kind === 'kaynak' && n.manualKg != null)
        if (manual.length) w.push('Akışta elle girilen emisyon değeri var; CBAM kurallarına uygunluğunu kontrol edin.')
        const lost = Object.values(res.lost).reduce((a, b) => a + b, 0)
        if (lost > res.sourceTotal * 0.001) w.push(`Kaynak emisyonunun %${(lost / res.sourceTotal * 100).toFixed(1).replace('.', ',')} kadarı ürünlere dağıtılmadı. CBAM'da tüm tesis emisyonu ürünlere atanmalıdır.`)
        if (res.issues.some(i => i.level === 'hata')) w.push('Enerji akışında düzeltilmesi gereken hatalar var.')
      }
    }
    const sec = SECTORS[good.sector]
    const real = sectorOf(good.cn)
    if (!real) w.push(`${good.cn || 'Boş'} CN kodu CBAM kapsamındaki sektörlerle eşleşmiyor.`)
    else if (real !== good.sector) w.push(`CN kodu ${SECTORS[real].label} sektörüne ait görünüyor.`)
    const preDirect = sumPre(good.precursors, 'seeDirect'), preIndirect = sumPre(good.precursors, 'seeIndirect')
    const seeDirect = ownDirect + preDirect, seeIndirect = ownIndirect + preIndirect
    const seeRelevant = seeDirect + (sec.indirect ? seeIndirect : 0)
    const rel = (x: Precursor) => x.ratio * (x.seeDirect + (sec.indirect ? x.seeIndirect : 0))
    const byDefault = good.precursors.filter(x => x.basis === 'varsayilan').reduce((s, x) => s + rel(x), 0)
    const defaultWithMarkup = good.defaultValue == null ? null : good.defaultValue * (1 + markup(good.sector, year))
    const freeAdj = good.benchmark == null ? null : good.benchmark * cbamFactor(year)
    const cost = freeAdj == null ? null
      : Math.max(0, Math.max(0, seeRelevant - freeAdj) * good.exportedT * state.cbam.certPrice - good.carbonPricePaid)
    return {
      good, productName: p?.name ?? '—', productionT, ownDirect, ownIndirect, preDirect, preIndirect, seeDirect, seeIndirect, seeRelevant,
      totalT: seeRelevant * good.exportedT, defaultWithMarkup, defaultShare: seeRelevant ? byDefault / seeRelevant : 0, freeAdj, cost, warnings: w,
    }
  })
}
