import { fold as low } from './importer'
import type { AppState, Mode, Route } from './types'

/** [boylam, enlem] */
export type Point = [number, number]
export interface Shape { k: string; ad: string; x: number; y: number; /** Adın önem sırası, 1 en önemli */ s?: number; /** İki harfli ülke kodu */ i?: string; d: string }
export interface MapData { w: number; ulkeler: Shape[]; iller: Shape[]; deniz: { ust: number; satirlar: string[] } }
export interface Place { name: string; country: string; region: string; at: Point; pop: number; alt: string[] }
/** rough: şehir değil, il ya da ülke adından bulundu */
export interface Spot { at: Point; name: string; region: string; country: string; rough?: boolean; manual?: boolean }

const fold = (t: string) => low(t).replace(/[^a-z0-9]+/g, ' ').trim(), RAD = Math.PI / 180
export const project = ([lon, lat]: Point, w: number): Point => [(lon + 180) / 360 * w, (1 - Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * RAD / 2)) / Math.PI) / 2 * w]
export const unproject = ([x, y]: Point, w: number): Point => [x / w * 360 - 180, Math.atan(Math.sinh((1 - y / w * 2) * Math.PI)) / RAD]
/** Kuş uçuşu mesafe, km */
export function crow([a, b]: Point, [c, d]: Point) { const h = Math.sin((d - b) * RAD / 2) ** 2 + Math.cos(b * RAD) * Math.cos(d * RAD) * Math.sin((c - a) * RAD / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))) }

/* ---------- Yer adları ---------- */
// GeoNames'te olmayan liman, havalimanı ve sanayi ilçeleri. Koordinatlar yaklaşıktır, haritada gösterim içindir
const EXTRA: [string, string, number, number, ...string[]][] = [['Ambarlı', 'İstanbul', 28.68, 40.97, 'Kumport', 'Marport'], ['Haydarpaşa', 'İstanbul', 29.01, 41], ['Dilovası', 'Kocaeli', 29.53, 40.78, 'Dil İskelesi'], ['Derince', 'Kocaeli', 29.83, 40.75], ['Yarımca', 'Kocaeli', 29.72, 40.77, 'Evyapport'], ['Gemlik', 'Bursa', 29.12, 40.42, 'Gemport', 'Borusan Limanı'], ['Asyaport', 'Tekirdağ', 27.47, 40.91, 'Barbaros'], ['Nemrut', 'İzmir', 26.92, 38.77, 'Nemport'], ['Alsancak', 'İzmir', 27.15, 38.44],
  ['İstanbul Havalimanı', 'İstanbul', 28.75, 41.28, 'IST'], ['Sabiha Gökçen', 'İstanbul', 29.31, 40.9, 'SAW'], ['Esenboğa', 'Ankara', 33, 40.13, 'ESB'], ['Adnan Menderes', 'İzmir', 27.16, 38.29, 'ADB'], ['Kapıkule', 'Edirne', 26.37, 41.72]]
