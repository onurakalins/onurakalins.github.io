import { readdirSync, readFileSync } from 'node:fs'
import { AUTH_SCHEMA } from './sahte-auth'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { finishedSample, results } from '../src/data/ornek'
import { computeRows, sumRows } from '../src/engine/calc'
import { applyChanges, countChanges, diffTables, fromTables, received, TABLE_NAMES, toTables, type Tables } from '../src/engine/veritabani'
import type { AppState, Factor } from '../src/engine/types'
// @ts-expect-error düz JavaScript modülü
import { createServer } from '../supabase/functions/yaprak-veri/sunucu.js'
// @ts-expect-error düz JavaScript modülü
import { createData } from '../electron/veri.cjs'

const fmap = (s: AppState) => new Map<string, Factor>([...FACTORS.map(f => s.factorOverrides[f.id] ? { ...f, ...s.factorOverrides[f.id] } as Factor : f), ...s.customFactors].map(f => [f.id, f])), tables = (s: AppState) => toTables(s, fmap(s))
const BOX = ['A', 'B'].map(c => c.repeat(43)), logs: any[] = []
let db: PGlite, server: (r: Request) => Promise<Response>, online = true, calls: any[] = []
const q = async (t: string, p?: unknown[]) => (await db.query(t, p as any)).rows as any[]
const raw = async (b: unknown) => { const r = await server(new Request('http://x', { method: 'POST', body: JSON.stringify(b) })); return { status: r.status, ...await r.json() } }
/** Boş, null ve eksik alanı aynı sayar */
const clean = (v: any): any => Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)]).filter(([, x]) => x !== undefined && x !== null && x !== '').sort(([a], [b]) => a < b ? -1 : 1)) : v

/** Kendi dosyası ve belleği olan bir program */
async function pc(box: string, start: AppState | null, meta: any = { on: true }) {
  let file: any = structuredClone(meta); const last = new Map<string, string>(), secrets: any[] = [], rows: any[] = []
  const d = createData({ read: () => structuredClone(file), write: (x: any) => { file = structuredClone(x) }, url: () => 'https://x.supabase.co', rows: () => rows, last: { read: (id: string) => last.get(id) ?? null, write: (id: string, t: string) => last.set(id, t), remove: (id: string) => last.delete(id) },
    remote: async (op: string, a: any) => { if (!online) throw new Error("Supabase'e ulaşılamadı."); calls.push({ op, ...a }); const r = await raw({ op, kutu: box, ...a }); if (r.hata) throw new Error(r.hata); return r.deger } })
  const copy = async (x: any) => structuredClone(await x)
  vi.stubGlobal('window', { yaprak: { onFlush() {}, onLock() {}, onForms() {}, load: async () => ({ state: start && structuredClone(start) }), save: async () => {}, logPut: async () => {}, auth: { state: async () => ({ user: null }) }, setSecret: async (id: string, v: string) => { secrets.push([id, v]) },
    dataInfo: () => copy(d.info()), dataTurn: async (v: boolean) => d.turn(v), dataList: () => copy(d.list()), dataBase: async (id: string) => d.base(id), dataBaseSave: async (id: string, t: string) => d.baseSave(id, t), dataSync: (id: string, c: any, r: boolean) => copy(d.sync(id, JSON.parse(JSON.stringify(c)), r)), dataLog: (id: string) => d.log(id), dataLogList: (id: string) => copy(d.logList(id)), dataRemove: (id: string) => d.remove(id) } })
  vi.resetModules(); const store = await import('../src/store'), es = await import('../src/esitleme'); await store.load()
  return { ...es, store, get: () => store.getState(), set: (fn: (s: AppState) => AppState) => store.update(fn), secrets, rows, file: () => file, last }
}
const qty = (n: number) => (s: AppState) => ({ ...s, activities: s.activities.map((a, i) => i ? a : { ...a, quantity: n }) })

