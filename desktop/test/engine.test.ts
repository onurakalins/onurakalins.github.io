import pkg from '../package.json'
import history from '../src/data/surumler.json'
import { describe, expect, it } from 'vitest'
import { FACTORS } from '../src/data/factors'
import { demoState, emptyState } from '../src/data/demo'
import { fullyMetered } from '../src/data/templates'
import { computeRows, sumRows, unitEmission } from '../src/engine/calc'
import { canConnect, computeFlow, flowByProduct } from '../src/engine/flow'
import { applyMaster, decideMaster, describeMaster, flatten, guessColumns, guessKind, planMaster, problem, records, removeRecord, saveRecord, unregisteredMeters, usage } from '../src/engine/master'
import { applyMapping, applyPack, guessPackColumns, mapTargets, packFactors, parseUnit, pickEffect, planPack, removePack, suggester, usedFactors, type PackOptions } from '../src/engine/pack'
import { computePcf } from '../src/engine/product'
import { applySync, buildUrl, changes, decideAuto, DEFAULT_SCHEDULE, isDue, lastSlot, nextSlot, planSync } from '../src/engine/sync'
import type { AppState, Connection, Schedule } from '../src/engine/types'
import { cbamSheets, TEXT, untranslated } from '../src/engine/cbamText'
import { cbamFactor, computeCbam, markup, sectorOf } from '../src/engine/cbam'
import { applyParsed, detectDecimal, emptyMapping, guessFactor, guessFields, guessTarget, parseNumber, parsePeriod, parseRows, rowsFromJson, suggestValues } from '../src/engine/importer'
import { checkMeters, guessMeters, meterYears } from '../src/engine/okuma'
import { columnFormat } from '../src/engine/bicim'
import { convert, rebase } from '../src/engine/units'
import type { Flow, FlowNode } from '../src/engine/types'

const F = new Map(FACTORS.map(f => [f.id, f]))
const flowOf = (nodes: FlowNode[], links: [string, string][], year = 2026): Flow => ({ id: 'f', name: 'f', siteId: 's', year, nodes, edges: links.map(([from, to]) => ({ id: `${from}-${to}`, from, to })) })
const N = (id: string, kind: FlowNode['kind'], x: Partial<FlowNode> = {}): FlowNode => ({ id, kind, name: id, x: 0, y: 0, ...x })
const none = { activities: [], readings: [] }

describe('enerji akışı', () => {
  it('tam sayaçlı örnek: 1000 kg → 800 / 150 / 50', () => {
    const r = computeFlow(none, { ...flowOf([], []), ...fullyMetered() }, F, 'AR6')
    expect(r.node.s1.total).toBeCloseTo(800)
    expect(r.node.s2.total).toBeCloseTo(200)
    expect(r.node.firin.total).toBeCloseTo(800)
    expect(r.node.cikolata.total).toBeCloseTo(150)
    expect(r.node.meyve.total).toBeCloseTo(50)
    expect(r.allocated).toBeCloseTo(1000)
    expect(r.issues.filter(i => i.level === 'hata')).toEqual([])
  })
  it('sayaçsız dal ölçülmeyen kısmı alır', () => {
    const r = computeFlow(none, flowOf([N('k', 'kaynak', { factorId: 'ng-m3', quantity: 500, manualKg: 1000 }), N('m', 'sayac', { reading: 300, unit: 'm³' }), N('a', 'hat'), N('b', 'hat')], [['k', 'm'], ['m', 'a'], ['k', 'b']]), F, 'AR6')
    expect(r.node.a.total).toBeCloseTo(600); expect(r.node.b.total).toBeCloseTo(400)
  })
  it('ölçülmeyen fark kaybolmaz, ayrı gösterilir', () => {
    const r = computeFlow(none, flowOf([N('k', 'kaynak', { factorId: 'ng-m3', quantity: 500, manualKg: 1000 }), N('m', 'sayac', { reading: 450, unit: 'm³' }), N('a', 'hat')], [['k', 'm'], ['m', 'a']]), F, 'AR6')
    expect(r.node.a.total).toBeCloseTo(900); expect(r.lost.k).toBeCloseTo(100)
  })
  it('farklı birimli sayaçları çevirir (400.000 L = 400 m³)', () => {
    const r = computeFlow(none, flowOf([N('k', 'kaynak', { factorId: 'ng-m3', quantity: 500, manualKg: 1000 }), N('m', 'sayac', { reading: 400000, unit: 'L' }), N('m2', 'sayac', { reading: 100, unit: 'm³' }), N('a', 'hat'), N('b', 'hat')], [['k', 'm'], ['k', 'm2'], ['m', 'a'], ['m2', 'b']]), F, 'AR6')
    expect(r.node.a.total).toBeCloseTo(800)
  })
  it('sayaçlar girişi aşarsa toplam korunur ve uyarı verir', () => {
    const r = computeFlow(none, flowOf([N('k', 'kaynak', { factorId: 'ng-m3', quantity: 500, manualKg: 1000 }), N('m', 'sayac', { reading: 600, unit: 'm³' }), N('m2', 'sayac', { reading: 200, unit: 'm³' }), N('a', 'hat'), N('b', 'hat')], [['k', 'm'], ['k', 'm2'], ['m', 'a'], ['m2', 'b']]), F, 'AR6')
    expect(r.node.a.total).toBeCloseTo(750); expect(r.allocated).toBeCloseTo(1000); expect(r.issues.length).toBeGreaterThan(0)
  })
  it('altyapıda birleşen iki kaynak kapsamını korur', () => {
    const r = computeFlow(none, flowOf([N('g', 'kaynak', { factorId: 'ng-m3', quantity: 100, manualKg: 100 }), N('e', 'kaynak', { factorId: 'el-dist', quantity: 1 }), N('i', 'altyapi'), N('a', 'hat')], [['g', 'i'], ['e', 'i'], ['i', 'a']]), F, 'AR6')
    expect(r.node.a.s1).toBeCloseTo(100); expect(r.node.a.s2).toBeCloseTo(462)
  })
  it('döngü ve geçersiz bağlantıları reddeder', () => {
    const f = flowOf([N('k', 'kaynak'), N('i', 'altyapi'), N('j', 'altyapi'), N('m', 'sayac'), N('h', 'hat')], [['i', 'j'], ['i', 'm']])
    expect(canConnect(f, 'j', 'i')).toMatch(/döngü/); expect(canConnect(f, 'i', 'k')).toBeTruthy()
    expect(canConnect(f, 'j', 'm')).toMatch(/tek bir/); expect(canConnect(f, 'h', 'i')).toBeTruthy(); expect(canConnect(f, 'j', 'h')).toBeNull()
  })
  it('hat emisyonunu ürünlere üretim kütlesiyle böler', () => {
    const f = flowOf([N('k', 'kaynak', { factorId: 'ng-m3', quantity: 1, manualKg: 900 }), N('h', 'hat', { productIds: ['a', 'b'] })], [['k', 'h']])
    const s = flowByProduct(f, computeFlow(none, f, F, 'AR6'), [{ id: 'a', massKg: 2, production: { 2026: 100 } }, { id: 'b', massKg: 1, production: { 2026: 100 } }])
    expect(s.a.total).toBeCloseTo(600); expect(s.b.total).toBeCloseTo(300)
  })
})

