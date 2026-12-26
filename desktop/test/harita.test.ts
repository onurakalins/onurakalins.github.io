import { describe, expect, it } from 'vitest'
import { emptyState } from '../src/data/bos'
import data from '../src/data/harita.json'
import { finishedSample } from '../src/data/ornek'
import names from '../src/data/yerler.json'
import { crow, findPlace, gazetteer, locate, movePlace, openSea, project, routeMap, seaPath, searchPlaces, tooShort, unproject, type MapData, type Point } from '../src/engine/harita'
import { saveRecord, type Rec } from '../src/engine/master'
import type { AppState, Route } from '../src/engine/types'

const M = data as MapData, G = gazetteer(names, M), sea = openSea(M), S = () => sea
const route = (id: string, origin: string, destination: string, mode: Route['mode'] = 'kara', km = 0): Route => ({ id, code: id, name: '', origin, destination, mode, km })
const state = (...routes: Route[]): AppState => ({ ...emptyState(), sites: [{ id: 'f', code: '1010', name: 'Merkez Fabrika', city: 'Gebze', country: 'Türkiye', share: 100 }], routes })
const len = (p: Point[]) => p.slice(1).reduce((a, x, i) => a + crow(p[i], x), 0)
const COORD = { Ambarli: [28.68, 40.97], Hamburg: [9.99, 53.55], Lizbon: [-9.14, 38.72], Sanghay: [121.47, 31.23], NewYork: [-74, 40.71], LA: [-118.24, 34.05], Mersin: [34.64, 36.8] } satisfies Record<string, Point>