beforeAll(async () => {
  db = new PGlite(); await db.exec(AUTH_SCHEMA); await db.exec('create role anon; create role authenticated; alter default privileges in schema public grant all on tables to anon, authenticated')
  const dir = new URL('../supabase/migrations/', import.meta.url); for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
}, 60000)
afterAll(() => db.close())
beforeEach(async () => {
  logs.length = 0; calls = []; online = true; await q('delete from public.sirketler'); await q('delete from yaprak.veri_sahipleri'); await q('delete from yaprak.form_kutulari')
  for (const b of BOX) await q(`insert into yaprak.form_kutulari (ozet, son_bakis) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), now())`, [b])
  server = createServer({ tx: (fn: any) => db.transaction(t => fn(async (a: string, b: any) => (await t.query(a, b)).rows)), log: (...a: unknown[]) => logs.push(a) })
})
const sample = () => finishedSample('http://127.0.0.1')
/** Her türden kaydı ve isteğe bağlı bütün alanları dolu bir şirket */
const full = (): AppState => {
  const s = sample(), [m0, m1] = s.materials, map = { target: 'faaliyet' as const, fields: { quantity: 'Miktar' }, values: { factor: { Gaz: 'ng-m3' }, site: {}, product: {} }, fixed: { site: s.sites[0].id }, decimal: ',' as const }
  return { ...s, demo: false, company: { ...s.company, contact: 'Ayşe, 0216', baseline: { s1: 10.5, s2: 20, s3: 0 }, baseYearReason: 'İlk tam yıl', target: { year: 2035, s12pct: 50, s3pct: 0 }, revenueMTRY: 12.5, employees: 40, consolidation: 'sermaye', gwp: 'AR5' },
    sites: s.sites.map((x, i) => i ? x : { ...x, address: 'Yol 1', unlocode: 'TRGEB', lat: '40.8', lon: '29.4', share: 80 }), partners: s.partners.map(x => ({ ...x, contact: 'ornek@ornek.invalid' })), materials: [{ ...m0, perUnit: 1.25 }, ...s.materials.slice(1)],
    packs: [{ id: 'pk', name: 'Paket', source: 'Kaynak', year: 2024, version: '1', file: 'a.xlsx', at: '2026-01-02T03:04:05.678Z' }],
    customFactors: [...s.customFactors, { id: 'pf', name: 'Paket faktörü', group: 'G', scope: 3, s3cat: 4, unit: 'km', basis: { kind: 'direct', co2e: 0.123456789, gj: 0.5, gas: 'CO2' }, source: 'K', year: 2024, verification: 'paket', packId: 'pk', code: 'K-1', aliases: ['bir', 'iki'], energy: 'heat' },
      { id: 'gz', name: 'Gaz', group: 'Kaçak', scope: 1, unit: 'kg', basis: { kind: 'gas', mix: { 'HFC-32': 0.5, 'HFC-125': 0.5 } }, source: '', year: 2026, verification: 'kullanici' }, { id: 'by', name: 'Biyo', group: 'Y', scope: 1, unit: 't', basis: { kind: 'fuel', ncv: 15.6, co2: 112, ch4: 30, n2o: 4, biogenic: true }, source: 'S', year: 2026, verification: 'standart', energy: 'fuel' },
      { id: 'td', name: 'Beyan', group: 'T', scope: 3, s3cat: 1, unit: 't', basis: { kind: 'direct', co2e: 900 }, source: 'B', year: 2026, verification: 'tedarikci', supplier: { materialId: m1.id, partnerId: s.partners[0].id, from: '2026-01', to: '2026-12', method: 'hesap', boundary: 'kismi', transport: false, docType: 'EPD', docNo: '7', verifier: 'V', country: 'DE', installation: 'F', cn: '7601', seeDirect: 1.5, seeIndirect: 0, calc: 'a+b', file: 'x.pdf', approvedAt: '2026-05-01T00:00:00.000Z' } }],
    factorOverrides: { 'ng-m3': { basis: { kind: 'fuel', ncv: 0.036, co2: 56.1, ch4: 1, n2o: 0.1 }, source: 'Fatura', year: 2026, verification: 'kullanici' } },
    activities: s.activities.map((a, i) => i ? a : { ...a, note: 'not', ref: 'F-1', marketFactor: 0, batchId: 'b1', conn: 'c1', partial: true }), readings: s.readings.map((a, i) => i ? a : { ...a, batchId: 'b1', conn: 'c1', partial: true, source: 'excel' }),
    flows: s.flows.map(f => ({ ...f, nodes: f.nodes.map((x, i) => i ? x : { ...x, manualKg: 0, quantity: 5, qtyMode: 'elle' as const, icon: 'flame' }) })),
    vehicles: [{ id: 'arac-tren', code: 'TREN', name: 'Yük treni', mode: 'demir', burn: 0.02, upstream: null, source: 'Kuruluşun değeri' }, { id: 'av', code: 'E-1', name: 'Elektrikli tır', mode: 'kara', burn: 0, upstream: 0.03, source: 'Ölçüm 2026' }], carriers: [{ id: 'nk', code: '900', name: 'Lojistik', country: 'TR', contact: 'a@ornek.invalid' }],
    routes: [{ id: 'g1', code: 'G-001', name: 'Gebze → Ambarlı', origin: 'Gebze', destination: 'Ambarlı', mode: 'kara', km: 75.5, originAt: [29.4312, 40.8021] }, { id: 'g2', code: 'G-002', name: 'Ambarlı → Hamburg', origin: 'Ambarlı', destination: 'Hamburg', mode: 'deniz', km: 5900 }],
    trucks: [{ id: 't1', plate: '34 ABC 123', name: '34 ABC 123', own: 'kiralik', from: '2026-07-01', to: '2027-06-30', vehicleId: 'av', siteId: s.sites[0].id, past: [{ own: 'nakliyeci', fuelBy: 'biz', to: '2026-06-30' }] }, { id: 't2', plate: '06 XYZ 45', name: '06 XYZ 45', own: 'nakliyeci', fuelBy: 'biz', siteId: s.sites[0].id, carrierId: 'nk' }],
    fuelLogs: [{ id: 'y1', code: '34ABC123 2026-04 diesel-car', name: '34 ABC 123, 2026-04', plate: '34 ABC 123', period: '2026-04', fuelId: 'diesel-car', quantity: 410.5, km: 1300, source: 'excel' }, { id: 'y2', code: '06XYZ45 2026-04 diesel-car', name: '06 XYZ 45, 2026-04', plate: '06 XYZ 45', period: '2026-04', fuelId: 'diesel-car', quantity: 90, source: 'api' }, { id: 'y3', code: '34KMS1 2026-04 diesel-car', name: '34KMS1, 2026-04', plate: '34KMS1', period: '2026-04', fuelId: 'diesel-car', quantity: 5, source: 'elle' }],
    shipments: [{ id: 'sv1', no: 'S-1', date: '2026-03-04', direction: 'giden', siteId: s.sites[0].id, party: 'Müşteri', productId: s.products[0].id, tons: 22.5, payer: 'musteri', source: 'excel', note: 'not', conn: 'ornek-sevkiyat', legs: [{ id: 'a1', routeId: 'g1', vehicleId: 'av', km: 80, own: true, fuelId: 'diesel-car', fuel: 30 }, { id: 'a2', routeId: 'g2', vehicleId: 'arac-gemi-knt', carrierId: 'nk', carrierKg: 2000, carrierFull: true }] },
      { id: 'sv2', no: 'S-2', date: '2026-04-05', direction: 'gelen', siteId: s.sites[0].id, partnerId: s.partners[0].id, materialId: m0.id, tons: 10, source: 'elle', legs: [{ id: 'a3', routeId: 'g1', vehicleId: 'arac-tir-33p' }] }, { id: 'sv3', no: 'S-3', date: '2026-04-06', direction: 'gelen', siteId: s.sites[0].id, tons: 8, source: 'api', legs: [{ id: 'a4', routeId: 'g1', vehicleId: 'av', plate: '34 ABC 123', trip: '7001' }, { id: 'a5', routeId: 'g2', vehicleId: 'arac-gemi-knt', plate: '34KMS1', own: false }] }],
    cbam: { operator: 'İşletmeci', regNo: '1', installationSiteId: s.sites[0].id, registryId: 'R', verifier: 'D', certPrice: 70.25, gridFactor: 0, goods: s.cbam.goods.map(g => ({ ...g, exportedT: 5, defaultValue: 0, benchmark: 1.5, carbonPricePaid: 3, nameEn: 'Profile', routeEn: 'Extrusion', precursors: [{ id: 'p1', name: 'Kütük', nameEn: 'Billet', cn: '7601', country: 'DE', ratio: 1.05, seeDirect: 1, seeIndirect: 0.5, basis: 'gercek', installation: 'X' }, { id: 'p2', name: 'Levha', cn: '7606', country: 'TR', ratio: 0, seeDirect: 0, seeIndirect: 0, basis: 'varsayilan' }] })) },
    connections: [...s.connections, { id: 'mi', name: 'MII', type: 'mii', url: 'https://mii.local', queryTemplate: 'P/Q', params: 'Param.1=1\nRowCount=5', auth: 'basic', username: 'u', rowPath: 'd.results', mapping: map, lastRun: '2026-02-03T04:05:06.000Z', lastStatus: 'tamam', lastLevel: 'ok', lastAuto: '2026-02-03T04:05:06.000Z', paused: 'şifre', masterKnown: true, schedule: { every: 'gun', at: '06:30', day: 1, months: 3, current: false, approve: true, since: '2026-01-01T00:00:00.000Z', pc: 'x' }, log: [{ at: '2026-02-03T04:05:06.000Z', auto: true, level: 'ok', text: 't' }] }],
    mappings: [{ id: 'es', name: 'dosya', columns: ['B', 'A'], mapping: map }], batches: [{ id: 'b2', at: '2026-03-01T00:00:00.000Z', name: 'yeni', source: 'excel', target: 'okuma', rows: 1, skipped: 0 }, { id: 'b1', at: '2026-02-01T00:00:00.000Z', name: 'eski', source: 'api', target: 'faaliyet', rows: 3, skipped: 2 }],
    gri: { edition: '2016', notes: { '305-1': 'Açıklama\nikinci satır' } } }
}

