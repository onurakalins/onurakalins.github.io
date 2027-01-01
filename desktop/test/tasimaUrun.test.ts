import { describe, expect, it } from 'vitest'
import { FACTORS } from '../src/data/factors'
import { finishedSample } from '../src/data/ornek'
import { computeRows, sumRows } from '../src/engine/calc'
import { computePcf } from '../src/engine/product'
import { freightSummary } from '../src/engine/tasimaOzet'
import { looseHauls } from '../src/engine/tasimaUrun'
import type { AppState, Shipment } from '../src/engine/types'

const S = finishedSample('http://x'), F = (s: AppState) => new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f])), pcf = (s: AppState, sku = 'PRF-6063', year = 2026) => computePcf(s, F(s), s.products.find(p => p.sku === sku)!, year)
const ship = (s: AppState, fn: (x: Shipment) => Shipment | null): AppState => ({ ...s, shipments: s.shipments.flatMap(x => fn(x) ?? []) }), mat = S.materials.find(m => m.code === '100101')!, profil = S.products.find(p => p.sku === 'PRF-6063')!
/** Plakasız hali: bütün sevkiyatlar araç tipi ortalamasıyla */
const P = ship({ ...S, trucks: [], fuelLogs: [] }, x => ({ ...x, legs: x.legs.map(({ plate: _, ...l }) => l) }))
describe('Sevkiyatların ürüne dağıtılması', () => {
  it('ürünlere dağıtılan taşıma üretimle çarpılınca şirketin taşıma toplamını verir', () => {
    const t = S.products.reduce((a, p) => { const r = pcf(S, p.sku); return a + (r.stages.tasima + r.stages.dagitim) * p.production[2026] }, 0)
    expect(t / 1000).toBeCloseTo((({ kg, own }) => kg + own)(freightSummary(S, F(S), 2026)) / 1000, 2)
  })
  it('reçete mesafesi sevkiyatla birlikte sayılmaz, sevkiyat yoksa geri gelir', () => {
    const r = pcf(S), none = pcf({ ...S, shipments: [] }), before = pcf(S, 'PRF-6063', 2025)
    expect([...r.kept.values()]).toEqual([0, 0]); expect(r.items.filter(i => i.stage === 'dagitim').map(i => i.origin)).toEqual(['sevkiyat']); expect(r.items.reduce((a, i) => a + i.kg, 0)).toBeCloseTo(r.grave)
    expect(none.kept.size).toBe(0); expect(none.stages.tasima).toBeCloseTo(630 * .10356, 6); expect(none.stages.dagitim).toBeCloseTo(1900 * .10356, 6); expect(before.stages.dagitim).toBeCloseTo(none.stages.dagitim, 8)
  })
  it('yalnızca bir malzemenin sevkiyatı varsa reçete kalan ağırlık kadar sayılır', () => {
    const r = pcf(ship(P, x => x.materialId && x.materialId !== mat.id ? null : x)), total = .75 + .3 + .012 + .002 + .015
    expect(r.hauled.tasima.keep).toBeCloseTo(1 - .75 / total, 8); expect(r.stages.tasima).toBeCloseTo(.75 * 600 * .10356 + 630 * .10356 * (1 - .75 / total), 6)
  })
  it('kapıya kadar değer yalnızca gelen taşımayı içerir', () => {
    const far = ship(S, x => x.direction === 'giden' ? { ...x, tons: x.tons / 2, legs: [...x.legs, ...x.legs] } : x); expect(pcf(far).gate).toBeCloseTo(pcf(S).gate, 8); expect(pcf(far).stages.dagitim).toBeCloseTo(pcf(S).stages.dagitim * 2, 6)
  })
  it('navlunu kimin ödediği, kendi araç ve ortaklık payı ürünü değiştirmez', () => {
    const g = pcf(S).grave
    expect(pcf(ship(S, x => x.direction === 'giden' ? { ...x, payer: 'musteri' } : x)).grave).toBeCloseTo(g, 8); expect(pcf(ship(S, x => ({ ...x, legs: x.legs.map(l => ({ ...l, own: true })) }))).grave).toBeCloseTo(g, 8)
    const half: AppState = { ...S, company: { ...S.company, consolidation: 'sermaye' }, sites: S.sites.map(x => ({ ...x, share: 50 })) }; expect(pcf(half).stages.dagitim).toBeCloseTo(pcf(S).stages.dagitim, 8)
  })
  it('tedarikçinin değeri nakliyeyi içeriyorsa gelen sevkiyat yeniden eklenmez', () => {
    const s: AppState = { ...P, customFactors: P.customFactors.map(f => f.supplier?.materialId === mat.id ? { ...f, supplier: { ...f.supplier, transport: true } } : f) }, r = pcf(s)
    expect(r.stages.tasima).toBeCloseTo(pcf(P).stages.tasima - .75 * 600 * .10356, 6); expect(r.kept.get('PRF-6063-f-hgv-up')).toBe(0); expect(r.warnings).toEqual([])
  })
  it('ürünü yazmayan ve eksik sevkiyat sessizce geçilmez', () => {
    let n = 0; const s = ship(S, x => x.productId === profil.id && n++ < 3 ? { ...x, productId: undefined } : x); expect(looseHauls(s, F(s), 2026)).toEqual({ gelen: 0, giden: 3 }); expect(looseHauls(S, F(S), 2026)).toEqual({ gelen: 0, giden: 0 })
    n = 0; const bad = ship(P, x => x.productId === profil.id && n++ < 2 ? { ...x, legs: x.legs.map(l => ({ ...l, vehicleId: '' })) } : x); expect(pcf(bad).warnings.join()).toMatch(/^2 giden sevkiyatta/)
    const massless: AppState = { ...S, products: S.products.map(p => ({ ...p, massKg: 0 })) }; expect(pcf(massless).warnings.join()).toMatch(/Birim kütlesi/); expect(pcf(massless).stages.dagitim).toBeCloseTo(1900 * .10356, 6)
  })
  it('şirket toplamı dağıtımdan etkilenmez', () => { const t = sumRows(computeRows(S, F(S), { year: 2026 })); const u = sumRows(computeRows({ ...S, products: [] }, F(S), { year: 2026 })); expect(t.s3).toBeCloseTo(u.s3, 6); expect(t.total).toBeCloseTo(u.total, 6) })
})