describe('faktörler', () => {
  it('doğal gaz, IPCC değerlerinden elle hesapla aynı', () => {
    const u = unitEmission(F.get('ng-m3')!, 'AR6')
    expect(u.co2e).toBeCloseTo(0.03454 * (56.1 + 0.001 * 29.8 + 0.0001 * 273), 8)
  })
  it('R-410A karışımı', () => expect(unitEmission(F.get('r410a')!, 'AR6').co2e).toBeCloseTo(2255.5))
  it('biyokütle CO2 toplam dışında, ayrı', () => {
    const u = unitEmission(F.get('wood-t')!, 'AR6')
    expect(u.biogenic).toBeCloseTo(15.6 * 112); expect(u.co2e).toBeLessThan(50)
  })
  it('manyezit kalsinasyonu Kapsam 1 proses emisyonudur, manyezit adlı malzeme ona eşlenmez', () => {
    const f = F.get('magnesite')!; expect(f.scope).toBe(1); expect(unitEmission(f, 'AR6').co2e).toBeCloseTo(44.0095 / 84.3139 * 1000, 0)
    expect(guessFactor('Manyezit kalsinasyonu', 't', FACTORS)).toBe('magnesite'); expect(guessFactor('Sinter manyezit', 't', FACTORS)).toBeNull(); expect(guessFactor('Dolomit kalsinasyonu', 't', FACTORS)).toBe('dolomite')
  })
  it('kimlikler benzersiz, Kapsam 3 kategorili', () => {
    expect(F.size).toBe(FACTORS.length)
    for (const f of FACTORS) if (f.scope === 3) expect(f.s3cat).toBeGreaterThan(0)
  })
})

describe('kurumsal toplam', () => {
  it('konuma ve pazara dayalı Kapsam 2 ayrılır, toplam kapsamların toplamıdır', () => {
    const s = demoState(), t = sumRows(computeRows(s, F, { year: 2026 }))
    expect(t.s2m).toBeLessThan(t.s2); expect(t.total).toBeCloseTo(t.s1 + t.s2 + t.s3)
    expect(Object.values(t.gases1).reduce((a, b) => a! + b!, 0)).toBeCloseTo(t.s1)
  })
  it('sermaye payı yalnızca o yaklaşımda uygulanır', () => {
    const s = demoState(); s.sites[0].share = 40
    const full = sumRows(computeRows(s, F, { year: 2026, siteId: 's-gebze' })).s1
    s.company.consolidation = 'sermaye'
    expect(sumRows(computeRows(s, F, { year: 2026, siteId: 's-gebze' })).s1).toBeCloseTo(full * 0.4)
  })
})

describe('ürün ve CBAM', () => {
  it('beşikten kapıya ≤ beşikten mezara, aşamalar kalemlerle tutar', () => {
    const s = demoState(), p = computePcf(s, F, s.products[0], 2026)
    expect(p.grave).toBeGreaterThan(p.gate); expect(p.items.reduce((a, i) => a + i.kg, 0)).toBeCloseTo(p.grave); expect(p.warnings).toEqual([])
  })
  it('ürünlere dağıtılan toplam, akışta dağıtılan toplama eşit', () => {
    const s = demoState(), r = computeFlow(s, s.flows[0], F, 'AR6'), b = flowByProduct(s.flows[0], r, s.products)
    expect(b['p-profil'].total + b['p-boru'].total).toBeCloseTo(r.allocated)
    expect(r.allocated + Object.values(r.lost).reduce((a, x) => a + x, 0)).toBeCloseTo(r.sourceTotal)
  })
  it('gömülü emisyon = tesis içi + Σ oran × girdi', () => {
    const s = demoState(), c = computeCbam(s, F, 2026)[0]
    expect(c.preDirect).toBeCloseTo(0.74 * 0.35 + 0.31 * 1.9); expect(c.seeRelevant).toBeCloseTo(c.ownDirect + c.preDirect)
    const co2 = computeFlow(s, s.flows[0], F, 'AR6')
    expect(c.ownDirect).toBeLessThan(co2.node['n-gaz'].s1 / 1000 / 5650)
  })
  it('sektör, artırım ve tahsis takvimi', () => {
    expect(sectorOf('7604 29 10')).toBe('aluminyum'); expect(sectorOf('2804 10 00')).toBe('hidrojen'); expect(sectorOf('8471')).toBeNull()
    expect(markup('aluminyum', 2026)).toBe(.1); expect(markup('gubre', 2028)).toBe(.01); expect(cbamFactor(2026)).toBe(.975); expect(cbamFactor(2034)).toBe(0)
  })
})

describe('içe aktarma', () => {
  it('tarih yazımları', () => {
    for (const v of ['15.03.2026', '2026-03', '03/2026', '20260315', 'Mart 2026', 'mar 2026', new Date(Date.UTC(2026, 2, 5)), 46096, '2026-03-01T00:00:00', 202603]) expect(parsePeriod(v), String(v)).toBe('2026-03')
    expect(parsePeriod('Şubat 2026')).toBe('2026-02'); expect(parsePeriod('AĞUSTOS 2026')).toBe('2026-08'); expect(parsePeriod('13/2026')).toBeNull(); expect(parsePeriod('abc')).toBeNull()
  })
  it('sayı yazımları', () => {
    expect(parseNumber('1.234,56', 'auto')).toBe(1234.56); expect(parseNumber('1,234.56', 'auto')).toBe(1234.56); expect(parseNumber('1.234', ',')).toBe(1234)
    expect(parseNumber('1.234.567', 'auto')).toBe(1234567); expect(parseNumber('12,5-', 'auto')).toBe(-12.5); expect(parseNumber('yok', 'auto')).toBeNull(); expect(parseNumber('', 'auto')).toBeNull()
    expect(detectDecimal(['1.234', '12,5'])).toBe(','); expect(detectDecimal(['1.234'])).toBeNull(); expect(detectDecimal([5, 6])).toBe('.')
  })
  it('birim çevirme', () => { expect(convert(1500, 'kWh', 'MWh')).toBe(1.5); expect(convert(1, 'Sm3', 'm³')).toBe(1); expect(convert(1, 'kg', 'L')).toBeNull(); expect(convert(1, 'GJ', 'kWh')).toBeCloseTo(277.78, 1) })
  it('uçtan uca: tahmin, doğrulama, tekrar engelleme', () => {
    const s = { ...emptyState(), sites: demoState().sites }
    const rows = [
      { 'Tarih': '01.2026', 'Enerji Türü': 'Doğalgaz', 'Tüketim': '12.500,5', 'Birim': 'Sm3', 'Üretim Yeri': '1010' },
      { 'Tarih': '01.2026', 'Enerji Türü': 'Elektrik', 'Tüketim': '250.000', 'Birim': 'kWh', 'Üretim Yeri': '1010' },
      { 'Tarih': '??', 'Enerji Türü': 'Elektrik', 'Tüketim': '1', 'Birim': 'kWh', 'Üretim Yeri': '1010' },
    ]
    const m = emptyMapping('faaliyet'); m.fields = guessFields(Object.keys(rows[0]), 'faaliyet')
    expect(m.fields).toEqual({ period: 'Tarih', factor: 'Enerji Türü', quantity: 'Tüketim', unit: 'Birim', site: 'Üretim Yeri' })
    m.values = suggestValues(rows, m, s, FACTORS)
    const p = parseRows(rows, m, s, F)
    expect(p.map(x => x.status)).toEqual(['ok', 'ok', 'hata'])
    expect(p[0].activity).toMatchObject({ factorId: 'ng-m3', quantity: 12500.5, period: '2026-01', siteId: 's-gebze' })
    expect(p[1].activity).toMatchObject({ factorId: 'el-dist', quantity: 250 })
    let i = 0
    const s2 = applyParsed(s, p, 'x', 'excel', 'faaliyet', () => `u${i++}`)
    expect(s2.activities).toHaveLength(2); expect(s2.batches[0]).toMatchObject({ rows: 2, skipped: 1 })
    expect(parseRows(rows, m, s2, F).map(x => x.status)).toEqual(['tekrar', 'tekrar', 'hata'])
  })
  it('faktör tahmini birimi dikkate alır', () => expect(guessFactor('LPG', 'L', FACTORS)).not.toBe('lpg-kg'))
  it('JSON satırları', () => { expect(rowsFromJson({ d: { results: [{ a: 1 }] } })).toEqual([{ a: 1 }]); expect(rowsFromJson({ d: { results: [{ a: 1 }] } }, 'd.results')).toHaveLength(1) })
})