describe('tablolar ile program arasındaki çeviri', () => {
  it.each([['örnek', sample], ['bütün alanlar dolu', full], ['boş', emptyState]])('hiçbir bilgi kaybolmaz: %s', async (_, make) => {
    const s = make(), t = JSON.parse(JSON.stringify(tables(s))) as Tables; const back = fromTables(t, null), sorted = (x: AppState) => { const c = clean(x); for (const k of ['sites', 'materials', 'meters', 'assets', 'partners', 'customFactors', 'activities', 'products', 'flows', 'readings', 'connections', 'mappings', 'batches', 'vehicles', 'carriers', 'routes', 'shipments', 'trucks', 'fuelLogs']) c[k].sort((a: any, b: any) => a.id < b.id ? -1 : 1); for (const p of c.products) for (const l of p.lines) if (l.materialId) delete l.factorId; return c }
    expect(sorted(back)).toEqual(sorted(s)); expect(countChanges(diffTables(t, tables(back)))).toBe(0); if (s.activities.length) expect(results(back, fmap(back))).toEqual(results(s, fmap(s)))
    // Değişen bir şey yoksa programdaki nesne aynen kalır
    expect(fromTables(t, s, tables(s))).toBe(s)
  })
  it('tablodaki sütun adları programın yazdıklarıyla aynı', async () => {
    const t = tables(full()); for (const n of TABLE_NAMES) { const cols = (await q(`select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1`, [n])).map(x => x.c).filter(c => c !== 'sirket_id').sort(); expect(t[n].length, n).toBeGreaterThan(0); for (const row of t[n]) expect(Object.keys(row).sort(), n).toEqual(cols) }
  })
  it('bozuk ve eksik satırlar programı bozmaz', () => {
    const s = fromTables({ tesisler: [{ id: 't' }], urunler: [{ id: 'u' }], urun_receteleri: [{ id: 'r', urun_id: 'u', asama: 'yok' }], enerji_akislari: [{ id: 'a' }], akis_adimlari: [{ id: 'n', akis_id: 'a' }], faaliyetler: [{ id: 'f', donem: '2026-13', miktar: 1 }, { id: 'g', donem: '2026-01', miktar: 'x' as never }], baglantilar: [{ id: 'b' }], emisyon_faktorleri: [{ id: 'e', kg_co2e_birim: 2, kapsam: 1 }] } as never, null)
    expect(s.activities).toHaveLength(1); expect(s.activities[0]).toMatchObject({ quantity: 0, factorId: '', source: 'elle' }); expect(s.products[0].lines[0].stage).toBe('hammadde'); expect(s.customFactors[0].basis).toEqual({ kind: 'direct', co2e: 2 }); expect(() => tables(s)).not.toThrow()
  })
  it('adresteki anahtar tabloya yazılmaz, bu bilgisayardaki adres bozulmaz', () => {
    const s = { ...sample() }; s.connections = [{ id: 'x', name: 'X', type: 'rest', url: 'https://a:gizli1@h/x?token=gizli2&b=1', auth: 'none', params: 'password=gizli3' }]
    const t = tables(s); expect(JSON.stringify(t)).not.toContain('gizli'); const n = fromTables({ ...t, baglantilar: [{ ...t.baglantilar[0], ad: 'Yeni ad' }] }, s, t).connections[0]; expect(n).toMatchObject({ name: 'Yeni ad', url: s.connections[0].url, params: 'password=gizli3' })
  })
})

