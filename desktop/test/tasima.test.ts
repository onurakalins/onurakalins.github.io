import { describe, expect, it } from 'vitest'
import { VEHICLES } from '../src/data/araclar'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { computeRows, sumRows, unitEmission } from '../src/engine/calc'
import { diffState } from '../src/engine/gunluk'
import { byCategory, categoryOf } from '../src/engine/kapsam'
import { applyMaster, guessKind, planMaster, problem, records, removeRecord, saveRecord } from '../src/engine/master'
import { applyShipments, draftOf, draftProblem, freightCalculator, freightWarnings, guessShipColumns, guessVehicle, parseDay, planShipments, settle, shipmentSheets, shipmentTemplate, vehiclesOf, type Draft, type ShipMap } from '../src/engine/tasima'
import type { AppState, Leg, Shipment } from '../src/engine/types'

const F = new Map(FACTORS.map(f => [f.id, f])), e = emptyState(); let n = 0
const uid = () => `u${++n}`
const S: AppState = { ...e, company: { ...e.company, year: 2026 }, sites: [{ id: 'g', code: '1010', name: 'Gebze Fabrikası', city: 'Kocaeli', country: 'TR', share: 100 }, { id: 'm', code: '1020', name: 'Manisa Deposu', city: 'Manisa', country: 'TR', share: 100 }], partners: [{ id: 'p', code: '300010', name: 'Örnek Metal', country: 'TR' }],
  routes: [{ id: 'r', code: 'G-001', name: 'Konya → Gebze', origin: 'Konya', destination: 'Gebze', mode: 'kara', km: 600 }, { id: 'd', code: 'G-002', name: 'Ambarlı → Hamburg', origin: 'Ambarlı', destination: 'Hamburg', mode: 'deniz', km: 5900 }] }
const ship = (x: Partial<Shipment> = {}, leg: Partial<Leg> = {}): Shipment => ({ id: 's', no: '1', date: '2026-02-03', direction: 'gelen', siteId: 'g', tons: 10, source: 'elle', legs: [{ id: 'l', routeId: 'r', vehicleId: 'arac-kara', ...leg }], ...x })
const run = (x: Shipment, s = S) => freightCalculator(s, F)(x), L = unitEmission(F.get('diesel-car')!, 'AR6').co2e