const ALIAS = [['birlesik krallik', 'İngiltere'], ['uk', 'İngiltere'], ['amerika', 'ABD'], ['amerika birlesik devletleri', 'ABD'], ['usa', 'ABD'], ['cin halk cumhuriyeti', 'Çin'], ['germany', 'Almanya'], ['italy', 'İtalya'], ['france', 'Fransa'], ['spain', 'İspanya'], ['turkey', 'Türkiye'], ['turkiye cumhuriyeti', 'Türkiye'], ['cek cumhuriyeti', 'Çekya'], ['birlesik arap emirlikleri', 'BAE']]
/** Yer adının yanında geçen, yeri belirtmeyen sözcükler */
const NOISE = new Set('fabrika fabrikasi tesis tesisi tesisleri depo deposu depolari antrepo antreposu merkez merkezi sube subesi liman limani port hafen harbour harbor terminal terminali havalimani havaalani airport osb organize sanayi bolgesi bolge plant warehouse factory gar gari istasyonu lojistik as ltd sti san tic ve genel mudurluk mudurlugu ofis ofisi il ili ilcesi serbest gumruk gumrugu kapisi sehir sehri city'.split(' '))
export interface Gazetteer { places: Place[]; names: Map<string, Place[]>; regions: Map<string, Place>; countries: Map<string, { iso: string; place: Place }> }
export function gazetteer(text: string, map: MapData): Gazetteer {
  const places: Place[] = EXTRA.map(([name, region, lon, lat, ...alt]) => ({ name, country: 'TR', region, at: [lon, lat], pop: 40, alt }))
  for (const l of text.split('\n')) { const [name, country, region, lon, lat, pop, ...alt] = l.split('|'); places.push({ name, country, region: region === 'liman' ? 'Liman' : region, at: [+lon, +lat], pop: +pop, alt }) }
  const names = new Map<string, Place[]>(); for (const p of places) for (const n of new Set([p.name, ...p.alt].map(fold))) if (n) { const l = names.get(n); if (l) l.push(p); else names.set(n, [p]) }
  const land = map.ulkeler.map(x => [fold(x.ad), { iso: x.k, place: shape(x, x.i ?? x.k) }] as const), countries = new Map(land)
  for (const [other, name] of ALIAS) { const c = countries.get(fold(name)); if (c) countries.set(other, c) }
  function shape(x: Shape, country: string): Place { return { name: x.ad, country, region: '', at: unproject([x.x, x.y], map.w), pop: 0, alt: [] } }
  return { places, names, regions: new Map(map.iller.map(x => [fold(x.ad), shape(x, 'TR')])), countries }
}
const spot = (p: Place, rough = false): Spot => ({ at: p.at, name: p.name, region: p.region || (p.country === 'TR' ? p.name : ''), country: p.country, ...(rough && { rough }) })
/** Serbest yazılmış yer adından konum: "Gebze Fabrikası", "Hamburg Limanı, Almanya", "Kocaeli / Dilovası" */
export function findPlace(g: Gazetteer, text: string): Spot | null {
  const parts = text.split(/[,/()\-–|;]+/).map(fold).filter(Boolean), whole = fold(text); if (!whole) return null
  const hint = [...parts, ...whole.split(' ')].map(x => g.regions.get(x)?.name).filter(Boolean) as string[], land = parts.map(x => g.countries.get(x)).find(Boolean), landName = land?.place.name
  // Türkiye'deki yer önce gelir; yurt dışındaki aynı adlı şehir ancak çok daha büyükse seçilir
  const score = (p: Place) => p.pop + (p.country === 'TR' ? 400 + p.pop * 3 : 0) + (hint.includes(p.region) ? 1e6 : 0) + (land && (landName === 'Türkiye' ? p.country === 'TR' : near(p, land.place)) ? 1e5 : 0)
  const best = (key: string) => { const l = g.names.get(key); return l && l.reduce((a, b) => score(b) > score(a) ? b : a) }
  const tries: string[] = [whole, ...parts]
  for (const part of [...parts, whole]) { const w = part.split(' ').filter(x => x && !NOISE.has(x)); for (let n = Math.min(4, w.length); n > 0; n--) for (let i = 0; i + n <= w.length; i++) { const key = w.slice(i, i + n).join(' '); if (key.length > 2) tries.push(key) } }
  // Önce şehir ya da ilçe; yazıda yalnızca il ya da ülke varsa onun ortası
  let region: Place | undefined
  for (const key of tries) { const country = g.countries.get(key); if (country) { region ??= country.place; continue } const p = best(key); if (p && !(g.regions.has(key) && tries.some(t => t !== key && !g.countries.has(t) && !g.regions.has(t) && g.names.get(t)?.some(x => x.country === 'TR' && fold(x.region) === key)))) return spot(p); if (g.regions.has(key)) region = g.regions.get(key) }
  return region ? spot(region, true) : null
}
const near = (p: Place, c: Place) => crow(p.at, c.at) < 1500
/** Yer seçme listesinde arama */
export function searchPlaces(g: Gazetteer, text: string, limit = 8): Place[] {
  const q = fold(text); if (q.length < 2) return []
  const rank = (p: Place) => { const l = [p.name, ...p.alt].map(fold); return l.includes(q) ? 2 : l.some(n => n.startsWith(q)) ? 1 : 0 }
  return g.places.map(p => ({ p, r: rank(p) })).filter(x => x.r).sort((a, b) => b.r - a.r || +(b.p.country === 'TR') - +(a.p.country === 'TR') || b.p.pop - a.p.pop).slice(0, limit).map(x => x.p)
}

