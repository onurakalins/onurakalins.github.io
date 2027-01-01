import { describe, expect, it } from 'vitest'
import veri from '../deneme-sunucusu/ornek.json'
import { FACTORS } from '../src/data/factors'
import { answerLost, LOST, lostPlates, addFlow, addRecipes, approved, expected, finishedSample, isSample, MASTER_IDS, missingFreight, MONTH_IDS, pointTo, REPLIES, results, sampleBody, sampleForm, sampleRows, startSample, takeRows } from '../src/data/ornek'
import { oddFuel, per100 } from '../src/engine/arac'
import { computeCbam } from '../src/engine/cbam'
import { computeFlow, flowByProduct } from '../src/engine/flow'
import { computePcf } from '../src/engine/product'
import type { Factor } from '../src/engine/types'
// @ts-expect-error düz JavaScript modülü
import { answer } from '../deneme-sunucusu/deneme-sunucusu.cjs'
// @ts-expect-error düz JavaScript modülü
import { readBody } from '../supabase/functions/yaprak-tedarikci/sunucu.js'

const F = new Map<string, Factor>(FACTORS.map(f => [f.id, f])), sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
const row = (site: string, k: string) => sum(veri.tuketim.find(x => x.Tesis === site && x.Kaynak === k)!.Aylar), both = (k: string) => row('1010', k) + row('1020', k)
let n = 0; const uid = () => `u${++n}`
const pulled = () => { let s = startSample('http://127.0.0.1:1'); for (const id of [...MASTER_IDS, ...MONTH_IDS]) s = takeRows(s, F, id, sampleRows(id), uid).state; return s }

