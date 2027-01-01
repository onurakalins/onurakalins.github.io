import { describe, expect, it } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { fuelPlan, oddFuel, ownerOf, fleetOf, plateKey, renew, setOwner, showPlate, unknownPlates } from '../src/engine/arac'
import { computeRows, sumRows } from '../src/engine/calc'
import { applyMaster, decideMaster, guessColumns, guessKind, planMaster, wordKey } from '../src/engine/master'
import { freightCalculator, freightWarnings, NO_OWNER } from '../src/engine/tasima'
import { freightSummary } from '../src/engine/tasimaOzet'
import type { AppState, Connection, FuelLog, Leg, Shipment, Truck } from '../src/engine/types'

const F = new Map(FACTORS.map(f => [f.id, f])), e = emptyState(), D = .0359 * (74.1 + 3.9 * 29.8 / 1000 + 3.9 * 273 / 1000)
let n = 0; const uid = () => `u${++n}`
const S: AppState = { ...e, sites: [{ id: 'g', code: '1010', name: 'Gebze', city: '', country: '', share: 100 }], carriers: [{ id: 'c', code: '400010', name: 'Örnek Lojistik', country: '' }],
  routes: [{ id: 'r', code: 'R1', name: '', origin: 'Konya', destination: 'Gebze', mode: 'kara', km: 600 }, { id: 'q', code: 'R2', name: '', origin: 'Gebze', destination: 'Bursa', mode: 'kara', km: 100 }] }
const P = '34 ORN 101', truck = (x: Partial<Truck> = {}): Truck => ({ id: 't', plate: P, name: P, own: 'ozmal', siteId: 'g', ...x })
const log = (quantity: number, x: Partial<FuelLog> = {}): FuelLog => ({ id: uid(), code: '', name: '', plate: P, period: '2026-02', fuelId: 'diesel-car', quantity, source: 'api', ...x })
const ship = (id: string, leg: Partial<Leg> = {}, x: Partial<Shipment> = {}): Shipment => ({ id, no: id, date: '2026-02-03', direction: 'gelen', siteId: 'g', tons: 10, source: 'api', legs: [{ id: 'l', routeId: 'r', vehicleId: 'arac-kara', plate: P, ...leg }], ...x })
const total = (s: AppState) => sumRows(computeRows(s, F, { year: 2026 }))

describe('plaka', () => {
  it('boşluk, tire ve harf farkı aynı araçtır; yabancı plaka bozulmaz', () => {
    expect(['34 orn 101', '34-ORN-101', '34ORN101', ' 34 Orn101 '].map(plateKey)).toEqual(Array(4).fill('34ORN101')); expect(plateKey('34 ışı 12')).toBe(plateKey('34 ISI 12')); expect(showPlate('34orn101')).toBe(P); expect(showPlate('m-ab 1234')).toBe('M-AB 1234')
  })
  it('sahiplik önce listeden, sonra nakliyeciden gelir; ikisi de yoksa karar verilmez', () => {
    const fleet = fleetOf({ trucks: [truck({ from: '2026-07-01', past: [{ own: 'nakliyeci', to: '2026-06-30' }] })] }), o = (l: Partial<Leg>, day = '2026-08-01') => ownerOf(fleet, l as Leg, day).own
    expect([o({ plate: '34orn101', carrierId: 'c' }), o({ plate: P }, '2026-05-01'), o({ plate: '06 X 1', carrierId: 'c' }), o({ plate: '06 X 1' }), o({ plate: '06 X 1', own: true }), o({ plate: '06 X 1', own: false }), o({}), o({ own: true })]).toEqual(['ozmal', 'nakliyeci', 'nakliyeci', undefined, 'ozmal', 'nakliyeci', 'nakliyeci', 'ozmal'])
  })
})