describe('sevkiyat hesabı', () => {
  it('araç tipi ortalaması: ağırlık × mesafe × faktör, yakıt üretimi ayrı', () => {
    const r = run(ship()); expect(r.tkm).toBe(6000); expect(r.kg).toBeCloseTo(6000 * .10356, 9); expect(r.full).toBeCloseTo(6000 * (.10356 + .02359), 9); expect(r.category).toBe(4)
    // Kütüphanedeki ortalamalarla aynı sonuç
    for (const [v, f] of [['arac-kara', 'f-hgv-up'], ['arac-gemi-knt', 'f-sea-up'], ['arac-tren', 'f-rail-up'], ['arac-ucak', 'f-air-up']]) expect(VEHICLES.find(x => x.id === v)!.burn, v).toBe((F.get(f)!.basis as { co2e: number }).co2e)
  })
  it('kapsamı yön ve navlunu ödeyen belirler', () => {
    const cat = (x: Partial<Shipment>) => run(ship(x)).category
    expect([cat({}), cat({ payer: 'musteri' }), cat({ direction: 'tesisler' }), cat({ direction: 'giden' }), cat({ direction: 'giden', payer: 'musteri' })]).toEqual([4, 4, 4, 4, 9])
  })
  it('sıra: yakıt, nakliyeci değeri, ortalama', () => {
    const fuel = run(ship({}, { fuelId: 'diesel-car', fuel: 100, carrierKg: 5 })); expect(fuel.legs[0].level).toBe('yakit'); expect(fuel.kg).toBeCloseTo(100 * L, 9); expect(fuel.full).toBeCloseTo(100 * (L + .61101), 9)
    const said = run(ship({}, { carrierKg: 127.15, carrierFull: true })); expect(said.legs[0].level).toBe('nakliyeci'); expect(said.full).toBeCloseTo(127.15, 9); expect(said.kg).toBeCloseTo(103.56, 9)
    const burn = run(ship({}, { carrierKg: 103.56 })); expect(burn.kg).toBeCloseTo(103.56, 9); expect(burn.full).toBeCloseTo(127.15, 9)
    expect(run(ship({}, { fuelId: 'el-dist', fuel: 1000 })).kg).toBeCloseTo(462, 9); expect(run(ship({}, { fuelId: 'lpg-car', fuel: 10 })).full).toBe(null)
  })
  it('kendi aracı toplama yeniden girmez, ayaklar ayrı hesaplanır', () => {
    const x = ship({ direction: 'giden', legs: [{ id: 'a', routeId: 'r', vehicleId: 'arac-kara', own: true }, { id: 'b', routeId: 'd', vehicleId: 'arac-gemi-knt' }] }), r = run(x); expect(r.ownKg).toBeCloseTo(621.36, 9); expect(r.kg).toBeCloseTo(59000 * .01612, 9)
    const rows = computeRows({ ...S, shipments: [x] }, F, { year: 2026 }); expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ scope: 3, shipmentId: 's' }); expect(sumRows(rows)).toMatchObject({ s1: 0 })
  })
  it('raporlara sevkiyatla aynı tutar gider, kategori ve tesis süzgeci tutar', () => {
    const list = [ship(), ship({ id: 's2', no: '2', direction: 'giden', payer: 'musteri' }), ship({ id: 's3', no: '3', date: '2025-01-01' }), ship({ id: 's4', no: '4', siteId: 'm', direction: 'tesisler' }, { carrierKg: 50 })], s = { ...S, shipments: list }, rows = computeRows(s, F, { year: 2026 })
    expect(rows.reduce((a, r) => a + r.kg, 0)).toBeCloseTo(list.filter(x => x.date > '2026').reduce((a, x) => a + run(x).kg, 0), 9); expect(byCategory(rows).filter(c => c.count).map(c => [c.category.key, c.count])).toEqual([['3.4', 2], ['3.9', 1]]); expect(computeRows(s, F, { year: 2026, siteId: 'm' })).toHaveLength(1)
    // Aynı araç tipinin satırları tek kaynakta toplanır
    expect(computeRows(s, F, { year: 2026 })[0].factor).toBe(rows[0].factor)
  })
  it('sermaye payı uygulanır, eksik bilgi sıfır sayılmaz söylenir', () => {
    const s: AppState = { ...S, company: { ...S.company, consolidation: 'sermaye' }, sites: S.sites.map(x => ({ ...x, share: 40 })) }; expect(run(ship(), s).kg).toBeCloseTo(621.36 * .4, 9)
    expect(run(ship({}, { vehicleId: 'yok' })).error).toBe('Araç tipi seçilmedi'); expect(run(ship({}, { routeId: 'yok' })).error).toBe('Mesafe yok'); expect(run(ship({ siteId: '' })).error).toBe('Tesis seçilmedi'); expect(computeRows({ ...S, shipments: [ship({}, { vehicleId: 'yok' })] }, F)).toHaveLength(0)
  })
  it('iki kez sayma uyarıları', () => {
    const act = { id: 'a', siteId: 'g', period: '2026-01', quantity: 1, source: 'elle' as const }, warn = (x: Partial<AppState>) => freightWarnings({ ...S, shipments: [ship()], ...x }, F, 2026, f => categoryOf(f) === '1.hareketli').map(w => w.text)
    expect(warn({})).toEqual([]); expect(warn({ activities: [{ ...act, factorId: 'f-hgv-up' }] })[0]).toContain('1 ayrı taşıma kaydı')
    const own = { shipments: [ship({}, { own: true })] }; expect(warn(own)[0]).toContain('araç yakıtı kaydı yok'); expect(warn({ ...own, activities: [{ ...act, factorId: 'diesel-car' }] })).toEqual([])
  })
})