/* ---------- Deniz yolu ---------- */
const COLS = 1440, ROWS = 576
// Çeyrek derecelik ızgarada kapanan boğaz, kanal ve nehir ağızları
const CANALS: Point[][] = [
  [[29.2, 41.35], [29.05, 41.1], [28.95, 40.9], [28, 40.8], [27.2, 40.6], [26.7, 40.4], [26.3, 40.15], [26.1, 39.95], [25.6, 39.9]], [[28.9, 40.8], [29.4, 40.72], [29.9, 40.73]], [[28.5, 40.6], [29.1, 40.45]],
  [[32.4, 31.6], [32.35, 30.8], [32.55, 29.9], [32.9, 29.1], [33.8, 27.8]], [[-79.9, 9.6], [-79.8, 9.2], [-79.5, 8.8], [-79.5, 8.2]], [[-6.2, 35.95], [-5.5, 35.97], [-4.8, 36]], [[43, 13.2], [43.35, 12.55], [43.8, 12.2]],
  [[10.7, 57.9], [11.3, 57], [11, 56], [10.9, 55.4], [11, 54.7], [11.8, 54.4], [12.6, 54.8]], [[11.6, 57.2], [12.6, 56.1], [12.75, 55.6], [12.6, 55.1]], [[7.8, 54], [8.6, 53.95], [9.3, 53.8], [9.9, 53.55]], [[3.2, 51.5], [3.8, 51.4], [4.3, 51.3]], [[3.7, 52], [4.3, 51.95]],
  [[103, 1.1], [103.8, 1.2], [104.6, 1.35]], [[36.5, 44.9], [36.6, 45.4], [37, 46]], [[15.6, 37.8], [15.65, 38.25], [15.3, 38.7]], [[121.5, 31.6], [122.3, 31.2]], [[-94.7, 29.2], [-95, 29.7]], [[12.2, 45.1], [12.4, 45.4]], [[56, 26.2], [56.6, 26.6], [57, 25.6]], [[55.5, 69], [58, 70.3]]]