describe('üretim dosyası', () => {
  const s0 = emptyState(), s = { ...s0, sites: [{ id: 'a', code: '1010', name: 'A', city: '', country: 'TR', share: 100 }], products: [{ id: 'p', sku: 'PRF-6060', name: 'Profil', unit: 't', massKg: 1000, siteId: 'a', production: {}, lines: [] }] } as unknown as AppState
  const rows = [['2026-01', 2440], ['2026-02', 2360]].map(([d, q]) => ({ Dönem: d, 'Ürün kodu': 'PRF-6060', 'Ürün adı': 'Profil', 'Üretim miktarı': q, Birim: 't' })), cols = Object.keys(rows[0])
  it('birim sütunu olsa da kayıtlı ürün kodundan tanınır', () => {
    expect(guessTarget(cols, rows, s)).toBe('uretim')
    expect(guessTarget(['Tarih', 'Malzeme', 'Miktar', 'Birim'], [{ Tarih: '2026-01', Malzeme: 'Doğalgaz', Miktar: 1, Birim: 'm3' }], s)).toBe('faaliyet')
    expect(guessTarget(['Dönem', 'Sayaç etiketi', 'Okuma'], [], s)).toBe('okuma')
  })
  it('önizlemede ay kalır, aktarımda yıl toplanır', () => {
    const m0 = { ...emptyMapping('uretim'), fields: guessFields(cols, 'uretim') }, m = { ...m0, values: suggestValues(rows, m0, s, FACTORS) }
    const p = parseRows(rows, m, s, F)
    expect(p.map(x => x.production?.period)).toEqual(['2026-01', '2026-02'])
    expect(applyParsed(s, p, 'x', 'excel', 'uretim', () => 'i').products[0].production['2026']).toBe(4800)
    expect(parseRows([{ ...rows[0], Dönem: '2026' }], m, s, F)[0].production).toEqual({ productId: 'p', year: '2026', qty: 2440 })
  })
})

describe('İngilizce CBAM raporu', () => {
  const words = (x: unknown): string => typeof x === 'string' ? x : Array.isArray(x) ? x.map(words).join(' | ') : typeof x === 'function' ? words([x('1'), x(null)]) : x && typeof x === 'object' ? words(Object.values(x)) : ''
  it('kullanıcı verisi dışında Türkçe metin kalmaz ve sayılar aynıdır', () => {
    expect(words(TEXT.en)).not.toMatch(/[ğışçöüİĞŞÇÖÜ]/)
    expect(Object.keys(TEXT.en)).toEqual(Object.keys(TEXT.tr))
    const s = demoState(), tr = computeCbam(s, F, 2026), en = computeCbam(s, F, 2026, 'en')
    expect(en[0].seeRelevant).toBe(tr[0].seeRelevant)
    expect(en[0].productName).toBe('Aluminium profile 6063')
    expect(en.flatMap(r => r.warnings).join()).not.toMatch(/[ğışçöüİĞŞÇÖÜ]/)
    const numbers = (l: 'tr' | 'en') => cbamSheets(s, l === 'tr' ? tr : en, l).map(x => x.rows.map(r => r.filter(c => typeof c === 'number')))
    expect(numbers('en')).toEqual(numbers('tr'))
  })
  it('bütün uyarıların İngilizcesi vardır', () => {
    const s = demoState(), g = s.cbam.goods[0]
    s.cbam.goods = [{ ...g, id: 'a', productId: 'yok', cn: '' }, { ...g, id: 'b', cn: '7208 10' }, { ...g, id: 'c', cn: '9999' }]
    for (const y of [2025, 2026]) { const w = computeCbam(s, F, y, 'en').flatMap(r => r.warnings); expect(w.length).toBe(computeCbam(s, F, y).flatMap(r => r.warnings).length); expect(w.join()).not.toMatch(/[ğışçöüİĞŞÇÖÜ]/) }
  })
  it('çevrilmeyen alanlar bildirilir', () => {
    const s = demoState(); expect(untranslated(s)).toEqual([])
    s.cbam.goods[0].nameEn = ' '; delete s.cbam.goods[0].precursors[0].nameEn
    expect(untranslated(s)).toHaveLength(2)
  })
})

