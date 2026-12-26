import { describe, expect, it } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { computeRows } from '../src/engine/calc'
import { buildUrl } from '../src/engine/sync'
import { applyShipments, planShipments } from '../src/engine/tasima'
import { decideShipments, describeShipments, explode, looksShipped, S4_SHIP, shipColumns, shipOptions, startShipMap } from '../src/engine/tasimaCekme'
import type { AppState, Connection, ShipMap } from '../src/engine/types'
import { applyMaster, guessColumns, planMaster } from '../src/engine/master'
// @ts-expect-error düz JavaScript modülü
import { answer } from '../deneme-sunucusu/deneme-sunucusu.cjs'

const F = new Map(FACTORS.map(f => [f.id, f])), e = emptyState(), NOW = new Date(2026, 5, 20); let n = 0
const uid = () => `u${++n}`
const S: AppState = { ...e, company: { ...e.company, year: 2026 }, sites: [{ id: 'g', code: '1010', name: 'Gebze Fabrikası', city: '', country: 'TR', share: 100 }, { id: 'm', code: '1020', name: 'Manisa Deposu', city: '', country: 'TR', share: 100 }], partners: [{ id: 'p', code: '300010', name: 'Örnek Metal', country: 'TR' }],
  products: [], routes: [{ id: 'r', code: 'TR01', name: 'Gebze → Ankara', origin: 'Gebze', destination: 'Ankara', mode: 'kara', km: 400 }, { id: 'd', code: 'TR02', name: 'Gebze → Hamburg', origin: 'Gebze', destination: 'Hamburg', mode: 'deniz', km: 6400 }] }
const C: Connection = { id: 'c', name: 'SAP', type: 'odata', url: `https://s4${S4_SHIP.giden}`, auth: 'none', ships: true }
const item = (Material: string, w: string, x = {}) => ({ Plant: '1010', Material, ItemGrossWeight: w, ItemWeightUnit: 'KG', ...x })
const dn = (no: string, items: object[], x = {}) => ({ __metadata: { type: 'x' }, DeliveryDocument: no, ActualGoodsMovementDate: `/Date(${Date.UTC(2026, 4, 3)})/`, ActualDeliveryRoute: 'TR01', IncotermsClassification: 'DAP', ShippingType: '', ShipToParty: '17100001', ReceivingPlant: '', to_DeliveryDocumentItem: { results: items }, ...x })
const rows = (list: object[]) => explode(list as never), map = (list: object[], c = C): ShipMap => startShipMap(c, shipColumns(rows(list))), opt = shipOptions({ ...C, shipMap: map([dn('1', [item('A', '1')])]) }, NOW)
const plan = (list: object[], s = S, x: Partial<ShipMap> = {}, o = opt) => planShipments(s, rows(list), { ...map(list), ...x }, o)