describe('kapsam ayrımı', () => {
  it('öz mal ve kiralık araç: litre × faktör Kapsam 1, sevkiyat ikinci kez sayılmaz', () => {
    for (const own of ['ozmal', 'kiralik'] as const) { const s = { ...S, trucks: [truck({ own })], fuelLogs: [log(300)], shipments: [ship('a'), ship('b', { routeId: 'q' }, { tons: 20 })] }, t = total(s); expect(t.s1).toBeCloseTo(300 * D, 6); expect(t.total).toBeCloseTo(t.s1, 9)
      const [a, b] = s.shipments.map(freightCalculator(s, F)); expect(a.legs[0]).toMatchObject({ level: 'aylik', ours: true, scope: 1 }); expect(a.ownKg).toBeCloseTo(300 * D * 6000 / 8000, 6); expect(b.ownKg).toBeCloseTo(300 * D * 2000 / 8000, 6); expect(a.kg).toBe(0) }
  })
  it('elektrikli kendi aracımız Kapsam 2', () => { const t = total({ ...S, trucks: [truck()], fuelLogs: [log(1000, { fuelId: 'el-dist' })], shipments: [ship('a')] }); expect([t.s1, t.s3]).toEqual([0, 0]); expect(t.s2).toBeCloseTo(462, 6) })
  it('nakliyecinin aracı, mazotu bizden: Kapsam 3, kategoriyi navlun belirler', () => {
    const base = { ...S, trucks: [truck({ own: 'nakliyeci', fuelBy: 'biz', carrierId: 'c' })], fuelLogs: [log(300)] }, cat = (s: AppState) => computeRows(s, F, { year: 2026 }).filter(r => r.kg).map(r => [r.scope, r.factor.s3cat, +r.kg.toFixed(6)])
    expect(cat({ ...base, shipments: [ship('a')] })).toEqual([[3, 4, +(300 * D).toFixed(6)]]); expect(cat({ ...base, shipments: [ship('a', {}, { direction: 'giden', payer: 'musteri' })] })).toEqual([[3, 9, +(300 * D).toFixed(6)]])
    // Seferi olmayan ayın yakıtı kaybolmaz
    expect(cat({ ...base, shipments: [] })).toEqual([[3, 4, +(300 * D).toFixed(6)]]); expect(freightSummary({ ...base, shipments: [] }, F, 2026).idle).toBeCloseTo(300 * D, 6)
  })
  it('kendi yakıtı ölçülen sefer önce düşülür, kalan öteki seferlere gider', () => {
    const s = { ...S, trucks: [truck()], fuelLogs: [log(300)], shipments: [ship('a', { fuelId: 'diesel-car', fuel: 120 }), ship('b'), ship('c')] }, l = s.shipments.map(freightCalculator(s, F)).map(r => r.legs[0]); expect(l.map(x => x.level)).toEqual(['yakit', 'aylik', 'aylik']); expect(l.map(x => x.quantity)).toEqual([120, 90, 90]); expect(total(s).s1).toBeCloseTo(300 * D, 6)
  })
  it('sahiplik değişince geçmiş aylar aynı kalır', () => {
    const logs = [log(100), log(100, { period: '2026-08' })], ships = [ship('a'), ship('b', {}, { date: '2026-08-03' })], old = { ...S, trucks: [truck({ own: 'nakliyeci', fuelBy: 'biz' })], fuelLogs: logs, shipments: ships }, now = { ...old, trucks: [renew(old.trucks[0], truck({ own: 'kiralik', from: '2026-07-01' }))] }
    expect(now.trucks[0].past).toEqual([{ own: 'nakliyeci', fuelBy: 'biz', to: '2026-06-30' }]); const t = total(now); expect(t.s1).toBeCloseTo(100 * D, 6); expect(t.s3).toBeCloseTo(100 * D, 6); expect(total(old).s3).toBeCloseTo(200 * D, 6)
  })
  it('bilinmeyen plaka toplama girmez, cevap verilince tamamlanır', () => {
    const s = { ...S, fuelLogs: [log(300)], shipments: [ship('a')] }, u = unknownPlates(s, F, 2026); expect(u).toMatchObject([{ plate: P, clue: 'yakit', litre: 300, trips: 1, siteId: 'g' }]); expect(total(s).total).toBe(0); expect(freightCalculator(s, F)(s.shipments[0]).error).toBe(NO_OWNER)
    const done = setOwner(s, u, { own: 'ozmal' }, '', uid); expect(unknownPlates(done, F, 2026)).toEqual([]); expect(total(done).s1).toBeCloseTo(300 * D, 6); expect(done.trucks).toMatchObject([{ plate: P, own: 'ozmal', siteId: 'g' }])
    expect(unknownPlates({ ...s, trucks: [truck({ own: 'nakliyeci' })] }, F, 2026)).toMatchObject([{ clue: 'celiski' }]); expect(unknownPlates(s, F, 2025)).toEqual([])
  })
  it('çift sayım, kiralık araç ve eksik yakıt uyarılır; sapan ay bulunur', () => {
    const s = { ...S, trucks: [truck({ own: 'kiralik' })], fuelLogs: [log(300)], shipments: [ship('a')], activities: [{ id: 'x', siteId: 'g', period: '2026-02', factorId: 'diesel-car', quantity: 300, source: 'elle' as const }] }, w = (x: AppState) => freightWarnings(x, F, 2026, f => f.id === 'diesel-car').map(y => y.text).join()
    expect(w(s)).toMatch(/iki kez sayılır/); expect(w({ ...s, company: { ...s.company, consolidation: 'sermaye' } })).toMatch(/kategori 8/); expect(w({ ...s, activities: [], fuelLogs: [] })).toMatch(/araç yakıtı kaydı yok/); expect(w({ ...s, activities: [] })).toBe('')
    const l = [300, 310, 290, 600, 305].map((q, i) => log(q, { km: 1000, period: `2026-0${i + 1}` })); expect([...oddFuel(l).keys()]).toEqual([l[3].id])
  })
})