export interface Sea { land: Uint8Array; top: number }
export function openSea(m: MapData): Sea {
  const land = new Uint8Array(COLS * ROWS), top = m.deniz.ust
  m.deniz.satirlar.forEach((row, r) => { let c = r * COLS, v = 0; for (const n of row.split(',')) { const k = parseInt(n, 36); if (v) land.fill(1, c, c + k); c += k; v ^= 1 } })
  // Kuzey kutup yolu ticari taşımada kullanılmaz
  land.fill(1, 0, Math.round((top - 72) * 4) * COLS); for (let r = 0; r < (top - 67) * 4; r++) land.fill(1, r * COLS + 40 * 4, r * COLS + 100 * 4)
  const cell = ([lon, lat]: Point) => [Math.floor((lon + 180) * 4), Math.floor((top - lat) * 4)]
  for (const line of CANALS) for (let i = 1; i < line.length; i++) { const [x1, y1] = cell(line[i - 1]), [x2, y2] = cell(line[i]), n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1); for (let k = 0; k <= n; k++) land[Math.round(y1 + (y2 - y1) * k / n) * COLS + Math.round(x1 + (x2 - x1) * k / n)] = 0 }
  // Açık denize bağlı olmayan sular (göller, Hazar) kara sayılır
  const seen = new Uint8Array(land.length), stack = [Math.floor((top - 30) * 4) * COLS + 140 * 4]; seen[stack[0]] = 1
  while (stack.length) { const i = stack.pop()!, r = Math.floor(i / COLS), c = i % COLS; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const R = r + dr, j = R * COLS + (c + dc + COLS) % COLS; if (R >= 0 && R < ROWS && !land[j] && !seen[j]) { seen[j] = 1; stack.push(j) } } }
  for (let i = 0; i < land.length; i++) if (!seen[i]) land[i] = 1
  return { land, top }
}
/** İki nokta arasında karaya çıkmayan, gösterim amaçlı deniz hattı */
export function seaPath({ land, top }: Sea, a: Point, b: Point): Point[] {
  const at = (i: number): Point => [(i % COLS + .5) / 4 - 180, top - (Math.floor(i / COLS) + .5) / 4]
  const shore = (p: Point) => { let best = -1, d = Infinity; const r0 = (top - p[1]) * 4, c0 = (p[0] + 180) * 4; for (let n = 0; n < 60 && best < 0; n += 6) for (let r = Math.max(0, Math.floor(r0 - n - 6)); r < Math.min(ROWS, r0 + n + 6); r++) for (let c = Math.floor(c0 - n * 1.6 - 9); c < c0 + n * 1.6 + 9; c++) { const i = r * COLS + (c + COLS) % COLS; if (!land[i]) { const k = crow(p, at(i)); if (k < d) { d = k; best = i } } } return best }
  const s = shore(a), t = shore(b); if (s < 0 || t < 0) return [a, b]
  const lonKm = Float64Array.from({ length: ROWS }, (_, r) => 27.8 * Math.cos((top - (r + .5) / 4) * RAD)), goal = at(t), g = new Float32Array(land.length).fill(Infinity), from = new Int32Array(land.length).fill(-1)
  // İkili yığın; f = g + kuş uçuşu
  const heap: number[] = [], f: number[] = [], swap = (i: number, j: number) => { [heap[i], heap[j]] = [heap[j], heap[i]]; [f[i], f[j]] = [f[j], f[i]] }
  const push = (v: number, k: number) => { let i = heap.push(v) - 1; f.push(k); while (i) { const p = i - 1 >> 1; if (f[p] <= f[i]) break; swap(i, p); i = p } }
  const pop = () => { const v = heap[0], hv = heap.pop()!, fv = f.pop()!; if (heap.length) { heap[0] = hv; f[0] = fv; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && f[c] < f[m]) m = c; if (m === i) break; swap(i, m); i = m } } return v }
  const done = new Uint8Array(land.length); g[s] = 0; push(s, 0)
  while (heap.length) {
    const i = pop(); if (i === t) break; if (done[i]) continue; done[i] = 1
    const r = Math.floor(i / COLS), c = i % COLS
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const R = r + dr; if (!dr && !dc || R < 0 || R >= ROWS) continue
      const j = R * COLS + (c + dc + COLS) % COLS; if (land[j] || done[j]) continue
      // Kıyıya yapışık hücre biraz pahalı: hat açıktan gider
      const coast = land[j - 1] || land[j + 1] || land[j - COLS] || land[j + COLS] ? 1.35 : 1, k = g[i] + Math.hypot(dr * 27.8, dc * lonKm[R]) * coast
      if (k < g[j]) { g[j] = k; from[j] = i; push(j, k + crow(at(j), goal) * .995) }
    }
  }
  if (from[t] < 0 && s !== t) return [a, b]
  const cells: number[] = []; for (let i = t; i >= 0; i = from[i]) cells.push(i); cells.reverse()
  // Boylamı kesintisiz yaz, sonra aradaki noktaları görüş hattı açık olduğu sürece at
  const pts = cells.map(at); for (let i = 1; i < pts.length; i++) while (Math.abs(pts[i][0] - pts[i - 1][0]) > 180) pts[i][0] += pts[i][0] < pts[i - 1][0] ? 360 : -360
  const clear = (p: Point, q: Point) => { const n = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) * 8); for (let k = 1; k < n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n; if (land[Math.floor((top - y) * 4) * COLS + (Math.floor((x + 180) * 4) % COLS + COLS) % COLS]) return false } return true }
  const out: Point[] = [pts[0]]; for (let i = 0; i < pts.length - 1;) { let j = Math.min(pts.length - 1, i + 60); while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j }
  const end: Point = [b[0] + Math.round((out.at(-1)![0] - b[0]) / 360) * 360, b[1]]
  return [a, ...out, end]
}