describe('SAP teslimatları', () => {
  it('kalemler açılır, ağırlıkları toplanır, sütunlar kendiliğinden bulunur', () => {
    const list = [dn('80000001', [item('A', '12000.500'), item('B', '7999.500')])]; expect(map(list)).toMatchObject({ fixed: { direction: 'giden' }, cols: { no: 'DeliveryDocument', date: 'ActualGoodsMovementDate', route: 'ActualDeliveryRoute', payer: 'IncotermsClassification', party: 'ShipToParty', toSite: 'ReceivingPlant', site: 'to_DeliveryDocumentItem.Plant', item: 'to_DeliveryDocumentItem.Material', weight: 'to_DeliveryDocumentItem.ItemGrossWeight', unit: 'to_DeliveryDocumentItem.ItemWeightUnit' } })
    expect(plan(list).items[0]).toMatchObject({ status: 'yeni', draft: { no: '80000001', date: '2026-05-03', direction: 'giden', siteId: 'g', party: '17100001', tons: 20, conn: 'c', source: 'api', legs: [{ origin: 'Gebze', destination: 'Ankara', km: 400, vehicleId: 'arac-kara' }] } })
    expect(looksShipped(shipColumns(rows(list)))).toBe(true); expect(looksShipped(['Donem', 'Tesis', 'Kaynak', 'Miktar', 'Birim'])).toBe(false)
  })
  it('başlıktaki ağırlık kalem sayısı kadar katlanmaz, aynı iki parti tek sayılmaz, sıfır ağırlıklı ana kalem atlanır', () => {
    const head = { HeaderGrossWeight: '20000.000', HeaderWeightUnit: 'KG' }, list = [dn('1', [{ Material: 'A' }, { Material: 'B' }, { Material: 'C' }], head)]; expect(plan(list, S, {}).items[0]).toMatchObject({ status: 'yeni', draft: { tons: 20 } })
    expect(plan([dn('1', [item('A', '0.000'), item('A', '5000.000'), item('A', '5000.000')])]).items[0].draft!.tons).toBe(10); expect(plan([dn('1', [item('A', '5000.000'), item('A', '5000.000')])]).repeated).toBe(0)
    // Düz satırda aynı ağırlığın bütün kalemlerde yinelenmesi kullanıcıya sorulur
    const f = ['A', 'B'].map(MATNR => ({ VBELN: '1', WADAT_IST: '20260503', BTGEW: 20000, GEWEI: 'KG', ROUTE: 'TR01', MATNR })), p = planShipments(S, f, startShipMap({ ...C, url: 'x' }, shipColumns(f)), opt); expect(p.flat).toBe(1)
  })
  it('araç yazmıyorsa güzergâhın taşıma yolu geçerlidir, başka tesisimize giden tesisler arasıdır', () => {
    expect(plan([dn('1', [item('A', '1000')], { ActualDeliveryRoute: 'TR02' })], S, { fixed: { direction: 'giden', vehicle: 'arac-kmt' } }).items[0].draft!.legs[0].vehicleId).toBe('arac-gemi-knt'); expect(plan([dn('1', [item('A', '1000')])], S, { fixed: { direction: 'giden', vehicle: 'arac-kmt' } }).items[0].draft!.legs[0].vehicleId).toBe('arac-kmt')
    expect(plan([dn('1', [item('A', '1000')], { ReceivingPlant: '1020' })]).items[0].draft).toMatchObject({ direction: 'tesisler', siteId: 'g' }); expect(plan([dn('1', [item('A', '1000')], { ReceivingPlant: '1010' })]).items[0].draft!.direction).toBe('giden')
  })
  it('bilinmeyen güzergâh kodu bir kez sorulur ve ana veriye o kodla girer', () => {
    const list = [dn('1', [item('A', '1000')], { ActualDeliveryRoute: 'TR99' }), dn('2', [item('A', '1000')], { ActualDeliveryRoute: 'TR99' })], p = plan(list); expect(p.codes).toEqual([{ code: 'TR99', count: 2, site: 'Gebze Fabrikası', inbound: false }]); expect(p.items.map(i => i.status)).toEqual(['hata', 'hata'])
    const q = plan(list, S, { routes: { tr99: { origin: 'Gebze', destination: 'Adana', km: 900 } } }), s = applyShipments(S, q, uid); expect(s.routes[2]).toMatchObject({ code: 'TR99', name: 'Gebze → Adana', km: 900 }); expect(s.shipments).toHaveLength(2); expect(plan(list, s).items.map(i => i.status)).toEqual(['ayni', 'ayni'])
    // Güzergâhı hiç olmayan teslimatta tesis ile müşteri arası sorulur
    expect(plan([dn('1', [item('A', '1000')], { ActualDeliveryRoute: '' })], S, { fixed: { direction: 'giden', vehicle: 'arac-kara' } }).missing).toMatchObject([{ origin: 'Gebze Fabrikası', destination: '17100001', count: 1 }])
  })
  it('yeni nakliyeci ana veriye eklenir', () => {
    const list = [dn('1', [item('A', '1000')], { Tdlnr: '0000400010' }), dn('2', [item('A', '1000')], { Tdlnr: '0000400010' })], p = plan(list), s = applyShipments(S, p, uid); expect(p.carriers).toEqual(['0000400010']); expect(s.carriers).toHaveLength(1); expect(s.shipments.every(x => x.legs[0].carrierId === s.carriers[0].id)).toBe(true)
    expect(applyMaster(s, 'nakliyeci', planMaster(s, F, 'nakliyeci', [{ TDLNR: '400010', NAME1: 'Örnek Lojistik' }], guessColumns('nakliyeci', ['TDLNR', 'NAME1'])), uid).carriers.map(c => c.name)).toContain('Örnek Lojistik')
  })
})

