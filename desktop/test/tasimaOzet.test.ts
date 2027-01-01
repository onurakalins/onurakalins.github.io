import { describe, expect, it } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { finishedSample } from '../src/data/ornek'
import { computeRows } from '../src/engine/calc'
import { freightSummary, intensity } from '../src/engine/tasimaOzet'
import type { AppState, Leg, Shipment } from '../src/engine/types'

const F = new Map(FACTORS.map(f => [f.id, f])), e = emptyState()
const S: AppState = { ...e, sites: [{ id: 'g', code: '1', name: 'Gebze', city: '', country: '', share: 100 }, { id: 'm', code: '2', name: 'Manisa', city: '', country: '', share: 100 }], carriers: [{ id: 'c', code: '4', name: 'Örnek Lojistik', country: '' }],
  routes: [{ id: 'r', code: 'G-1', name: '', origin: 'Konya', destination: 'Gebze', mode: 'kara', km: 600 }, { id: 'd', code: 'G-2', name: '', origin: 'Gebze', destination: 'Hamburg', mode: 'deniz', km: 6000 }] }
const ship = (id: string, x: Partial<Shipment> = {}, leg: Partial<Leg> = {}): Shipment => ({ id, no: id, date: '2026-02-03', direction: 'gelen', siteId: 'g', tons: 10, source: 'elle', legs: [{ id: 'l', routeId: 'r', vehicleId: 'arac-kara', carrierId: 'c', ...leg }], ...x })
const sum = (l: { kg: number }[]) => l.reduce((a, x) => a + x.kg, 0)

describe('taşıma özeti', () => {
  it('örnek şirkette Kapsam 3 taşıma kategorileriyle aynı toplamı verir, her döküm toplama eşittir', () => {
    const s = finishedSample('http://x'), G = new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f])), f = freightSummary(s, G, 2026), cat = (c: number) => computeRows(s, G, { year: 2026 }).filter(r => r.factor.s3cat === c).reduce((a, r) => a + r.kg, 0)
    expect(f.shipments).toBe(641); expect(f.up).toBeCloseTo(cat(4), 6); expect(f.down).toBeCloseTo(cat(9), 6); for (const l of [f.routes, f.carriers, f.modes]) expect(sum(l)).toBeCloseTo(f.kg, 6)
    expect(f.months.reduce((a, m) => a + m.gelen + m.giden + m.tesisler, 0)).toBeCloseTo(f.kg, 6); expect(f.levels.ortalama + f.levels.aylik).toBeCloseTo(f.kg, 6); expect(f.levels.aylik).toBeGreaterThan(0); expect(f.idle).toBe(0); expect(f.routes).toHaveLength(13); expect(f.modes).toHaveLength(4); expect(f.missing).toBe(0); expect(f.routes[0].label).toBe('Konya → Gebze'); expect(f.carriers.map(c => c.count).reduce((a, x) => a + x)).toBe(641 - 116)
  })
  it('kendi araç toplama girmez, istenirse dökümde görünür; eksik, başka yıl ve başka tesis ayrılır', () => {
    const s = { ...S, shipments: [ship('a'), ship('b', { direction: 'giden', payer: 'musteri' }, { routeId: 'd', vehicleId: 'arac-gemi-knt', carrierId: undefined }), ship('k', {}, { own: true, carrierId: undefined }), ship('x', {}, { vehicleId: 'yok' }), ship('o', { date: '2025-02-03' }), ship('m', { siteId: 'm' })] }, f = freightSummary(s, F, 2026, 'g'), w = freightSummary(s, F, 2026, 'g', true)
    expect(f).toMatchObject({ shipments: 4, missing: 1, hasOwn: true, hasHired: true }); expect(f.own).toBeCloseTo(6000 * .10356, 6); expect(f.kg).toBeCloseTo(6000 * .10356 + 60000 * .01612, 6); expect(sum(f.routes)).toBeCloseTo(f.kg, 6); expect(f.carriers.map(c => c.label)).toEqual(['Belirtilmemiş', 'Örnek Lojistik'])
    expect(w.kg).toBe(f.kg); expect(sum(w.routes)).toBeCloseTo(f.kg + f.own, 6); expect(w.carriers.map(c => c.label)).toContain('Kendi aracınız'); expect(f.months[1]).toEqual({ gelen: f.up, giden: f.down, tesisler: 0 }); expect(freightSummary(s, F, 2026).shipments).toBe(5)
  })
  it('birim değer yalnızca mesafesi bilinen taşımalardan bulunur', () => {
    const s = { ...S, routes: [...S.routes, { ...S.routes[0], id: 'z', km: 0 }], shipments: [ship('a'), ship('b', {}, { routeId: 'z', carrierKg: 500 })] }, f = freightSummary(s, F, 2026); expect(intensity(f.all)).toBeCloseTo(.10356, 9); expect(f.levels.nakliyeci).toBe(500); expect(intensity(freightSummary(S, F, 2026).all)).toBeNull()
  })
})