describe('Supabase ile eşitleme', () => {
  it('ilk taşımada bütün kayıtlar yazılır, toplamlar programdakiyle aynı', async () => {
    const s = full(), p = await pc(BOX[0], s); await p.sync(true); expect(logs).toEqual([]); const t = tables(p.get())
    for (const n of TABLE_NAMES) expect((await q(`select count(*)::int n from public.${n}`))[0].n, n).toBe(t[n].length)
    const o = await pc(BOX[0], sample()); await o.sync(true); const r = Object.fromEntries(results(o.get(), fmap(o.get())).map(x => [x.key, x.value])), [y] = await q('select * from public.yillik_emisyonlar where sirket_id = $1', [o.get().sirket])
    expect([y.kapsam1_ton, y.kapsam2_ton, y.kapsam3_ton, y.toplam_ton].map(Number)).toEqual([r.s1, r.s2, r.s3, r.toplam].map(v => +v.toFixed(2)))
  })
  it('sevkiyatlar hazır özetlere girer, kendi aracı girmez; panelde değişen mesafe emisyonu değiştirir', async () => {
    const a = await pc(BOX[0], { ...sample(), ...(({ vehicles, carriers, routes, shipments }) => ({ vehicles, carriers, routes, shipments }))(full()) }); await a.sync(true); const total = () => sumRows(computeRows(a.get(), fmap(a.get()), { year: 2026 })), view = async () => (await q('select kapsam1_ton::float a, kapsam3_ton::float b from public.yillik_emisyonlar where yil = 2026'))[0]
    const t = total(); expect(await view()).toEqual({ a: +(t.s1 / 1000).toFixed(2), b: +(t.s3 / 1000).toFixed(2) }); expect((await q(`select kapsam, toplama_girer from public.sevkiyat_ayaklari where id = 'sv1|a1'`))[0]).toEqual({ kapsam: 1, toplama_girer: false })
    const before = a.get().shipments; await q(`update public.guzergahlar set mesafe_km = 1000 where id = 'g1'`); await q(`update public.sevkiyatlar set tarih = '2026-05-09' where id = 'sv2'`); await a.sync(true); expect(a.get().shipments.find(x => x.id === 'sv1')).toBe(before.find(x => x.id === 'sv1')); expect(a.get().shipments.find(x => x.id === 'sv2')!.date).toBe('2026-05-09')
    expect(+(await q(`select kg_co2e from public.sevkiyat_ayaklari where id = 'sv2|a3'`))[0].kg_co2e).toBeCloseTo(10 * 1000 * .07835, 6); expect((await q(`select donem from public.sevkiyatlar where id = 'sv2'`))[0].donem).toBe('2026-05'); expect(await a.sync(true)).toBe(0)
    await q(`update public.arac_tipleri set yakma_kg_co2e_tkm = 0.5, kutuphane = null where id = 'arac-tir-33p'`); await a.sync(true); expect(a.get().vehicles.find(v => v.id === 'arac-tir-33p')!.burn).toBe(.5); expect(await a.sync(true)).toBe(0)
  })
  it('ikinci bilgisayar aynı şirketi açar, veri birebir aynı', async () => {
    const a = await pc(BOX[0], full()); await a.sync(true); const b = await pc(BOX[1], null, {}), list = await b.store.native!.dataList(); expect(list).toMatchObject([{ id: a.get().sirket, kayit: 205 }])
    await b.openCompany(list[0].id, 'x'); expect(countChanges(diffTables(tables(a.get()), tables(b.get())))).toBe(0); calls = []; expect(await b.sync(true)).toBe(0); expect(calls.map(c => [c.op, countChanges(c.degisiklik ?? {})])).toEqual([['esitle', 0]])
  })
  it('değişmeyen veri için bağlanılmaz, yalnızca değişen sütun gönderilir', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); calls = []; await a.sync(false); expect(calls).toEqual([])
    const id = a.get().materials[0].id; a.set(s => ({ ...s, materials: s.materials.map((m, i) => i ? m : { ...m, name: 'Yeni ad' }) })); await a.sync(false); expect(calls).toHaveLength(1); expect(calls[0].degisiklik).toEqual({ malzemeler: { degistir: [{ id, ad: 'Yeni ad' }] } })
  })
  it('panelde değiştirilen miktar yenileyince gelir, emisyon yeniden hesaplanıp geri yazılır', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const x = a.get().activities[0], before = (await q('select kg_co2e from public.faaliyetler where id = $1', [x.id]))[0].kg_co2e
    await q('update public.faaliyetler set miktar = miktar * 2 where id = $1', [x.id]); expect(await a.sync(true)).toBeGreaterThan(0); expect(a.get().activities[0].quantity).toBe(x.quantity * 2); expect(a.get().activities[1]).toBe(a.get().activities[1])
    expect(+(await q('select kg_co2e from public.faaliyetler where id = $1', [x.id]))[0].kg_co2e / +before).toBeCloseTo(2, 9); expect(await a.sync(true)).toBe(0)
  })
  it('panelden eklenen satır programa gelir, silinen satır programdan kalkar', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const id = a.get().sirket, n = a.get().activities.length, gone = a.get().activities[5].id
    await q(`insert into public.faaliyetler (sirket_id, donem, tesis_id, faktor_id, miktar) values ($1, '2026-05', $2, 'ng-m3', 10)`, [id, a.get().sites[0].id]); await q('delete from public.faaliyetler where id = $1', [gone])
    await q(`insert into public.urun_receteleri (sirket_id, urun_id, asama, kalem, miktar, faktor_id) values ($1, $2, 'Hammadde', 'Elle', 1, 'ng-m3')`, [id, a.get().products[0].id]); await a.sync(true)
    expect(a.get().activities).toHaveLength(n); expect(a.get().activities.some(x => x.id === gone)).toBe(false); expect(a.get().activities.at(-1)).toMatchObject({ quantity: 10, factorId: 'ng-m3', source: 'elle' }); expect((await q(`select kapsam, ay from public.faaliyetler where id = $1`, [a.get().activities.at(-1)!.id]))[0]).toEqual({ kapsam: 1, ay: 5 })
    expect(a.get().products[0].lines.at(-1)).toMatchObject({ name: 'Elle', factorId: 'ng-m3' }); expect(await a.sync(true)).toBe(0); expect((await q(`select count(*)::int n from public.urun_receteleri where kalem = 'Elle'`))[0].n).toBe(1)
  })
  it('panelden değiştirilen kütüphane faktörü kuruluşun değeri olur; programın kendi yazımı olmaz', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); expect(a.get().factorOverrides).toEqual({}); const f = FACTORS.find(x => x.basis.kind === 'direct' && a.get().activities.some(y => y.factorId === x.id))!
    await q('update public.emisyon_faktorleri set kg_co2e_birim = 7 where id = $1', [f.id]); await a.sync(true); expect(a.get().factorOverrides[f.id]).toMatchObject({ verification: 'kullanici', basis: { co2e: 7 } }); expect(await a.sync(true)).toBe(0)
    a.set(s => ({ ...s, factorOverrides: {} })); await a.sync(true); expect(a.get().factorOverrides).toEqual({}); expect((await q('select dogrulama d from public.emisyon_faktorleri where id = $1', [f.id]))[0].d).not.toBe('Kuruluşun değeri')
  })
  it('iki bilgisayar aynı kaydın farklı alanlarını değiştirirse ikisi de kalır; silinen kayıt geri gelmez', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const id = a.get().sirket!, b = await pc(BOX[1], null, {}); await b.openCompany(id, 'x'); const [m, , m2] = a.get().materials
    a.set(s => ({ ...s, materials: s.materials.map(x => x.id === m.id ? { ...x, name: 'A adı' } : x), activities: s.activities.filter(x => x.id !== s.activities[3].id) })); const gone = sample().activities[3].id
    b.set(s => ({ ...s, materials: s.materials.map(x => x.id === m.id ? { ...x, code: 'B-1' } : x.id === m2.id ? { ...x, name: 'B adı' } : x), activities: s.activities.map(x => x.id === gone ? { ...x, note: 'geç kaldı' } : x) }))
    vi.stubGlobal('window', {}); await a.sync(true); await b.sync(true); await a.sync(true)
    for (const p of [a, b]) { expect(p.get().materials.find(x => x.id === m.id)).toMatchObject({ name: 'A adı', code: 'B-1' }); expect(p.get().materials.find(x => x.id === m2.id)!.name).toBe('B adı'); expect(p.get().activities.some(x => x.id === gone)).toBe(false) }
    expect(countChanges(diffTables(tables(a.get()), tables(b.get())))).toBe(0)
  })
  it('biri tesisi silerken diğeri ona kayıt eklerse eşitleme kilitlenmez', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const b = await pc(BOX[1], null, {}); await b.openCompany(a.get().sirket!, 'x'); const site = a.get().sites[1].id, product = a.get().products[0]
    b.set(s => ({ ...s, activities: [...s.activities, { ...s.activities[0], id: 'yeni', siteId: site }], products: s.products.map(p => p.id === product.id ? { ...p, lines: [...p.lines, { ...p.lines[0], id: 'yk' }] } : p) })); a.set(s => ({ ...s, sites: s.sites.filter(x => x.id !== site), products: s.products.slice(1), cbam: { ...s.cbam, goods: [] } }))
    await a.sync(true); await b.sync(true); await a.sync(true); expect(logs).toEqual([]); for (const p of [a, b]) { expect(p.get().activities.find(x => x.id === 'yeni')).toMatchObject({ siteId: '' }); expect(p.get().products.some(x => x.id === product.id)).toBe(false) }
  })
  it('internet yokken yapılan değişiklik bekler, sonra yazılır', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); online = false; a.set(qty(77)); await expect(a.sync(true)).rejects.toThrow('ulaşılamadı'); expect(a.get().activities[0].quantity).toBe(77); expect(a.file().error).toContain('ulaşılamadı')
    // Program kapanıp açılır
    const again = await pc(BOX[0], a.get(), a.file()); for (const [k, v] of a.last) again.last.set(k, v); online = true; await again.sync(true); expect(again.get().activities[0].quantity).toBe(77); expect(+(await q('select miktar from public.faaliyetler where id = $1', [a.get().activities[0].id]))[0].miktar).toBe(77); expect(again.file().error).toBe(null)
  })
  it('istek sürerken yapılan değişiklik kaybolmaz', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); await q('update public.tesisler set ad = $1 where id = $2', ['Panelden', a.get().sites[0].id]); const job = a.sync(true); await Promise.resolve(); setTimeout(() => a.set(qty(88)), 0); await job; if (a.get().activities[0].quantity !== 88) { await new Promise(r => setTimeout(r, 5)) }
    expect(a.get().activities[0].quantity).toBe(88); expect(a.get().sites[0].name).toBe('Panelden'); await a.sync(true); expect(a.get().activities[0].quantity).toBe(88)
  })
  it('başka bir veri açılınca eski şirketin satırlarına dokunulmaz; geri alınca eskisine dönülür', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const old = a.get(), before = await q('select id, xmin::text from public.faaliyetler order by id')
    a.store.replaceState({ ...emptyState(), company: { ...emptyState().company, name: 'Boş' } }, { all: ['Veri silme', 'x'] }); await a.sync(true); expect(await q('select id, xmin::text from public.faaliyetler order by id')).toEqual(before); expect(await q('select 1 from public.sirketler')).toHaveLength(1)
    a.store.replaceState({ ...full() }, { all: ['Yedekten açma', 'x'] }); await a.sync(true); expect(a.get().sirket).not.toBe(old.sirket); expect(await q('select 1 from public.sirketler')).toHaveLength(2)
    a.store.replaceState(old, { op: 'Geri alma' }); a.set(qty(5)); await a.sync(true); expect(a.get().sirket).toBe(old.sirket); expect(+(await q('select miktar from public.faaliyetler where sirket_id = $1 and id = $2', [old.sirket, old.activities[0].id]))[0].miktar).toBe(5); expect(await q('select 1 from public.sirketler')).toHaveLength(2)
  })
  it("Supabase'den silinen şirket geri yazılmaz, veri programda kalır", async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); await raw({ op: 'sil', kutu: BOX[1], sirket: a.get().sirket }); a.set(qty(3)); await expect(a.sync(false)).rejects.toThrow('silinmiş'); expect(a.get().sirket).toBeUndefined(); expect(a.get().activities).toHaveLength(205); expect(a.file().on).toBe(false)
    expect(await q('select 1 from public.sirketler')).toHaveLength(0); await a.newCompany(); expect(await q('select 1 from public.sirketler')).toHaveLength(1)
  })
  it('0.22 sürümünün kopyası sürdürülür, o sürümün yazması artık reddedilir', async () => {
    const id = crypto.randomUUID(), t = tables(sample()); await raw({ op: 'esitle', kutu: BOX[0], sirket: id, degisiklik: { sirketler: { ekle: [{ id: 'sirket', ad: 'Eski' }] }, tesisler: { ekle: [t.tesisler[0], { id: 'artik', ad: 'Silinmiş tesis' }] } } }); await q('update yaprak.veri_sahipleri set surum = 1')
    const a = await pc(BOX[0], sample(), { on: true, sirket: id, hash: 'x', counts: {} }); await a.sync(true); expect(a.get().sirket).toBe(id); expect(a.get().sites).toHaveLength(2); expect(a.file().sirket).toBe(null); expect((await q('select count(*)::int n from public.tesisler'))[0].n).toBe(2); expect((await q('select surum from yaprak.veri_sahipleri'))[0].surum).toBe(2)
    expect((await raw({ op: 'yaz', kutu: BOX[0], sirket: id, veri: {} })).hata).toContain('programı güncelleyin')
  })
  it('kapalıyken ya da program boşken hiçbir şey gönderilmez', async () => {
    const a = await pc(BOX[0], sample(), {}); await a.sync(true); const b = await pc(BOX[0], emptyState()); await b.sync(true); expect(calls).toEqual([]); expect(b.get().sirket).toBeUndefined()
  })
  it('bağlantı başka sunucuya çevrilirse kayıtlı parola silinir; takvim kuran bilgisayara bağlanır', async () => {
    const s = full(); s.connections = s.connections.map(c => c.id === 'mi' ? { ...c, schedule: { ...c.schedule!, pc: undefined } } : c); const a = await pc(BOX[0], s); await a.sync(true); const c = () => a.get().connections.find(x => x.id === 'mi')!; expect(c().schedule!.pc).toBe(a.file().pc)
    await q(`update public.baglantilar set ad = 'Yeni' where id = 'mi'`); await a.sync(true); expect(a.secrets).toEqual([]); await q(`update public.baglantilar set adres = 'https://baska.invalid' where id = 'mi'`); await a.sync(true); expect(c().url).toBe('https://baska.invalid'); expect(a.secrets).toEqual([['mi', '']])
  })
  it('işlem günlüğü yalnızca eklenir, iki kez gönderilmez, bütün bilgisayarlardan okunur', async () => {
    const a = await pc(BOX[0], sample()); a.rows.push({ n: 1, t: '2026-01-01T00:00:00.000Z', u: 'ayse', a: 'Ayşe', op: 'Ekleme', kind: 'Tesis', rec: 'T', ch: [['Ad', '', 'T']], h: 'h1' }); await a.sync(true); await a.sync(true); expect(calls.filter(c => c.op === 'gunluk')).toHaveLength(1)
    a.rows.push({ ...a.rows[0], n: 2, h: 'h2' }); await a.sync(true); const b = await pc(BOX[1], null, {}); expect(await b.store.native!.dataLogList(a.get().sirket!)).toMatchObject([{ sira: 2 }, { sira: 1, kullanici: 'ayse', degisiklikler: [['Ad', '', 'T']] }])
  })
})