describe('otomatik çekme', () => {
  const at = (t: string) => new Date(t), S = (p: Partial<Schedule>): Schedule => ({ ...DEFAULT_SCHEDULE, since: '2026-01-01T00:00:00', ...p })
  const now = at('2026-12-22T10:20:00') // salı
  let n = 0; const id = () => `s${n++}`
  const conn: Connection = { id: 'c1', name: 'MII', type: 'mii', url: 'http://mii:50000', queryTemplate: 'A/B', params: 'StartDate={baslangic}\nEndDate={bitis}\nRowCount=5000', auth: 'none', schedule: S({}),
    mapping: { ...emptyMapping('okuma'), fields: { period: 'T', tag: 'TAG', quantity: 'V' } } }
  const row = (T: string, V: number, TAG = 'G1') => ({ T, TAG, V: String(V) })
  const auto = (s: AppState, rows: Record<string, unknown>[], c = conn, t = now) => { const d = decideAuto(s, c, rows, F, t); return 'hold' in d ? d.hold : applySync(s, d.items, c, c.mapping!.target, id) }
  const base = () => ({ ...demoState(), readings: [], activities: [] }) as AppState
  const vals = (s: AppState | string) => typeof s === 'string' ? s : s.readings.map(r => [r.tag, r.period, r.value])

  it('takvim: son ve sıradaki çalışma', () => {
    const f = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${d.getMinutes()}`
    expect(f(lastSlot(S({ every: 'saat' }), now))).toBe('12/22 10:0'); expect(f(nextSlot(S({ every: 'saat' }), now))).toBe('12/22 11:0')
    expect(f(lastSlot(S({ at: '06:30' }), now))).toBe('12/22 6:30'); expect(f(lastSlot(S({ at: '18:00' }), now))).toBe('12/21 18:0')
    expect(f(lastSlot(S({ every: 'hafta', day: 1 }), now))).toBe('12/21 6:30'); expect(f(lastSlot(S({ every: 'hafta', day: 2, at: '11:00' }), now))).toBe('12/15 11:0'); expect(f(lastSlot(S({ every: 'hafta', day: 7 }), now))).toBe('12/20 6:30')
    expect(f(lastSlot(S({ every: 'ay', day: 5 }), now))).toBe('12/5 6:30'); expect(f(lastSlot(S({ every: 'ay', day: 28 }), now))).toBe('11/28 6:30'); expect(f(nextSlot(S({ every: 'ay', day: 5 }), now))).toBe('1/5 6:30')
  })
  it('vadesi gelme: kaçırılan bir kez yapılır, durdurulan yapılmaz', () => {
    expect(isDue({ ...conn, lastAuto: at('2026-12-18T06:31:00').toISOString() }, now)).toBe(true)
    expect(isDue({ ...conn, lastAuto: at('2026-12-22T06:31:00').toISOString() }, now)).toBe(false)
    expect(isDue({ ...conn, schedule: S({ since: at('2026-12-22T09:00:00').toISOString() }) }, now)).toBe(false)
    expect(isDue({ ...conn, paused: 'x' }, now)).toBe(false); expect(isDue({ ...conn, schedule: undefined }, now)).toBe(false)
  })
  it('tarih aralığı adrese yazılır', () => {
    const q = (c: Connection) => new URL(buildUrl(c, now)).searchParams
    expect([q(conn).get('StartDate'), q(conn).get('EndDate')]).toEqual(['09/01/2026 00:00:00', '11/30/2026 23:59:59'])
    expect(q({ ...conn, schedule: S({ months: 1, current: true }) }).get('EndDate')).toBe('12/22/2026 23:59:59')
    expect(buildUrl({ ...conn, type: 'rest', url: 'http://x/m?from={baslangic:yyyy-MM-dd}&to={bitis:yyyyMMdd}' }, at('2026-01-10T00:00:00'))).toBe('http://x/m?from=2025-10-01&to=20251231')
  })
  it('günlük satırlar ay toplamına iner, bitmemiş ay alınmaz', () => {
    const s = auto(base(), [row('2026-11-01T00:00:00', 10), row('2026-11-02T00:00:00', 10), row('2026-11-02T00:00:00', 10), row('2026-12-01T00:00:00', 99)])
    expect(vals(s)).toEqual([['G1', '2026-11', 20]])
  })
  it('yinelenen çekme kaydı çoğaltmaz, düzeltmeyi günceller', () => {
    const a = auto(base(), [row('2026-11-01', 100)]) as AppState, b = auto(a, [row('2026-11-01', 100)]) as AppState, c = auto(b, [row('2026-11-01', 110)]) as AppState
    expect(vals(b)).toEqual(vals(a)); expect(b.batches).toHaveLength(a.batches.length); expect(vals(c)).toEqual([['G1', '2026-11', 110]])
  })
  it('bitmemiş ay sonradan tamamlanır, büyük fark uyarısı vermez', () => {
    const live = { ...conn, schedule: S({ current: true }) }
    const a = auto(base(), [row('2026-12-01', 30)], live) as AppState
    expect(a.readings[0].partial).toBe(true)
    const b = auto(a, [row('2026-12-01', 300)], live, at('2027-01-02T07:00:00')) as AppState
    expect(vals(b)).toEqual([['G1', '2026-12', 300]]); expect(b.readings[0].partial).toBeUndefined()
  })
  it('elle girilen veriye dokunmaz ve iki kez saymaz', () => {
    const s = base(); s.readings = [{ id: 'm', tag: 'G1', period: '2026-11', value: 5, source: 'elle' }]
    expect(vals(auto(s, [row('2026-11-01', 100)]))).toEqual([['G1', '2026-11', 5]])
    const act: Connection = { ...conn, mapping: { ...emptyMapping('faaliyet'), fields: { period: 'T', quantity: 'V' }, fixed: { factor: 'ng-m3', site: 's-gebze' } } }
    const x = base(); x.activities = [{ id: 'm', siteId: 's-gebze', period: '2026-10', factorId: 'ng-m3', quantity: 7, source: 'elle' }]
    const r = auto(x, [row('2026-10-01', 50), row('2026-11-01', 60), row('2026-11-02', 60)], act) as AppState
    expect(r.activities.map(a => [a.period, a.quantity])).toEqual([['2026-10', 7], ['2026-11', 120]])
  })
  it('şüpheli veri yazılmaz, onaya düşer', () => {
    const a = auto(base(), [row('2026-11-01', 100), row('2026-11-01', 40, 'G2')]) as AppState
    expect(auto(a, [row('2026-11-01', 10), row('2026-11-01', 40, 'G2')])).toMatch(/G1, 2026-11: değer %50/)
    expect(auto(a, [row('2026-11-01', 100)])).toMatch(/artık kaynakta yok/)
    expect(auto(base(), [row('2026-11-01', 1), { T: 'bozuk', TAG: 'G1', V: '2' }])).toMatch(/1 satır okunamadı/)
    expect(auto(base(), [{ T: '2026-11-01', TAG: 'G1' }])).toMatch(/Beklenen sütun gelmedi: V/)
    expect(auto(base(), [row('2026-11-01', 1)], { ...conn, mapping: undefined })).toMatch(/eşlenmedi/)
    expect(auto(base(), Array.from({ length: 100 }, (_, i) => row(`2026-11-01`, 1, `T${i}`)), { ...conn, params: '' })).toMatch(/100 satırlık/)
    expect(auto(base(), [row('2026-11-01', 1)], { ...conn, schedule: S({ approve: true }) })).toMatch(/1 kayıt onay/)
    expect(auto(base(), [{ T: '2026-11-01', TAG: 'G1', V: '1.234' }])).toMatch(/Ondalık/)
  })
  it('incelemede kaynaktan kalkan kayıt silinir', () => {
    const a = auto(base(), [row('2026-11-01', 100), row('2026-11-01', 40, 'G2')]) as AppState
    const items = planSync(a, parseRows([row('2026-11-01', 10)], conn.mapping!, a, F), 'c1', 'okuma', now, true)
    expect(changes(items)).toBe(2); expect(vals(applySync(a, items, conn, 'okuma', id))).toEqual([['G1', '2026-11', 10]])
  })
})

describe('ana veri', () => {
  let n = 0
  const id = () => `yeni${++n}`, D = demoState(), profil = D.products[0]
  const imp = (st: AppState, k: Parameters<typeof planMaster>[2], rows: Record<string, unknown>[]) => planMaster(st, F, k, rows, guessColumns(k, Object.keys(rows[0])))
  it('malzemeye bağlı satır, faktörü doğrudan seçilmiş satırla aynı sonucu verir', () => {
    const plain = { ...profil, lines: profil.lines.map(l => ({ ...l, materialId: undefined, qty: l.materialId === 'm3' ? 0.012 : l.qty })) }
    expect(computePcf(D, F, profil, 2026).gate).toBeCloseTo(computePcf(D, F, plain, 2026).gate, 8)
  })
  it('birim dönüşümü: adet başına kg, eksikse uyarır', () => {
    const st = (perUnit: number | null): AppState => ({ ...D, materials: [{ id: 'k', code: '9', name: 'Kutu', unit: 'adet', factorId: 'm-board', perUnit }] })
    const p = { ...profil, flowId: undefined, lines: [{ id: 'x', stage: 'hammadde' as const, name: 'Kutu', qty: 10, factorId: '', materialId: 'k' }] }
    expect(computePcf(st(0.0004), F, p, 2026).stages.hammadde).toBeCloseTo(10 * 0.0004 * unitEmission(F.get('m-board')!, 'AR6').co2e)
    const r = computePcf(st(null), F, p, 2026)
    expect(r.stages.hammadde).toBe(0); expect(r.warnings.join()).toMatch(/birim dönüşümü/)
  })
  it('malzeme faktörü değişince ayak izi değişir', () => {
    const s2 = saveRecord(D, 'malzeme', { ...records(D, 'malzeme')[0], factorId: 'm-al-primary' })
    expect(computePcf(s2, F, profil, 2026).gate).toBeGreaterThan(computePcf(D, F, profil, 2026).gate)
  })
  it('SAP listesi: baştaki sıfırlar, birim, tesis, hatalı satırlar', () => {
    const plan = imp(D, 'malzeme', [{ MATNR: '000000000000100101', MAKTX: 'İkincil biyet', MEINS: 'TO', LIFNR: '' }, { MATNR: '000000000000000400', MAKTX: 'Boya', MEINS: 'KG', LIFNR: '300020' }, { MATNR: '400', MAKTX: 'Boya', MEINS: 'KG', LIFNR: '' }, { MATNR: '401', MAKTX: 'X', MEINS: '?!', LIFNR: '' }, { MATNR: '402', MAKTX: 'Y', MEINS: 'KG', LIFNR: 'yanlış' }])
    expect(plan.map(p => p.status)).toEqual(['guncel', 'yeni', 'hata', 'hata', 'hata'])
    const s2 = applyMaster(D, 'malzeme', plan, id)
    expect(s2.materials).toHaveLength(4)
    expect(s2.materials[0]).toMatchObject({ id: 'm1', code: '100101', name: 'İkincil biyet', factorId: 'm-al-recycled', partnerId: 't-dokum' })
    expect(s2.materials[3]).toMatchObject({ code: '400', name: 'Boya', partnerId: 't-izabe', factorId: '' })
  })
  it('ürün listesi: kütle birimden çıkar, çıkmıyorsa ister, geçmişi korur', () => {
    const plan = imp(D, 'urun', [{ MATNR: 'A1', MAKTX: 'Kg ürün', MEINS: 'KG', WERKS: '1010' }, { MATNR: 'A2', MAKTX: 'Adet ürün', MEINS: 'ST', WERKS: '1010' }, { MATNR: 'PRF-6063-T5', MAKTX: 'Yeni ad', MEINS: '', WERKS: '' }])
    expect(plan.map(p => p.status)).toEqual(['yeni', 'hata', 'guncel'])
    const s2 = applyMaster(D, 'urun', plan, id)
    expect(s2.products[0]).toMatchObject({ name: 'Yeni ad', massKg: 1000, production: profil.production }); expect(s2.products.at(-1)).toMatchObject({ massKg: 1, siteId: 's-gebze' })
  })
  it('dışa aktarılan liste geri alınınca hiçbir şey değişmez', () => {
    const rows = [{ 'Malzeme kodu': '100101', 'Ad': 'İkincil alüminyum biyet', 'Birim': 't', 'Emisyon faktörü': F.get('m-al-recycled')!.name, 'Birim dönüşümü': '', 'Tedarikçi': '300010' }]
    expect(imp(D, 'malzeme', rows)[0].status).toBe('ayni')
  })
  it('belirsiz sayı ve tanınmayan tesis reddedilir', () => {
    expect(imp(D, 'urun', [{ Kod: 'B', Ad: 'B', Birim: 'adet', 'Birim kütlesi': '1.234', Tesis: '1010' }])[0].message).toMatch(/iki türlü/)
    expect(imp(D, 'ekipman', [{ ARBPL: 'X', KTEXT: 'X', WERKS: '9999' }])[0].message).toMatch(/ana veride yok/)
  })
  it('kod çakışması, kullanım ve kilit', () => {
    const y = records(D, 'sayac')[0]
    expect(problem(D, 'malzeme', { id: '', code: '0100101', name: 'x', unit: 'kg' })).toMatch(/zaten kullanılıyor/)
    expect(usage(D, 'sayac', y)).toEqual(['1 akış adımı', '11 okuma']); expect(problem(D, 'sayac', { ...y, tag: 'BAŞKA' })).toMatch(/değişmez/)
    expect(problem(D, 'ekipman', { ...records(D, 'ekipman')[0], kind: 'altyapi' })).toMatch(/türü değişmez/)
  })
  it('ekipman adı ve sayaç birimi akışa yansır', () => {
    const s2 = saveRecord(saveRecord(D, 'ekipman', { ...records(D, 'ekipman')[1], name: 'Pres 2' }), 'sayac', { ...records(D, 'sayac')[2], unit: 'kWh' })
    expect(s2.flows[0].nodes.find(x => x.assetId === 'e-pres')!.name).toBe('Pres 2'); expect(s2.flows[0].nodes.find(x => x.tag === 'EL-PRS-01')!.unit).toBe('kWh')
  })
  it('kayıtsız sayaç etiketleri bulunur', () => {
    expect(unregisteredMeters(D)).toEqual([])
    expect(unregisteredMeters(removeRecord(D, 'sayac', 'y-NG-FRN-01'))).toMatchObject([{ tag: 'NG-FRN-01', name: 'Biyet fırını gaz', unit: 'm³', sure: true }])
  })
  it('faaliyet aktarımında malzeme kodu kendiliğinden eşlenir ve birim çevrilir', () => {
    const rows = [{ BUDAT: '01.12.2026', MATNR: '000000000000200301', MENGE: 500, MEINS: 'KG', WERKS: '1010' }, { BUDAT: '01.12.2026', MATNR: '100101', MENGE: 2, MEINS: '', WERKS: '1010' }]
    const base = { ...emptyMapping('faaliyet'), fields: guessFields(Object.keys(rows[0]), 'faaliyet') }, m = { ...base, values: suggestValues(rows, base, D, FACTORS) }
    const r = parseRows(rows, m, D, F)
    expect(r.map(x => x.status)).toEqual(['ok', 'ok'])
    expect(r[0].activity).toMatchObject({ factorId: 'm-board', materialId: 'm3', quantity: 0.5 }); expect(r[1].activity).toMatchObject({ materialId: 'm1', quantity: 2 })
    // Aynı dosya ikinci kez: tekrar; malzemesiz eski kayıt da tekrar sayılır
    const s2 = applyParsed(D, r, 'a', 'excel', 'faaliyet', id)
    expect(parseRows(rows, m, s2, F).every(x => x.status === 'tekrar')).toBe(true)
    expect(parseRows(rows, m, { ...s2, activities: s2.activities.map(a => ({ ...a, materialId: undefined })) }, F).every(x => x.status === 'tekrar')).toBe(true)
  })
  it('aynı faktörlü iki malzeme aynı miktarda gelirse ikisi de alınır', () => {
    const st: AppState = { ...D, materials: [...D.materials, { id: 'mx', code: '555', name: 'Hurda biyet', unit: 't', factorId: 'm-al-recycled', perUnit: null }] }
    const rows = [{ BUDAT: '01.12.2026', MATNR: '100101', MENGE: 2, WERKS: '1010' }, { BUDAT: '01.12.2026', MATNR: '555', MENGE: 2, WERKS: '1010' }]
    const base = { ...emptyMapping('faaliyet'), fields: guessFields(Object.keys(rows[0]), 'faaliyet') }
    const r = parseRows(rows, { ...base, values: suggestValues(rows, base, st, FACTORS) }, st, F)
    expect(r.map(x => x.status)).toEqual(['ok', 'ok'])
    expect(planSync(st, r, 'c', 'faaliyet', new Date(2027, 0, 5), false)).toMatchObject([{ value: 4 }])
  })

  /* SAP'den çekme */
  const c = (x: Partial<Connection> = {}): Connection => ({ id: 'sap', name: 'SAP', type: 'odata', url: 'https://s4/x', auth: 'none', master: 'malzeme', ...x })
  const odata = (Product: string, d: string, BaseUnit = 'KG', x = {}) => flatten({ __metadata: { uri: 'x' }, Product, BaseUnit, to_Description: { results: [{ Language: 'DE', ProductDescription: 'de' }, { Language: 'EN', ProductDescription: 'en' }, { Language: 'TR', ProductDescription: d }] }, to_Plant: { __deferred: { uri: 'x' } }, ...x })
  const cols = { code: 'Product', name: 'to_Description.ProductDescription', unit: 'BaseUnit' }
  it('OData iç içe açıklama: Türkçe metin seçilir, sütunlar tanınır', () => {
    const r = odata('77', 'Boya')
    expect(r).toEqual({ Product: '77', BaseUnit: 'KG', 'to_Description.Language': 'TR', 'to_Description.ProductDescription': 'Boya' })
    expect(guessColumns('malzeme', Object.keys(r))).toEqual(cols)
    expect(flatten({ a: 1, _T: [{ Language: 'EN', N: 'x' }, { Language: 'DE', N: 'y' }], _P: [{ Plant: 1 }, { Plant: 2 }] })).toEqual({ a: 1, '_T.Language': 'EN', '_T.N': 'x' })
    expect(guessColumns('tedarikci', ['Supplier', 'SupplierName'])).toEqual({ code: 'Supplier', name: 'SupplierName' })
    expect(guessColumns('urun', ['Product', 'BaseUnit', 'NetWeight', 'WeightUnit'])).toEqual({ sku: 'Product', unit: 'BaseUnit', massKg: 'NetWeight', massUnit: 'WeightUnit' })
  })
  const dec = (rows: Record<string, unknown>[], x: Partial<Connection> = {}, st = D) => decideMaster(st, c({ masterCols: cols, ...x }), rows, F)
  it('ilk çekme eşleme ister; sonra ad güncellenir, faktör korunur, kayıt silinmez', () => {
    expect(decideMaster(D, c(), [odata('1', 'x')], F)).toEqual({ hold: 'Sütunlar henüz eşlenmedi' })
    const r = dec([odata('000000000000100101', 'Biyet 2. kalite', 'TO'), odata('900', 'Yağ'), odata('901', 'Bozuk', '?!')]); if ('hold' in r) throw new Error(r.hold)
    expect(describeMaster(r.plan)).toBe('1 yeni kayıt, 1 güncellendi. 1 satır alınamadı: Birim tanınmadı: "?!"')
    const s2 = applyMaster(D, 'malzeme', r.plan, id)
    expect(s2.materials).toHaveLength(4); expect(s2.materials[0]).toMatchObject({ id: 'm1', name: 'Biyet 2. kalite', factorId: 'm-al-recycled' })
    const again = dec([odata('100101', 'Biyet 2. kalite', 'TO'), odata('900', 'Yağ')], {}, s2); expect('plan' in again && describeMaster(again.plan)).toBe('Değişiklik yok')
  })
  it('hesabı değiştiren alan, eksik sütun ve onay modu bekletilir', () => {
    expect(dec([odata('100101', 'İkincil alüminyum biyet', 'KG')])).toEqual({ hold: '100101 İkincil alüminyum biyet: birim t yerine kg oldu, hesapları değiştirir' })
    expect(dec([{ Product: '1', BaseUnit: 'KG' }])).toEqual({ hold: 'Beklenen sütun gelmedi: to_Description.ProductDescription' })
    expect(dec([odata('900', 'Yağ')], { schedule: { every: 'gun', at: '06:30', day: 1, months: 3, current: false, approve: true, since: '' } })).toEqual({ hold: '1 kayıt onayınızı bekliyor' })
    expect(dec(Array.from({ length: 100 }, (_, i) => odata(String(5000 + i), 'x')), { type: 'mii' })).toMatchObject({ hold: expect.stringMatching(/100 satırlık sınıra/) })
  })
  it('yalnızca kayıtlı kodlar seçeneği yeni kayıt eklemez', () => {
    const r = dec([odata('100101', 'Yeni ad', 'TO'), odata('900', 'Yağ')], { masterKnown: true }); expect('plan' in r && r.plan.map(p => p.status)).toEqual(['guncel', 'atla'])
  })
  it('SAP üç ondalıklı ağırlığı noktalı yazar, Excel\'de aynı yazım belirsizdir', () => {
    const rows = [{ Matnr: 'Z1', Maktx: 'a', Meins: 'ST', Ntgew: '2.700', Gewei: 'KG' }, { Matnr: 'Z2', Maktx: 'b', Meins: 'ST', Ntgew: '1000.000', Gewei: 'KG' }], cols = guessColumns('urun', Object.keys(rows[0])), fixed = { siteId: 's-manisa' }
    const r = decideMaster(D, { type: 'odata', master: 'urun', masterCols: cols, masterFixed: fixed } as unknown as Connection, rows, F); expect('plan' in r && r.plan.map(p => p.rec?.massKg)).toEqual([2.7, 1000])
    expect(planMaster(D, F, 'urun', rows, cols, { fixed })[0].message).toMatch(/iki türlü/)
  })
  it('ürün kütlesi ağırlık birimiyle çevrilir, SAP sıfırı boş sayılır', () => {
    const w = (n: string, u: string, unit = 'ST') => planMaster(D, F, 'urun', [{ P: 'Z', N: 'z', U: unit, W: n, G: u }], { sku: 'P', name: 'N', unit: 'U', massKg: 'W', massUnit: 'G' }, { fixed: { siteId: 's-manisa' } })[0]
    expect(w('250', 'G').rec).toMatchObject({ massKg: 0.25, siteId: 's-manisa' }); expect(w('250', 'G').rec).not.toHaveProperty('massUnit')
    expect(w('0', '').message).toMatch(/kütlesi/); expect(w('0', '', 'KG').rec).toMatchObject({ massKg: 1 }); expect(w('5', 'XX').message).toMatch(/Kütle birimi/)
  })
  it('20.000 malzeme makul sürede işlenir', () => {
    const rows = Array.from({ length: 20000 }, (_, i) => odata(String(1e6 + i), `Malzeme ${i}`)), t = performance.now()
    const r = dec(rows); if ('hold' in r) throw new Error(r.hold)
    const s2 = applyMaster(D, 'malzeme', r.plan, id), r2 = dec(rows, {}, s2)
    expect(s2.materials).toHaveLength(20003); expect('plan' in r2 && r2.plan.every(p => p.status === 'ayni')).toBe(true); expect(performance.now() - t).toBeLessThan(8000)
  })
})

const factorMap = (s: AppState) => new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f]))
describe('faktör paketi ve eşleme', () => {
  const O: PackOptions = { source: 'EPD arşivi', year: 2026, scope: 3, s3cat: 1, mass: 'kg' }
  const P = (id = 'p26', year = 2026) => ({ id, name: `Paket ${year}`, source: 'EPD arşivi', year, version: '', file: 'x.xlsx', at: '' })
  const base: AppState = { ...emptyState(), sites: [{ id: 's', code: '1010', name: 'Gebze', city: '', country: '', share: 100 }], materials: [
    { id: 'a', code: '100200', name: 'Rulo sac', unit: 't', factorId: 'm-steel-primary', perUnit: null }, { id: 'b', code: '100300', name: 'Karton kutu', unit: 'adet', factorId: '', perUnit: null }] }
  const rows = [{ Kod: 'F1', Ad: 'Rulo sac', Birim: 'kg', Değer: '2,35', Kapsam: 'Kapsam 3', Grup: 'Malzeme' }, { Kod: 'F2', Ad: 'Karton kutu, dalgalı', Birim: 't CO2e/ton', Değer: '0,9', Kapsam: '3', Grup: 'Malzeme' }, { Kod: 'F3', Ad: 'Doğal gaz', Birim: 'kWh', Değer: '0,2', Kapsam: 'Scope 1', Grup: 'Yakıt' }]
  const cols = guessPackColumns(Object.keys(rows[0]))
  let k = 0; const id = () => `n${++k}`
  const loaded = applyPack(base, P(), planPack(rows, cols, O), id), FM = factorMap(loaded)

  it('birimin içindeki CO2e yazımı ayrıştırılır', () => {
    expect(parseUnit('kg CO2e/kWh')).toEqual({ unit: 'kWh', mass: 'kg', extra: '' }); expect(parseUnit('tCO2e/ton')).toEqual({ unit: 't', mass: 't', extra: '' })
    expect(parseUnit('g CO₂-eq per t.km')).toEqual({ unit: 't.km', mass: 'g', extra: '' }); expect(parseUnit('kWh (Net CV)')).toEqual({ unit: 'kWh', extra: 'Net CV' }); expect(parseUnit('m2')).toMatchObject({ unit: 'm2' }); expect(parseUnit(' ')).toBeNull()
  })
  it('paket okunur: değer, kapsam, kategori, enerji', () => {
    expect(cols).toEqual({ code: 'Kod', name: 'Ad', unit: 'Birim', value: 'Değer', scope: 'Kapsam', group: 'Grup' })
    const f = packFactors(loaded, 'p26')
    expect(f.map(x => [x.code, x.basis.kind === 'direct' && x.basis.co2e, x.unit, x.scope, x.s3cat])).toEqual([['F1', 2.35, 'kg', 3, 1], ['F2', 900, 't', 3, 1], ['F3', 0.2, 'kWh', 1, undefined]])
    expect(f[2]).toMatchObject({ energy: 'fuel', basis: { gj: 0.0036 }, source: 'EPD arşivi', year: 2026, verification: 'paket' })
  })
  it('hatalı ve gereksiz satırlar ayrılır', () => {
    const one = (x: object) => planPack([{ Ad: 'x', Birim: 'kg', Değer: 1, Gaz: 'kg CO2e', ...x }], { name: 'Ad', unit: 'Birim', value: 'Değer', gas: 'Gaz', scope: 'Kapsam', s3cat: 'Kat', group: 'Grup' }, O)[0]
    expect(one({}).status).toBe('yeni'); expect(one({ Gaz: 'kg CO2e of CH4 per unit' }).status).toBe('atla'); expect(one({ Değer: '' }).status).toBe('atla'); expect(one({ Kapsam: 'Outside of Scopes' }).status).toBe('atla')
    expect(one({ Değer: -1 }).message).toMatch(/Eksi/); expect(one({ Değer: '1.234' }).message).toMatch(/iki türlü/); expect(one({ Değer: 'yok' }).message).toMatch(/sayı değil/); expect(one({ Birim: '' }).message).toBe('Birim boş'); expect(one({ Kat: '19' }).message).toMatch(/geçersiz/)
    expect(one({ Kat: '4. Taşıma' }).factor).toMatchObject({ s3cat: 4 }); expect(one({ Grup: 'Waste disposal' }).factor).toMatchObject({ s3cat: 5 }); expect(one({ Gaz: 't CO2e' }).factor!.basis).toMatchObject({ co2e: 1000 })
    const two = planPack([{ Ad: 'x', Birim: 'kg', Değer: 1 }, { Ad: 'x', Birim: 'kg', Değer: 1 }, { Ad: 'x', Birim: 'kg', Değer: 2 }], { name: 'Ad', unit: 'Birim', value: 'Değer' }, O)
    expect(two.map(x => x.status)).toEqual(['yeni', 'atla', 'hata'])
  })
  it('aynı paketin yeni sürümü kimliği korur, dosyada olmayanı silmez', () => {
    const plan = planPack([{ ...rows[0], Değer: '2,10' }, { ...rows[2] }], cols, O, packFactors(loaded, 'p26'))
    expect(plan.map(p => p.status)).toEqual(['guncel', 'ayni'])
    const s2 = applyPack(loaded, P(), plan, id), f = packFactors(s2, 'p26')
    expect(s2.packs).toHaveLength(1); expect(f).toHaveLength(3); expect(f[0].id).toBe(packFactors(loaded, 'p26')[0].id); expect(f[0].basis).toMatchObject({ co2e: 2.1 })
    expect(removePack(s2, 'p26').customFactors).toHaveLength(0)
  })
  const T = mapTargets(loaded, FM, 'malzeme', 2026), pool = packFactors(loaded, 'p26'), sug = suggester(pool, FM)
  it('öneriler: ad, benzer ad, önceki paketin kodu', () => {
    expect(T.map(t => { const x = sug(t); return [x?.factor.code, x?.reason] })).toEqual([['F1', 'ad'], ['F2', 'benzer']])
    const s2 = applyPack({ ...loaded, materials: loaded.materials.map((m, i) => i ? m : { ...m, name: 'Bambaşka', factorId: pool[0].id }) }, P('p27', 2027), planPack(rows, cols, { ...O, year: 2027 }), id), F2 = factorMap(s2)
    const r = suggester(packFactors(s2, 'p27'), F2)(mapTargets(s2, F2, 'malzeme', 2026)[0]); expect(r?.reason).toBe('karsilik'); expect(r?.factor.year).toBe(2027)
    // Aynı kod iki yılda: Excel'den eşlemede en yeni yıl
    expect(planMaster(s2, F2, 'malzeme', [{ k: '100300', n: 'Karton kutu', f: 'F2' }], { code: 'k', name: 'n', factorId: 'f' })[0].rec).toMatchObject({ factorId: r!.factor.id.replace(/.*/, packFactors(s2, 'p27')[1].id) })
    expect(planMaster(s2, F2, 'malzeme', [{ k: '100200', n: 'Bambaşka', f: 'F1' }], { code: 'k', name: 'n', factorId: 'f' })[0].status).toBe('ayni')
  })
  it('sürüm geçmişi paket sürümüyle başlar', () => expect(history[0].version).toBe(pkg.version))
  it('faktörün birimi değişince miktar çevrilir', () => { expect(rebase(0.74, 't', 'kg')).toBe(740); expect(rebase(5, 'm³', 'MWh')).toBe(5); expect(rebase(5, undefined, 'kg')).toBe(5) })
  it('bir sözcüğü ortak karşıt adlar önerilmez', () => {
    const g = suggester([{ ...pool[0], id: 'z', name: 'İkincil alüminyum biyet' }], FM)
    expect(g({ ...T[0], name: 'Birincil alüminyum' })).toBeNull(); expect(g({ ...T[0], name: 'Alüminyum biyet' })?.reason).toBe('benzer')
  })
  const act = (x: object) => ({ id: id(), siteId: 's', period: '2026-03', source: 'excel' as const, factorId: 'm-steel-primary', materialId: 'a', quantity: 10, ...x })
  it('malzeme eşlemesi: birim dönüşümü, etki ve yılın kayıtları', () => {
    const s = { ...loaded, activities: [act({}), act({ period: '2025-03' })] }, picks = [{ target: T[0], factorId: pool[0].id }, { target: T[1], factorId: pool[1].id }]
    expect(pickEffect(s, FM, picks[0], 'AR6')).toMatchObject({ before: 2861.58251, after: 2350 }); expect(pickEffect(s, FM, picks[1], 'AR6').after).toBeNull()
    const a = applyMapping(s, FM, picks, 2026, false, id)
    expect(a.materials[0].factorId).toBe(pool[0].id); expect(a.materials[1].factorId).toBe(''); expect(a.activities).toEqual(s.activities)
    const b = applyMapping(s, FM, [picks[0], { ...picks[1], perUnit: 0.0005 }], 2026, true, id)
    expect(b.materials[1]).toMatchObject({ factorId: pool[1].id, perUnit: 0.0005 }); expect(b.activities.map(x => [x.factorId, x.quantity])).toEqual([[pool[0].id, 10000], ['m-steel-primary', 10]])
    expect(sumRows(computeRows(b, FM, { year: 2026 })).total).toBeCloseTo(23500)
  })
  it('faaliyet eşlemesi yılı, akışı ve kayıtlı aktarımı birlikte değiştirir', () => {
    const el = applyPack(base, P(), planPack([{ Kod: 'E', Ad: 'Yeşil elektrik', Birim: 'kWh', Değer: 0.4, Kapsam: '2', Grup: 'Elektrik' }], cols, O), id), e = el.customFactors[0], map = { ...emptyMapping('faaliyet'), values: { factor: { Elektrik: 'el-dist' }, site: {}, product: {} } }
    const s: AppState = { ...el, activities: [act({ factorId: 'el-dist', materialId: undefined, quantity: 5 })], mappings: [{ id: 'm', name: 'x', columns: [], mapping: map }], flows: [{ id: 'f', name: 'f', siteId: 's', year: 2026, edges: [], nodes: [N('k', 'kaynak', { factorId: 'el-dist', quantity: 5 })] }] }, M = factorMap(s)
    const t = mapTargets(s, M, 'faaliyet', 2026); expect(t).toHaveLength(1)
    const r = applyMapping(s, M, [{ target: t[0], factorId: e.id }], 2026, false, id)
    expect(r.activities[0]).toMatchObject({ factorId: e.id, quantity: 5000 }); expect(r.flows[0].nodes[0]).toMatchObject({ factorId: e.id, quantity: 5000 }); expect(r.mappings[0].mapping.values.factor.Elektrik).toBe(e.id)
    expect(usedFactors(r).has(e.id)).toBe(true); expect(sumRows(computeRows(r, M)).s2).toBeCloseTo(2000); expect(sumRows(computeRows(r, M)).gj).toBeCloseTo(18)
  })
  it('hazır ürün faktörü ve ürün kalemi', () => {
    const p = { id: 'p', sku: 'PRF', name: 'Profil', unit: 'adet', massKg: 12, siteId: 's', production: {}, lines: [] }, s = { ...loaded, products: [p] }
    const t = mapTargets(s, FM, 'urun', 2026); expect(t[0].fresh).toBe(true)
    const r = applyMapping(s, FM, [{ target: t[0], factorId: pool[0].id }], 2026, false, id)
    expect(r.products[0].lines[0]).toMatchObject({ qty: 12, stage: 'hammadde' }); expect(computePcf(r, FM, r.products[0], 2026).gate).toBeCloseTo(28.2)
    const t2 = mapTargets(r, FM, 'urun', 2026)[0], r2 = applyMapping(r, FM, [{ target: t2, factorId: pool[1].id }], 2026, false, id)
    expect(r2.products[0].lines[0]).toMatchObject({ factorId: pool[1].id, qty: 0.012 })
  })
  it('20.000 malzeme ve 4.000 faktör için öneri makul sürede çıkar', () => {
    const f = Array.from({ length: 4000 }, (_, i) => ({ ...pool[0], id: `x${i}`, code: `C${i}`, name: `Çelik ürün ${i}` })), m = new Map(f.map(x => [x.id, x])), g = suggester(f, m), t = performance.now()
    const r = Array.from({ length: 20000 }, (_, i) => g({ key: String(i), code: '', name: `Çelik ürün ${i}`, unit: 'kg', factorId: '', materialId: 'x' })); expect(r.filter(x => x?.reason === 'ad')).toHaveLength(4000); expect(performance.now() - t).toBeLessThan(5000)
  })
})

describe('sayaç okumaları', () => {
  const s = { ...emptyState(), meters: [{ id: '1', tag: 'E1', name: 'Hat', siteId: 'a', medium: 'Elektrik', unit: 'kWh' }, { id: '2', tag: 'E2', name: 'Kompresör', siteId: 'a', medium: 'Elektrik', unit: 'MWh' }, { id: '3', tag: 'H', name: 'Hava', siteId: 'a', medium: 'Basınçlı hava', unit: 'm³' }],
    readings: [['E1', '2026-01', 60000], ['E2', '2026-01', 35], ['E1', '2026-02', 9000], ['H', '2026-01', 500], ['YOK', '2026-03', 7], ['E1', '2025-01', 1]].map(([tag, period, value], i) => ({ id: String(i), tag, period, value, source: 'api' })),
    activities: [{ id: 'x', siteId: 'a', period: '2026-01', factorId: 'el-trans', quantity: 100, source: 'api' }, { id: 'y', siteId: 'b', period: '2026-01', factorId: 'el-dist', quantity: 900, source: 'api' }] } as unknown as AppState
  const rows = meterYears(s, 2026)
  it('yılın ayları sayaç başına dizilir, kayıtsız etiket de görünür', () => {
    expect(rows.find(r => r.tag === 'E1')).toMatchObject({ total: 69000, known: true, unit: 'kWh' }); expect(rows.find(r => r.tag === 'E1')!.months.slice(0, 3)).toEqual([60000, 9000, null]); expect(rows.find(r => r.tag === 'YOK')).toMatchObject({ known: false, unit: '' })
  })
  it('birimler çevrilip aynı tesisin aynı ayıyla karşılaştırılır', () => { expect(checkMeters(s, rows, F, 2026)).toEqual([{ siteId: 'a', medium: 'Elektrik', unit: 'MWh', meters: 2, measured: 95, billed: 100 }]) })
})

describe('Excel sayı biçimi', () => {
  it('küsuratlı sütun iki basamak, faktör ve küçük değer yuvarlanmaz, tam sayı sütunu düz kalır', () => {
    expect(columnFormat('kg CO2e', [40887, 37745.4])).toBe('#,##0.00'); expect(columnFormat('Faktör değeri', [1.9397, 462])).toBe('#,##0.00####'); expect(columnFormat('Pay', [.0004, 1])).toBe('#,##0.00####')
    expect(columnFormat('Yıl', [2026, 2025])).toBeNull(); expect(columnFormat('Ad', ['a', null])).toBeNull()
  })
})

describe('Ana veri türü tahmini', () => {
  it('adresten ya da sütunlardan bulur, emin değilse boş bırakır', () => {
    const c = ['Tag', 'Name', 'Werks', 'Enerji', 'Unit']
    expect(guessKind(c, 'http://x/sap/ZMANYEZIT_SRV/SayacSet')).toBe('sayac'); expect(guessKind(c)).toBe('sayac'); expect(guessKind(c, 'Manyezit/Sayac')).toBe('sayac')
    const m = ['Matnr', 'Maktx', 'Meins']
    expect(guessKind(m)).toBeUndefined(); expect(guessKind(m, 'http://x/MalzemeSet?$top=5')).toBe('malzeme'); expect(guessKind(m, 'http://x/A_Product/')).toBe('urun')
    expect(guessKind(['Lifnr', 'Name1', 'Land1'])).toBe('tedarikci'); expect(guessKind(['Donem', 'Miktar'])).toBeUndefined()
  })
})

describe('Sayaç adı önerisi', () => {
  const site = (id: string, code: string) => ({ id, code, name: id, city: '', country: '', share: 100 }), asset = (code: string, name: string, siteId: string) => ({ id: code, code, name, siteId, kind: 'hat' as const })
  const read = (tag: string, value: number) => ({ id: tag, tag, period: '2026-01', value }), act = (siteId: string, factorId: string, quantity: number) => ({ id: siteId + factorId, siteId, period: '2026-01', factorId, quantity, source: 'api' as const })
  const s = { ...emptyState(), sites: [site('a', '2100'), site('b', '2200')], assets: [asset('KTH-DF1', 'Döner fırın 1 (sinter)', 'a'), asset('KTH-DF2', 'Döner fırın 2 (sinter)', 'a'), asset('TVS-KF', 'Kalsinasyon fırını', 'b')], activities: [act('a', 'ng-m3', 1000), act('a', 'el-dist', 50)],
    meters: [], readings: [read('KTH-GAZ-F1', 990), read('KTH-ELK-DF', 48000), read('TVS-ELK-KF', 7), read('TVS-ELK-FR', 7), read('XYZ', 1)] } as unknown as AppState
  const g = new Map(guessMeters(s, new Map(FACTORS.map(f => [f.id, f]))).map(x => [x.tag, x]))
  it('adı ekipmandan, tesisi önekten, birimi faturadan bulur', () => {
    expect(g.get('KTH-GAZ-F1')).toMatchObject({ name: 'Döner fırın 1 doğal gaz', siteId: 'a', medium: 'Doğal gaz', unit: 'm³' })
    expect(g.get('KTH-ELK-DF')).toMatchObject({ name: 'Döner fırın 1 ve Döner fırın 2 elektrik', unit: 'kWh' })
  })
  it('emin olmadığını boş bırakır', () => {
    expect(g.get('TVS-ELK-KF')).toMatchObject({ name: 'Kalsinasyon fırını elektrik', siteId: 'b', unit: '' }); expect(g.get('TVS-ELK-FR')!.name).toBe('Elektrik (FR)')
    expect(g.get('XYZ')).toMatchObject({ name: 'XYZ', siteId: '', medium: '', unit: '' }); expect(guessMeters({ ...s, meters: [{ id: '1', tag: 'XYZ', name: 'x', siteId: 'a', unit: 't' }] }, new Map())).toHaveLength(4)
  })
})