describe('eşitleme', () => {
  const list = [dn('1', [item('A', '1000')]), dn('2', [item('A', '2000')])], first = applyShipments(S, plan(list), uid), conn: Connection = { ...C, shipMap: map(list), schedule: { every: 'gun', at: '06:00', day: 1, months: 3, current: false, approve: false, since: '' } }, decide = (l: object[], s = first, c = conn) => decideShipments(s, c, rows(l), NOW)
  it('elle eklenen yakıt ve araç bilgisi sonraki çekmede korunur, SAP alanı SAP değerine döner', () => {
    const s: AppState = { ...first, shipments: first.shipments.map((x, i) => i ? x : { ...x, tons: 9, note: 'not', legs: [{ ...x.legs[0], vehicleId: 'arac-kmt', fuelId: 'diesel-car', fuel: 30, km: 420 }] }) }, p = plan(list, s); expect(p.items.map(i => i.status)).toEqual(['guncel', 'ayni'])
    expect(applyShipments(s, p, uid).shipments[0]).toMatchObject({ tons: 1, note: 'not', legs: [{ vehicleId: 'arac-kmt', fuel: 30, km: 420 }] })
  })
  it('elle ya da başka bağlantıdan girilene dokunmaz, istenirse devralır', () => {
    const s: AppState = { ...first, shipments: first.shipments.map(x => ({ ...x, conn: undefined })) }, p = plan(list, s); expect(p.items.map(i => i.status)).toEqual(['cakisma', 'cakisma']); expect(applyShipments(s, p, uid).shipments).toEqual(s.shipments)
    const q = plan(list, s, {}, { ...opt, take: true }); expect(q.items.map(i => i.status)).toEqual(['guncel', 'guncel']); const t = applyShipments(s, q, uid); expect(t.shipments).toHaveLength(2); expect(t.shipments.every(x => x.conn === 'c')).toBe(true)
  })
  it('kaynakta silinen yalnızca çekilen aralıkta aranır; silinir ya da elle girilmiş gibi kalır', () => {
    const p = plan([list[0]], first); expect(p.items.map(i => i.status)).toEqual(['ayni', 'silinecek']); expect(applyShipments(first, p, uid).shipments).toHaveLength(1); const k = applyShipments(first, p, uid, true); expect(k.shipments).toHaveLength(2); expect(k.shipments[1].conn).toBeUndefined()
    expect(plan([list[0]], { ...first, shipments: first.shipments.map(x => ({ ...x, date: '2025-05-03' })) }).items.map(i => i.status)).not.toContain('silinecek'); expect(shipOptions({ ...C, url: 'https://s4/x' }, NOW).span).toBeUndefined()
  })
  it('otomatik çekme: temiz olan yazılır, eksik olan bekler, şüpheli olan bütünüyle durur', () => {
    const three = [...list, dn('3', [item('A', '500')])], ok = decide(three); expect(ok).not.toHaveProperty('hold'); expect('ships' in ok && describeShipments(ok.ships)).toBe('1 yeni sevkiyat'); expect('ships' in ok && ok.wait).toBeFalsy()
    const part = decide([...three, dn('4', [item('A', '500')], { ActualDeliveryRoute: 'YOK' })]); expect(part).toMatchObject({ wait: '1 sevkiyat bilgi bekliyor. Güzergâh ana veride yok: "YOK"' }); expect('ships' in part && applyShipments(first, part.ships, uid).shipments).toHaveLength(3)
    const hold = (l: object[], c = conn) => { const d = decide(l, first, c); return 'hold' in d ? d.hold : '' }
    expect(hold([list[0]])).toContain('1 sevkiyat artık kaynakta yok'); expect(hold([dn('1', [item('A', '9000')]), list[1]])).toContain("%50'den fazla"); expect(hold(three, { ...conn, schedule: { ...conn.schedule!, approve: true } })).toBe('1 sevkiyat onayınızı bekliyor'); expect(hold(three, { ...conn, shipMap: undefined })).toContain('eşlenmedi')
    expect(hold(three.map(({ ActualDeliveryRoute: _, ...x }: Record<string, unknown>) => x) as never)).toContain('Beklenen sütun gelmedi: ActualDeliveryRoute'); expect(hold([dn('7', [item('A', '5')], { ActualDeliveryRoute: 'YOK' })])).toContain('Hiçbir sevkiyat')
    expect(decide([], first)).toHaveProperty('hold')
  })
  it('ilk çekme bir yıl, sonrakiler takvimdeki aralık; bugüne kadar', () => {
    const range = (c: Connection) => decodeURIComponent(buildUrl(c, NOW)).match(/datetime'([^']+)'/g); expect(range(C)).toEqual(["datetime'2025-06-01T00:00:00'", "datetime'2026-06-20T23:59:59'"]); expect(range(conn)![0]).toBe("datetime'2026-03-01T00:00:00'")
  })
})

it('deneme sunucusunun standart servisi baştan sona okunur', () => {
  const get = (path: string) => { let u: string | undefined = `http://127.0.0.1:1${path}`; const out: object[] = []; while (u) { const d: { results: object[]; __next?: string; __count: string } = JSON.parse(answer(new URL(u)).body).d; out.push(...d.results); u = d.__next } return out }
  const m = (s: AppState, k: 'guzergah' | 'tedarikci', set: string) => { const r = get(`/sap/opu/odata/sap/ZANAVERI_SRV/${set}Set`) as never[], p = planMaster(s, F, k, r, guessColumns(k, Object.keys(r[0])), { dot: true }); expect(p.every(x => x.status === 'yeni')).toBe(true); return applyMaster(s, k, p, uid) }
  let s = m(m(S, 'guzergah', 'Guzergah'), 'tedarikci', 'Tedarikci')
  for (const k of ['giden', 'gelen'] as const) { const c = { ...C, id: k, url: `http://127.0.0.1:1${S4_SHIP[k]}` }, r = rows(get(new URL(buildUrl(c, new Date(2026, 11, 31))).href.replace('http://127.0.0.1:1', ''))), p = planShipments(s, r, startShipMap(c, shipColumns(r)), shipOptions(c, new Date(2026, 11, 31))); expect(p.items.filter(i => i.status !== 'yeni')).toEqual([]); expect(p.items).toHaveLength(120); s = applyShipments(s, p, uid) }
  expect(s.shipments).toHaveLength(240); expect(new Set(computeRows(s, F, { year: 2026 }).map(r => r.factor.s3cat))).toEqual(new Set([4, 9])); expect(s.shipments.filter(x => x.direction === 'gelen').every(x => x.partnerId)).toBe(true)
})