describe('yer adından konum', () => {
  it('Türkçe adları, ekleri ve kuruluşun tesislerini tanır', () => {
    const at = (t: string) => { const x = findPlace(G, t); return x && [x.name, x.country, x.region] }
    for (const [t, want] of [['Gebze', ['Gebze', 'TR', 'Kocaeli']], ['KONYA', ['Konya', 'TR', 'Konya']], ['Münih', ['Münih', 'DE']], ['Munich', ['Münih', 'DE']], ['Lizbon', ['Lizbon', 'PT']], ['Gebze Fabrikası', ['Gebze', 'TR']], ['Ambarlı Limanı', ['Ambarlı', 'TR', 'İstanbul']], ['Hamburg Limanı', ['Hamburg', 'DE']], ['Hannover', ['Hannover', 'DE']], ['Dilovası OSB', ['Dilovası', 'TR']], ['Bükreş', ['Bükreş', 'RO']], ['İzmir / Aliağa', ['Aliağa', 'TR', 'İzmir']], ['Kocaeli, Gebze', ['Gebze', 'TR']], ['Şanghay', ['Şanghay', 'CN']], ['istanbul', ['İstanbul', 'TR']], ['Paris, Fransa', ['Paris', 'FR']], ['Eskişehir', ['Eskişehir', 'TR']]] as [string, string[]][]) expect(at(t)?.slice(0, want.length), t).toEqual(want)
    expect(findPlace(G, 'Almanya')).toMatchObject({ rough: true, name: 'Almanya', country: 'DE' }); expect(findPlace(G, 'Birleşik Krallık')).toMatchObject({ rough: true, country: 'GB' }); expect(findPlace(G, 'Londra, UK')).toMatchObject({ name: 'Londra', country: 'GB' }); expect(findPlace(G, 'Kocaeli')).toMatchObject({ rough: true }); for (const x of ['', 'Müşteri deposu', 'qwxz']) expect(findPlace(G, x), x).toBeNull()
    expect(locate(state(), G, 'Merkez Fabrika')).toMatchObject({ name: 'Gebze', country: 'TR' }); expect(locate(state(), G, '1010')).toMatchObject({ name: 'Gebze' })
  })
  it('81 ilin hepsi haritada, adıyla bulunur ve merkezi kendi ilinde', () => { expect(M.iller).toHaveLength(81); for (const x of M.iller) { const f = findPlace(G, x.ad)!; expect(f?.country, x.ad).toBe('TR'); expect(crow(f.at, unproject([x.x, x.y], M.w)), x.ad).toBeLessThan(130) } })
  it('aramada önce tam ad ve Türkiye gelir', () => { expect(searchPlaces(G, 'gebz')[0].name).toBe('Gebze'); expect(searchPlaces(G, 'hamb')[0].name).toBe('Hamburg'); expect(searchPlaces(G, 'g')).toEqual([]) })
})
describe('harita çizgileri', () => {
  it('örnek şirketin güzergâhları eksiksiz çizilir, mesafeler kuş uçuşundan uzundur', () => { const m = routeMap(finishedSample('x'), G, S, M.w); expect(m.lost).toEqual([]); expect(m.lines).toHaveLength(19); expect(m.lines.filter(tooShort)).toEqual([]); expect(m.lines.filter(l => l.home)).toHaveLength(11) })
  it('izdüşüm gidip gelir', () => { for (const p of Object.values(COORD)) { const q = unproject(project(p, M.w), M.w); expect(q[0]).toBeCloseTo(p[0], 9); expect(q[1]).toBeCloseTo(p[1], 9) } })
  it('deniz hattı boğazlardan ve Süveyş\'ten geçer, uzunluğu gerçeğe yakındır', () => {
    // Bilinen liman mesafeleri, km (yaklaşık)
    for (const [a, b, km] of [['Ambarli', 'Hamburg', 6200], ['Ambarli', 'Lizbon', 3900], ['Ambarli', 'Sanghay', 14700], ['Hamburg', 'NewYork', 6700], ['Sanghay', 'LA', 10600], ['NewYork', 'LA', 9150], ['Mersin', 'Ambarli', 1200]] as [keyof typeof COORD, keyof typeof COORD, number][]) { const d = len(seaPath(sea, COORD[a], COORD[b])); expect(d / km, `${a} ${b}`).toBeGreaterThan(.85); expect(d / km, `${a} ${b}`).toBeLessThan(1.15) }
  })
  it('hatlar, bulunamayan yerler ve yurt içi ayrımı', () => {
    const s = state(route('a', 'Konya', 'Gebze', 'kara', 600), route('b', 'Ambarlı', 'Hamburg', 'deniz', 5900), route('c', 'Bilinmeyen yer', 'Gebze'), route('d', 'Konya', 'Münih', 'kara', 300), route('e', 'Konya', 'Gebze', 'demir', 600)), m = routeMap(s, G, S, M.w), by = new Map(m.lines.map(l => [l.id, l]))
    expect([...by.keys()]).toEqual(['a', 'b', 'd', 'e']); expect(m.lost).toEqual(['Bilinmeyen yer']); expect(by.get('a')!.home).toBe(true); expect(by.get('b')!.home).toBe(false); expect(m.lines.filter(tooShort).map(l => l.id)).toEqual(['d']); expect(by.get('a')!.path[16]).not.toEqual(by.get('e')!.path[16])
    for (const l of m.lines) for (const p of l.path) expect(p.every(Number.isFinite)).toBe(true)
  })
  it('elle düzeltilen konum aynı adlı bütün güzergâhlara geçer, ad değişince düşer', () => {
    let s = movePlace(state(route('a', 'Depo X', 'Gebze'), route('b', 'Konya', 'depo x')), 'Depo X', [32.123456, 39.5]); expect(s.routes[0].originAt).toEqual([32.1235, 39.5]); expect(s.routes[1].destinationAt).toEqual([32.1235, 39.5]); expect(routeMap(s, G, S, M.w).lost).toEqual([]); expect(locate(s, G, 'Depo X', s.routes[0].originAt)).toMatchObject({ manual: true, country: 'TR' })
    s = saveRecord(s, 'guzergah', { ...s.routes[0], km: 5 } as unknown as Rec); expect(s.routes[0].originAt).toBeDefined(); s = saveRecord(s, 'guzergah', { ...s.routes[0], origin: 'Bolu' } as unknown as Rec); expect('originAt' in s.routes[0]).toBe(false); expect('destinationAt' in movePlace(s, 'depo x').routes[1]).toBe(false)
  })
})