describe('örnek şirket', () => {
  it('veri kendi içinde tutarlı: alım = üretim × reçete, her dizi 12 ay, sayaçların toplamı faturadır', () => {
    for (const x of [...veri.tuketim, ...veri.okuma, ...veri.uretim]) expect(x.Aylar).toHaveLength(12)
    const R = veri.recete as Record<string, Record<string, number>>
    for (const code of Object.keys(R['PRF-6063'])) veri.tuketim.find(x => x.Kaynak === code)!.Aylar.forEach((v, m) => expect(v).toBeCloseTo(sum(veri.uretim.map(u => u.Aylar[m] * R[u.Urun][code])), 1))
    for (const [k, tags] of [['Doğal gaz', ['GBZ-GAZ-01', 'GBZ-GAZ-02', 'GBZ-GAZ-03']], ['Elektrik', ['GBZ-ELK-01', 'GBZ-ELK-02', 'GBZ-ELK-03', 'GBZ-ELK-04']]] as const) expect(sum(veri.okuma.filter(x => (tags as readonly string[]).includes(x.Tag)).flatMap(x => x.Aylar))).toBeCloseTo(row('1010', k), 6)
  })
  it('sunucunun verdiği satırlar hazır sonuçta kullanılanlarla aynı', () => {
    for (const c of startSample('http://127.0.0.1:1').connections) expect(JSON.parse(answer(new URL(c.url)).body).d.results, c.id).toEqual(sampleRows(c.id))
  })
  it('çekilen veri elle seçim gerektirmeden doğru faktöre eşlenir, ikinci çekme bir şey eklemez', () => {
    const s = pulled(), by = (k: string) => { const a = s.activities.find(x => x.ref?.endsWith(k) && x.period === '2026-06'); return a?.factorId }
    expect(Object.fromEntries(['GAZ', 'ELK', 'LPG', 'SGT', 'BYT', 'KLC', 'KRT', 'FLM', 'PLT', '-SU', 'HRD', 'ATK', 'SRV', 'BNZ', 'UCS', 'OTL'].map(k => [k, by(k)]))).toEqual({
      GAZ: 'ng-m3', ELK: 'el-dist', LPG: 'lpg-kg', SGT: 'r410a', BYT: 'm-al-recycled', KLC: 'm-al-primary', KRT: 'm-board', FLM: 'm-ldpe', PLT: 'm-wood', '-SU': 'water', HRD: 'w-metal', ATK: 'w-landfill', SRV: 'c-bus', BNZ: 'petrol-car', UCS: 't-air-short', OTL: 't-hotel' })
    expect([s.sites, s.partners, s.materials, s.products, s.meters, s.assets, s.activities, s.readings].map(x => x.length)).toEqual([2, 3, 5, 2, 9, 6, 205, 108]); expect([s.carriers.length, s.routes.length]).toEqual([4, 19]); expect(s.shipments.every(x => x.conn === 'ornek-sevkiyat' && x.legs.length === 1 && (x.legs[0].carrierId || x.legs[0].plate))).toBe(true); expect([s.trucks.length, s.fuelLogs.length, s.fuelLogs.every(l => per100(l)! > 28 && per100(l)! < 35), oddFuel(s.fuelLogs).size]).toEqual([4, veri.yakit.reduce((a, x) => a + x.Litre.filter(Boolean).length, 0), true, 0]); expect(s.shipments).toHaveLength(641); expect(s.shipments.reduce((a, x) => a + x.tons, 0)).toBeCloseTo(7100 + 5900 * 1.05 + 1200 * 1.05 + (row('1010', '200301') + row('1010', '200302') + row('1010', '200303')) / 1000, 6)
    const road = new Set(s.routes.filter(r => r.mode === 'kara').map(r => r.id)); expect(s.shipments.every(x => !!x.legs[0].plate === road.has(x.legs[0].routeId) && !!x.legs[0].trip === road.has(x.legs[0].routeId))).toBe(true)
    expect(s.shipments.filter(x => x.direction === 'gelen').every(x => x.partnerId && x.materialId)).toBe(true); expect(s.shipments.filter(x => x.direction === 'giden').every(x => x.productId)).toBe(true); const paid = (country: string) => s.shipments.filter(x => x.party === country).every(x => x.payer === 'musteri'); expect([paid('Örnek Fenster GmbH'), paid('Örnek Tubos Lda.'), paid('Örnek Cephe Sistemleri A.Ş.'), paid('Örnek Serramenti S.r.l.')]).toEqual([true, true, false, false])
    expect(new Set(s.activities.map(a => a.period)).size).toBe(12); expect(s.activities.some(a => a.partial)).toBe(false)
    expect(s.products.map(p => p.production['2026'])).toEqual([5900, 1200])
    const again = takeRows(s, F, MONTH_IDS[0], sampleRows(MONTH_IDS[0]), uid); expect(again.state.activities).toHaveLength(205); expect(again.text).toBe('Yeni veri yok'); expect(takeRows(s, F, 'ornek-sevkiyat', sampleRows('ornek-sevkiyat'), uid).text).toBe('Yeni sevkiyat yok')
  })
  it('taşımadan önceki sürümde açılmış örnekte eksik güzergâh ve nakliyeciler bulunur', () => {
    const s = pulled(), old = { ...s, routes: [], carriers: [], shipments: [], trucks: [] }; expect(missingFreight(s)).toEqual([]); expect(() => takeRows(old, F, 'ornek-sevkiyat', sampleRows('ornek-sevkiyat'), uid)).toThrow('Güzergâh ana veride yok')
    let x: typeof s = old; for (const id of [...missingFreight(x), 'ornek-sevkiyat']) x = takeRows(x, F, id, sampleRows(id), uid).state; expect([x.routes.length, x.carriers.length, x.shipments.length]).toEqual([19, 4, 641]); expect(missingFreight({ ...s, routes: s.routes.slice(0, 3) })).toEqual(['ornek-guzergah'])
  })
  it('önceki sürümün örneğindeki araç motorini yeniden çekince yakıt listesine bırakır', () => {
    const s = pulled(), a = s.activities[0], old = { ...s, activities: [...s.activities, { ...a, id: 'eski', factorId: 'diesel-car', ref: '1010-2026-01-MTR' }, { ...a, id: 'elle', conn: undefined, factorId: 'diesel-car', ref: 'X-MTR' }] }
    expect(takeRows(old, F, 'ornek-tuketim', sampleRows('ornek-tuketim'), uid).state.activities.filter(x => x.factorId === 'diesel-car').map(x => x.id)).toEqual(['elle'])
  })
  it('toplamlar elle yapılan hesapla tutar', () => {
    const s = finishedSample('http://127.0.0.1:1'), f = new Map([...F, ...s.customFactors.map(x => [x.id, x] as const)]), r = Object.fromEntries(results(s, f).map(x => [x.key, x.value]))
    const fuel = (ncv: number, co2: number, ch4: number, n2o: number) => ncv * (co2 + ch4 * 29.8 / 1000 + n2o * 273 / 1000) / 1000
    const diesel = fuel(.0359, 74.1, 3.9, 3.9), litres = (l: string[]) => sum(veri.yakit.filter(x => l.includes(x.Plaka)).flatMap(x => x.Litre)), paid = ['42 ORN 301', '06 ORN 777'], month = (x: Record<string, unknown>) => +String(x.Wadat).slice(4, 6)
    expect(r.s1).toBeCloseTo(both('Doğal gaz') * fuel(.03454, 56.1, 1, .1) + row('1010', 'LPG') * fuel(.0473, 63.1, 1, .1) + litres(['34 ORN 101', '34 ORN 102', '34 ORN 103']) * diesel + row('1020', 'Benzin') * fuel(.033, 69.3, 25, 8) + 8 * (771 + 3740) / 2 / 1000, 6)
    expect(r.s2).toBeCloseTo(both('Elektrik') * .462, 6)
    // Taşıma: sunucunun verdiği her yük × güzergâhın mesafesi × taşıma yolunun DEFRA 2026 ortalaması
    const burn: Record<string, number> = { 'Kara yolu': .10356, 'Deniz yolu': .01612, 'Demir yolu': .02583, 'Hava yolu': .89939 }, ours = (x: Record<string, unknown>) => ['34 ORN 101', '34 ORN 102'].includes(String(x.Plaka)) || x.Plaka === '34 ORN 103' && month(x) > 6, freight = litres(paid) * diesel + sum(sampleRows('ornek-sevkiyat').filter(x => !ours(x) && !paid.includes(String(x.Plaka))).map(x => { const g = veri.ana.Guzergah.find(y => y.Route === x.Route)!; return Number(x.Brgew) / (x.Gewei === 'KG' ? 1000 : 1) * g.Distz * burn[g.Yol] })) / 1000
    const metal = 5900 * .75 + 1200 * .6, prim = 5900 * .3 + 1200 * .45
    expect(r.s3).toBeCloseTo(metal * .72 + prim * 7.9 + (row('1010', '200301') * 1198.23866 + row('1010', '200302') * 2963.59114 + row('1010', '200303') * 269.50416) / 1e6 + row('1010', 'Şebeke suyu') * .1913 / 1000
      + freight + (metal + prim - 7100) * 4.65358 / 1000 + 71 * .52058023 + row('1010', 'Personel servisi (otobüs)') * .03948 / 1000
      + row('1020', 'Uçuş, kısa mesafe ekonomi') * .12576 / 1000 + row('1020', 'Otel konaklaması (Türkiye)') * .0321, 2)
    expect(r.toplam).toBeCloseTo(r.s1 + r.s2 + r.s3, 6)
  })
  it('akış, ürün ve CBAM uyarısız hesaplanır, bütün enerji ürünlere dağılır', () => {
    const s = finishedSample('http://127.0.0.1:1'), f = new Map([...F, ...s.customFactors.map(x => [x.id, x] as const)]), res = computeFlow(s, s.flows[0], f, 'AR6'), by = flowByProduct(s.flows[0], res, s.products)
    expect(res.issues).toEqual([]); expect(sum(Object.values(by).map(x => x.total))).toBeCloseTo(res.allocated); expect(res.allocated).toBeCloseTo(res.sourceTotal)
    for (const p of s.products) { const x = computePcf(s, f, p, 2026); expect(x.warnings).toEqual([]); expect(x.real).toBeGreaterThan(.98) }
    const c = computeCbam(s, f, 2026); expect(c).toHaveLength(2); expect(c.flatMap(x => x.warnings)).toEqual([])
  })
  it('adım adım yol hazır sonuçla aynı yere varır', () => {
    let s = pulled(); expect(isSample(s)).toBe(true); expect(REPLIES.some(r => approved(s, r))).toBe(false)
    s = addRecipes(addFlow(s)); expect(addFlow(s)).toBe(s)
    expect(lostPlates(s, F)).toMatchObject([{ plate: LOST, clue: 'ikisi', trips: 19 }]); s = answerLost(s, F, uid); expect(lostPlates(s, F)).toEqual([])
    const before = results(s, F), goal = expected(); expect(before.find(x => x.key === 's2')!.value).toBeCloseTo(goal.find(x => x.key === 's2')!.value); expect(before.find(x => x.key === 's3')!.value).toBeGreaterThan(goal.find(x => x.key === 's3')!.value)
    expect(REPLIES.every(r => approved(finishedSample('x'), r))).toBe(true)
    expect(pointTo(s, 'http://127.0.0.1:2').connections[0].url).toBe('http://127.0.0.1:2/sap/opu/odata/sap/ZORNEK_SRV/TesisSet'); expect(pointTo(s, 'http://127.0.0.1:1')).toBe(s)
  })
  it('örnek API gövdesi servisin denetiminden geçer', () => {
    const s = pulled(), form = sampleForm(s, F, '300020'); expect(form.mats.map(m => m.code)).toEqual(['100102'])
    const r = readBody(form, sampleBody('300020'), (k: string) => k, Date.parse('2026-12-26')); expect(r.problems).toEqual([]); expect(r.value.items[0].f).toEqual(form.prev!.items[0].f)
    expect(() => sampleForm(startSample('x'), F, '300010')).toThrow('Önce ana verileri')
  })
})