describe('Excel ve SAP aktarımı', () => {
  const rows = [{ Plaka: '34orn101', Sahiplik: 'OZMAL', Yakit: '', Baslangic: '', Bitis: '' }, { Plaka: '34-ORN-202', Sahiplik: 'NAKLIYECI', Yakit: 'BIZ', Baslangic: '', Bitis: '2026-06-30' }, { Plaka: '34 ORN 202', Sahiplik: 'KIRALIK', Yakit: '', Baslangic: '2026-07-01', Bitis: '' }]
  it('araç listesi: tür kendiliğinden bulunur, aynı plakanın dönemleri tek araçta toplanır', () => {
    const cols = guessColumns('plaka', Object.keys(rows[0])); expect(guessKind(Object.keys(rows[0]))).toBe('plaka'); const plan = planMaster(S, F, 'plaka', rows, cols); expect(plan.filter(p => p.status === 'hata')).toEqual([]); const s = applyMaster(S, 'plaka', plan, uid)
    expect(s.trucks).toHaveLength(2); expect(s.trucks[0]).toMatchObject({ plate: P, own: 'ozmal' }); expect(s.trucks[1]).toMatchObject({ own: 'kiralik', from: '2026-07-01', past: [{ own: 'nakliyeci', fuelBy: 'biz', to: '2026-06-30' }] }); expect(planMaster(s, F, 'plaka', rows, cols).every(p => p.status === 'ayni' || p.status === 'atla')).toBe(true)
  })
  it('kaynağın kendi kodu bir kez eşlenir', () => {
    const r = [{ Plaka: P, Sahiplik: '01' }], cols = guessColumns('plaka', ['Plaka', 'Sahiplik']), bad = planMaster(S, F, 'plaka', r, cols); expect(bad[0].status).toBe('hata'); expect(bad[0].word).toBeTruthy()
    const good = planMaster(S, F, 'plaka', r, cols, { fixed: { [wordKey('own', '01')]: 'ozmal' } }); expect(good[0]).toMatchObject({ status: 'yeni', rec: { own: 'ozmal' } })
  })
  it('yakıt listesi: fişler plaka ve aya göre toplanır, yeniden gelen ay üstüne yazılır', () => {
    const r = [{ Plaka: P, Donem: '2026-02', YakitTuru: 'Motorin', Litre: '100,5', Km: 300 }, { Plaka: '34ORN101', Donem: '2026-02', YakitTuru: 'Motorin', Litre: '99,5', Km: 350 }], cols = guessColumns('yakit', Object.keys(r[0])); expect(cols).toMatchObject({ plate: 'Plaka', period: 'Donem', quantity: 'Litre', km: 'Km' })
    const s = applyMaster(S, 'yakit', planMaster(S, F, 'yakit', r, cols), uid); expect(s.fuelLogs).toMatchObject([{ plate: P, period: '2026-02', quantity: 200, km: 650 }]); const again = applyMaster(s, 'yakit', planMaster(s, F, 'yakit', r, cols), uid); expect(again.fuelLogs).toHaveLength(1); expect(again.fuelLogs[0].quantity).toBe(200)
    expect(fuelPlan(s, F).list[0].status).toBe('sahipsiz')
  })
  it('zamanlanmış çekme, başlangıç tarihi olmayan sahiplik değişikliğini onaya bırakır', () => {
    const cols = guessColumns('plaka', Object.keys(rows[0])), s = { ...S, trucks: [truck()], shipments: [ship('a')] }, conn = { id: 'k', name: 'SAP', type: 'rest', url: 'x', auth: 'none', master: 'plaka', masterCols: cols } as Connection
    expect(decideMaster(s, conn, [{ ...rows[0], Sahiplik: 'NAKLIYECI' }], F)).toHaveProperty('hold'); expect(decideMaster(s, conn, [{ ...rows[0], Sahiplik: 'NAKLIYECI', Baslangic: '2026-09-01' }], F)).toHaveProperty('plan')
  })
})