describe('sunucu', () => {
  it('geçersiz istek ve anahtar reddedilir, hata olursa tablolar önceki hâlinde kalır', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const sirket = a.get().sirket
    for (const op of ['esitle', 'sirketler', 'gunluk', 'gunluk_oku', 'sil', 'yaz']) expect((await raw({ op, kutu: 'C'.repeat(43), sirket, degisiklik: {}, satirlar: [] })).hata, op).toContain('bağlantısı geçersiz')
    for (const b of [{ sirket: "x'; drop" , degisiklik: {} }, { sirket, degisiklik: [] }, { sirket }]) expect((await raw({ op: 'esitle', kutu: BOX[0], ...b })).hata).toBe('Geçersiz istek.')
    expect((await raw({ op: 'esitle', kutu: BOX[0], sirket, degisiklik: { tesisler: { ekle: [{ id: 'z' }] }, faaliyetler: { ekle: [{ id: 'k', donem: '2026-13' }] } } })).hata).toContain('tabloya uymuyor'); expect(await q(`select 1 from public.tesisler where id = 'z'`)).toHaveLength(0)
    expect((await raw({ op: 'esitle', kutu: BOX[0], sirket, degisiklik: { pg_user: { ekle: [{}] } }, oku: true })).deger.veri.tesisler).toHaveLength(2)
  })
  it('gelen satırdaki şirket kimliği yok sayılır, başka şirketin satırına yazılamaz', async () => {
    const a = await pc(BOX[0], sample()); await a.sync(true); const other = crypto.randomUUID(); await raw({ op: 'esitle', kutu: BOX[0], sirket: other, degisiklik: { sirketler: { ekle: [{ id: 'sirket', ad: 'Öteki' }] }, tesisler: { ekle: [{ id: 'q', sirket_id: a.get().sirket, ad: 'Sızma' }] } } })
    expect(await q(`select sirket_id from public.tesisler where id = 'q'`)).toEqual([{ sirket_id: other }]); await raw({ op: 'esitle', kutu: BOX[0], sirket: other, degisiklik: { faaliyetler: { sil: a.get().activities.map(x => x.id) } } }); expect((await q('select count(*)::int n from public.faaliyetler'))[0].n).toBe(205)
  })
  it('internet anahtarlarının hiçbir tabloya, görünüme ve işleve yetkisi yok', async () => {
    const all = [...TABLE_NAMES, 'islem_gunlugu', 'yillik_emisyonlar', 'aylik_emisyonlar']
    for (const r of ['anon', 'authenticated']) for (const n of all) for (const sch of ['public', 'yaprak']) expect((await q(`select has_table_privilege($1, $2, 'select,insert,update,delete') v`, [r, `${sch}.${n}`]))[0].v, `${r} ${sch}.${n}`).toBe(false)
    expect((await q(`select count(*)::int n from pg_tables where schemaname = 'public' and not rowsecurity`))[0].n).toBe(0); expect((await q(`select has_function_privilege('anon', 'yaprak.veri_esitle(uuid, jsonb, boolean)', 'execute') v`))[0].v).toBe(false)
  })
  it('yaprak şemasındaki görünümler public ile aynı satırları ve sütunları gösterir', async () => {
    const p = await pc(BOX[0], full()); p.rows.push({ n: 1, t: '2026-01-01T00:00:00.000Z', u: '', a: 'P', op: 'x', kind: 'x', rec: 'x', ch: [], h: 'h' }); await p.sync(true)
    for (const n of [...TABLE_NAMES, 'islem_gunlugu', 'yillik_emisyonlar', 'aylik_emisyonlar']) { const rows = (sch: string) => q(`select to_jsonb(satir) j from ${sch}.${n} satir order by to_jsonb(satir)::text`), a = await rows('public'); expect(a.length, n).toBeGreaterThan(0); expect(await rows('yaprak'), n).toEqual(a) }
  })
  it('sunucudaki yazım programdaki hesapla aynı sonucu verir', async () => {
    const a = tables(sample()), b = tables({ ...full(), flows: [], sites: sample().sites.slice(0, 1) }), ch = diffTables(a, b), sirket = crypto.randomUUID(); await raw({ op: 'esitle', kutu: BOX[0], sirket, degisiklik: diffTables(null, a) }); const { veri } = (await raw({ op: 'esitle', kutu: BOX[0], sirket, degisiklik: ch, oku: true })).deger
    expect(countChanges(diffTables(applyChanges(a, ch), b))).toBe(0); expect(diffTables(received(veri), b)).toEqual({})
  })
})