const draft = (x: Partial<Draft> = {}): Draft => ({ id: '', no: 'A1', date: '2026-05-06', direction: 'giden', siteId: 'g', tons: 5, source: 'elle', legs: [{ id: '', origin: 'Gebze', destination: 'Bursa', km: 140, vehicleId: 'arac-kmt' }], ...x })
describe('kayıt', () => {
  it('yeni güzergâh ana veriye yazılır, ikinci sevkiyat onu kullanır', () => {
    const a = settle(S, [draft()], uid); expect(a.routes).toHaveLength(3); expect(a.routes[2]).toMatchObject({ code: 'G-003', name: 'Gebze → Bursa', km: 140, mode: 'kara' }); expect(a.shipments[0].legs[0].km).toBeUndefined()
    const b = settle(a, [draft({ no: 'A2', legs: [{ id: '', origin: ' gebze', destination: 'BURSA', km: 155, vehicleId: 'arac-kara' }] })], uid); expect(b.routes).toBe(a.routes); expect(b.shipments[1].legs[0]).toMatchObject({ routeId: a.routes[2].id, km: 155 })
    expect(settle(b, [draftOf(b, b.shipments[1])], uid).shipments).toEqual(b.shipments)
  })
  it('eksikler söylenir', () => {
    expect(draftProblem(draft(), S)).toBe(null); expect(draftProblem(draft({ tons: 0 }), S)).toContain('Ağırlık'); expect(draftProblem(draft({ legs: [{ ...draft().legs[0], km: null }] }), S)).toContain('mesafe'); expect(draftProblem(draft({ legs: [{ ...draft().legs[0], km: null, fuel: 5 }] }), S)).toBe(null)
    expect(draftProblem(draft({ no: '1' }), { ...S, shipments: [ship()] })).toContain('zaten var')
  })
  it('günlükte okunur biçimde yazılır', () => {
    const a = settle(S, [draft({ payer: 'musteri' })], uid), log = diffState(S, a), x = log.find(l => l.kind === 'Sevkiyat')!; expect(x.rec).toBe('A1, 06.05.2026'); expect(x.ch).toContainEqual(['Yön', '', 'Giden']); expect(x.ch).toContainEqual(['Navlunu ödeyen', '', 'Müşteri']); expect(x.ch.find(c => c[0] === 'Ayak eklendi')![2]).toMatch(/^Gebze → Bursa \(.*Araç tipi: Kamyonet/)
    expect(log.find(l => l.kind === 'Güzergâh')!.ch).toContainEqual(['Nereden', '', 'Gebze'])
  })
})

describe('araç tipleri ve güzergâhlar ana veride', () => {
  it('hazır tipler listelenir, yalnızca değiştirilen yazılır, hazır değere dönülür', () => {
    expect(records(S, 'arac')).toHaveLength(17); const t = vehiclesOf(S)[1], a = saveRecord(S, 'arac', { ...t, burn: .07 }); expect(a.vehicles).toHaveLength(1); expect(a.vehicles[0].source).toBe('Kuruluşun değeri'); expect(records(a, 'arac')).toHaveLength(17); expect(vehiclesOf(a)[1].burn).toBe(.07); expect(removeRecord(a, 'arac', t.id).vehicles).toEqual([])
    const p = planMaster(S, F, 'arac', [{ Kod: 'E-TIR', Ad: 'Elektrikli tır', Yakılan: '0', Yol: 'Kara' }], { code: 'Kod', name: 'Ad', burn: 'Yakılan', mode: 'Yol' }); expect(p[0].status).toBe('yeni'); expect(applyMaster(S, 'arac', p, uid).vehicles).toHaveLength(1)
  })
  it('güzergâh listesi alınır, adı uçlarından oluşur, mesafesiz satır reddedilir', () => {
    const p = planMaster(S, F, 'guzergah', [{ R: 'TR01', A: 'İzmir', B: 'Gebze', KM: '470' }, { R: 'TR02', A: 'İzmir', B: 'Ankara', KM: '' }], { code: 'R', origin: 'A', destination: 'B', km: 'KM' }); expect(p.map(x => x.status)).toEqual(['yeni', 'hata']); expect(p[0].rec).toMatchObject({ name: 'İzmir → Gebze', km: 470, mode: 'kara' })
    const s = { ...S, shipments: [ship()] }; expect(problem(s, 'guzergah', { ...records(s, 'guzergah')[0], mode: 'deniz' })).toContain('değişmez'); expect(problem(s, 'guzergah', { ...records(s, 'guzergah')[0], km: 0 })).toContain('Mesafe')
  })
  it('SAP listesinin türü şaşmaz', () => {
    expect(guessKind(['LIFNR', 'NAME1', 'LAND1'])).toBe('tedarikci'); expect(guessKind(['TDLNR', 'NAME1'])).toBe('nakliyeci'); expect(guessKind(['ROUTE', 'Çıkış', 'Varış', 'DISTZ'])).toBe('guzergah')
  })
})

const T = shipmentTemplate(2026, '1010', 'Gebze Fabrikası'), rowsOf = (head: string[], rows: unknown[][]) => rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]]))), map = (head: string[], x: Partial<ShipMap> = {}): ShipMap => ({ cols: guessShipColumns(head), fixed: {}, vehicles: {}, km: {}, ...x })
describe("Excel'den alma", () => {
  it('örnek dosya hatasız okunur, çok ayaklı sevkiyat tek kayıt olur', () => {
    expect(Object.values(guessShipColumns(T.head)).sort()).toEqual(T.head.slice().sort()); const p = planShipments(S, rowsOf(T.head, T.rows), map(T.head)); expect(p.items.map(i => i.message ?? i.status)).toEqual(['yeni', 'yeni', 'yeni', 'yeni']); const s = applyShipments(S, p, uid), [a, b, c, d] = s.shipments
    expect(a).toMatchObject({ direction: 'gelen', partnerId: 'p', date: '2026-01-12' }); expect(b.legs).toHaveLength(3); expect(b.party).toBe('Musterman GmbH'); expect(c.payer).toBe('musteri'); expect(d.legs[0]).toMatchObject({ own: true, fuel: 42, fuelId: 'diesel-car' })
    // Çıktı aynen geri alınınca hiçbir şey değişmez
    const [x] = shipmentSheets(s, F, s.shipments), again = planShipments(s, rowsOf(x.head, x.rows), map(x.head)); expect(again.items.map(i => i.message ?? i.status)).toEqual(['ayni', 'ayni', 'ayni', 'ayni'])
    const back = planShipments(s, rowsOf(T.head, T.rows.map((r, i) => i ? r : r.map((v, k) => k === 6 ? 25 : v))), map(T.head)); expect(back.items.map(i => i.status)).toEqual(['guncel', 'ayni', 'ayni', 'ayni']); expect(applyShipments(s, back, uid).shipments).toHaveLength(4)
  })
  it('SAP sütunları: yön yerlerden, ödeyen teslim şeklinden, kalemler toplanır', () => {
    const head = ['TKNUM', 'WADAT_IST', 'BTGEW', 'GEWEI', 'ROUTE', 'VSART', 'KUNNR', 'INCO1', 'MATNR'], cols = guessShipColumns(head); expect(cols).toMatchObject({ no: 'TKNUM', date: 'WADAT_IST', weight: 'BTGEW', unit: 'GEWEI', route: 'ROUTE', vehicle: 'VSART', party: 'KUNNR', payer: 'INCO1', item: 'MATNR' })
    const s: AppState = { ...S, routes: [...S.routes, { id: 'z', code: 'TR0001', name: 'Gebze → Ankara', origin: 'Gebze', destination: 'Ankara', mode: 'kara', km: 400 }] }, row = (m: string, w: string, x = {}) => ({ TKNUM: '0000123', WADAT_IST: '20260304', BTGEW: w, GEWEI: 'KG', ROUTE: 'TR0001', VSART: '01 Karayolu', KUNNR: 'Acme', INCO1: 'FCA', MATNR: m, ...x })
    const p = planShipments(s, [row('A', '1200.5'), row('B', '799.5'), row('B', '799.5')], map(head)); expect(p.repeated).toBe(1); expect(p.items[0]).toMatchObject({ status: 'yeni', rows: [1, 2, 3], draft: { direction: 'giden', payer: 'musteri', siteId: 'g', tons: 2, date: '2026-03-04', party: 'Acme', legs: [{ km: 400 }] } })
  })
  it('eksik mesafe bir kez sorulur, bilinmeyen araç eşlenir', () => {
    const head = ['Sevkiyat no', 'Tarih', 'Nereden', 'Nereye', 'Araç', 'Ağırlık (kg)'], rows = rowsOf(head, [['1', '01.02.2026', 'Gebze', 'Adana', 'Tır', '10000'], ['2', '01.02.2026', 'Gebze', 'Adana', 'Tır', '12000'], ['3', '01.02.2026', 'Konya', 'Gebze', 'Zeplin', '1000'], ['4', '01.02.2026', 'Gebze', 'Konya', 'Tır', '1000']])
    const p = planShipments(S, rows, map(head)); expect(p.items.map(i => i.status)).toEqual(['hata', 'hata', 'hata', 'yeni']); expect(p.missing).toMatchObject([{ origin: 'Gebze', destination: 'Adana', count: 2 }]); expect(p.unknown).toEqual(['Zeplin']); expect(p.items[3].draft!.legs[0].km).toBe(600)
    const q = planShipments(S, rows, map(head, { km: { [p.missing[0].key]: 940 }, vehicles: { Zeplin: 'arac-ucak-ic' } })); expect(q.missing.map(m => m.mode)).toEqual(['hava']); expect(q.items.map(i => i.status)).toEqual(['yeni', 'yeni', 'hata', 'yeni']); expect(q.items[0].draft!.tons).toBe(10)
  })
  it('tarih, araç adı ve belirsiz sayı', () => {
    expect([parseDay('3.4.2026'), parseDay('2026-04-03T00:00:00'), parseDay(46115), parseDay('04.2026'), parseDay('31.02.2026'), parseDay('x')]).toEqual(['2026-04-03', '2026-04-03', '2026-04-03', '2026-04-01', null, null])
    const v = (t: string) => VEHICLES.find(x => x.id === guessVehicle(t, VEHICLES))?.code; expect(['TIR', 'Kamyon', 'gemi', 'Frigo tır', 'Kamyonet', 'demiryolu', 'Uçak', 'tren', 'KMY-17', 'araba'].map(v)).toEqual(['TIR-33P', 'KARA', 'GEMI-KNT', 'TIR-SGK', 'KMT', 'TREN', 'UCAK', 'TREN', 'KMY-17', undefined])
    const head = ['Sevkiyat no', 'Tarih', 'Nereden', 'Nereye', 'Araç', 'Ağırlık, t']; expect(planShipments(S, rowsOf(head, [['1', '01.02.2026', 'Konya', 'Gebze', 'Tır', '1.200']]), map(head)).items[0].message).toContain('iki türlü')
  })
  it('on bin satır hızlı okunur', () => {
    const head = T.head, rows = rowsOf(head, Array.from({ length: 10000 }, (_, i) => T.rows[0].map((v, k) => k === 0 ? `H-${i}` : v))), t = performance.now(), s = applyShipments(S, planShipments(S, rows, map(head)), uid); expect(s.shipments).toHaveLength(10000); expect(s.routes).toHaveLength(3); computeRows(s, F); expect(performance.now() - t).toBeLessThan(3000)
  })
})