/* ---------- Güzergâhlar ---------- */
export interface MapLine { id: string; route: Route; from: Spot; to: Spot; /** Harita biriminde çizgi */ path: Point[]; crow: number; home: boolean }
export interface RouteMap { lines: MapLine[]; /** Konumu bulunamayan yer adları */ lost: string[] }
/** Yerin konumu: kullanıcının seçtiği, sonra tesis kartındaki şehir, sonra yer adları listesi */
export function locate(s: AppState, g: Gazetteer, text: string, manual?: Point): Spot | null {
  if (manual) return { ...(nearest(g, manual) ?? { region: '', country: '' }), at: manual, name: text, manual: true }
  const key = fold(text), site = key && s.sites.find(x => fold(x.name) === key || x.code && fold(x.code) === key), hit = findPlace(g, text)
  if (site && site.city && (!hit || hit.rough || hit.region !== findPlace(g, site.city)?.region)) return findPlace(g, `${site.city}, ${site.country}`) ?? hit
  return hit
}
/** Seçilen noktanın ili ve ülkesi, en yakın şehirden */
function nearest(g: Gazetteer, at: Point) { let best: Place | null = null, d = 150; for (const p of g.places) if (Math.abs(p.at[1] - at[1]) < 1.5 && p.country) { const k = crow(p.at, at); if (k < d) { d = k; best = p } } return best && { region: best.region || (best.country === 'TR' ? best.name : ''), country: best.country } }
export function routeMap(s: AppState, g: Gazetteer, sea: () => Sea, w: number, cache = new Map<string, Point[]>()): RouteMap {
  const lines: MapLine[] = [], lost = new Set<string>(), pairs = new Map<string, number>()
  for (const r of s.routes) {
    const from = locate(s, g, r.origin, r.originAt), to = locate(s, g, r.destination, r.destinationAt)
    if (!from && r.origin) lost.add(r.origin); if (!to && r.destination) lost.add(r.destination); if (!from || !to) continue
    const pair = [from.at, to.at].map(String).sort().join('>'), nth = pairs.get(pair) ?? 0; pairs.set(pair, nth + 1)
    const key = `${r.mode === 'deniz' ? 'd' : r.mode === 'hava' ? 'h' : 'k'}${nth}|${from.at}|${to.at}`; let path = cache.get(key)
    if (!path) cache.set(key, path = r.mode === 'deniz' ? soften(unwrap(seaPath(sea(), from.at, to.at).map(p => project(p, w)), w)) : bend(project(from.at, w), project(to.at, w), w, r.mode, nth))
    lines.push({ id: r.id, route: r, from, to, path, crow: crow(from.at, to.at), home: from.country === 'TR' && to.country === 'TR' })
  }
  return { lines, lost: [...lost] }
}
const unwrap = (p: Point[], w: number) => { for (let i = 1; i < p.length; i++) while (Math.abs(p[i][0] - p[i - 1][0]) > w / 2) p[i] = [p[i][0] + (p[i][0] < p[i - 1][0] ? w : -w), p[i][1]]; return p }
/** Köşeleri yuvarlar, uçlar yerinde kalır */
function soften(p: Point[]): Point[] { for (let n = 0; n < 3 && p.length > 2; n++) p = [p[0], ...p.slice(0, -1).flatMap(([x, y], i): Point[] => { const [X, Y] = p[i + 1]; return [[x * .75 + X * .25, y * .75 + Y * .25], [x * .25 + X * .75, y * .25 + Y * .75]] }), p.at(-1)!]; return p }
/** Kara, demir ve hava yolu: iki nokta arasında hafif yay. Aynı iki nokta arasındaki hatlar üst üste binmez */
function bend(a: Point, b0: Point, w: number, mode: Mode, nth: number): Point[] {
  const [, b] = unwrap([a, b0], w), dx = b[0] - a[0], dy = b[1] - a[1], k = (mode === 'hava' ? .22 : mode === 'demir' ? .06 : .12) + nth * .09, side = dx < 0 ? -1 : 1, mx = (a[0] + b[0]) / 2 + dy * k * side, my = (a[1] + b[1]) / 2 - dx * k * side
  return Array.from({ length: 33 }, (_, i): Point => { const t = i / 32, u = 1 - t; return [u * u * a[0] + 2 * u * t * mx + t * t * b[0], u * u * a[1] + 2 * u * t * my + t * t * b[1]] })
}
/** Yazılan mesafe iki nokta arasındaki kuş uçuşundan kısaysa ya yer ya mesafe yanlıştır */
export const tooShort = (l: MapLine) => l.route.km > 0 && !l.from.rough && !l.to.rough && l.crow > 50 && l.route.km < l.crow * .9
/** Bir yerin konumunu, o adı kullanan bütün güzergâhlarda düzeltir */
export function movePlace(s: AppState, name: string, at?: Point): AppState {
  const key = fold(name), p = at && at.map(v => Math.round(v * 1e4) / 1e4) as Point
  return { ...s, routes: s.routes.map(r => { const o = fold(r.origin) === key, d = fold(r.destination) === key; if (!o && !d) return r; const x = { ...r, ...(o && { originAt: p }), ...(d && { destinationAt: p }) }; if (!x.originAt) delete x.originAt; if (!x.destinationAt) delete x.destinationAt; return x }) }
}
let opened: Promise<{ map: MapData; g: Gazetteer; sea: () => Sea }> | undefined
/** Harita verisi ilk açılışta bir kez okunur */
export const openMap = () => opened ??= Promise.all([import('../data/harita.json'), import('../data/yerler.json')]).then(([m, y]) => { const map = m.default as MapData; let sea: Sea | undefined; return { map, g: gazetteer(y.default, map), sea: () => sea ??= openSea(map) } })
