// Haritanın verisini üretir: src/data/harita.json ve src/data/yerler.json.
// Yalnızca kaynaklar değişince çalıştırılır. Kaynaklar:
//   Natural Earth (kamu malı): ne_10m_admin_0_countries_tur, ne_10m_admin_1_states_provinces, ne_10m_populated_places, ne_10m_ports
//   GeoNames (CC BY 4.0): npm all-the-cities ve cities.json paketleri
// Kullanım: node tools/harita.mjs <hazırlık klasörü>. Klasörde beklenenler README'deki "Harita verisi" bölümünde.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
const dir = process.argv[2], read = f => JSON.parse(readFileSync(join(dir, f))), out = (f, v) => { const t = JSON.stringify(v); writeFileSync(new URL(`../src/data/${f}`, import.meta.url), t + '\n'); console.log(f, Math.round(t.length / 1024), 'KB') }
const W = 80000, R = 20037508.342789244, X = lon => (lon + 180) / 360 * W, Y = lat => (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * W, r2 = v => Math.round(v * 100) / 100
const fold = t => t.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim()

// 1. Sınırlar: TopoJSON'dan (Web Mercator) tam sayılı SVG yollarına
const topo = read('dunya.topo.json'), { scale = [1, 1], translate = [0, 0] } = topo.transform ?? {}
const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(p => { if (topo.transform) { x += p[0]; y += p[1] } else [x, y] = p; return [x * scale[0] + translate[0], y * scale[1] + translate[1]] }) })
const rings = g => (g.type === 'Polygon' ? [g.arcs] : g.arcs ?? []).flat().map(ring => { const p = []; for (const i of ring) { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; p.push(...(p.length ? a.slice(1) : a)) } return p })
const path = list => { let d = ''; for (const ring of list) { let px, py, n = 0, s = ''; for (const [mx, my] of ring) { const x = Math.round((mx / R + 1) / 2 * W), y = Math.round((1 - my / R) / 2 * W); if (n && x === px && y === py) continue; s += n ? `${n === 1 ? 'l' : ' '}${x - px} ${y - py}` : `M${x} ${y}`; px = x; py = y; n++ } if (n > 3) d += s + 'z' } return d.replace(/ -/g, '-') }
const NAMES = { CYN: 'KKTC', CYP: 'Güney Kıbrıs', TWN: 'Tayvan', USA: 'ABD', CHN: 'Çin', COD: 'Kongo DC', GBR: 'İngiltere', NLD: 'Hollanda', CZE: 'Çekya', ARE: 'BAE' }, layer = (name, id) => topo.objects[name].geometries.map(g => { const p = g.properties; return { k: id(p), ad: NAMES[p.k] ?? p.ad, x: Math.round(X(p.lon)), y: Math.round(Y(p.lat)), ...(p.sira && { s: p.sira }), ...(p.iso?.length === 2 && { i: p.iso }), d: path(rings(g)) } }).filter(x => x.d).sort((a, b) => a.k < b.k ? -1 : 1)
const countries = layer('ulke', p => p.k), provinces = layer('il', p => p.k)

// 2. Deniz ızgarası: çeyrek derecelik hücreler, her satır kara ve deniz uzunlukları
const COLS = 1440, TOP = 84, ROWS = 576, unY = my => Math.atan(Math.sinh(my / R * Math.PI)) * 180 / Math.PI
const all = topo.objects.ulke.geometries.flatMap(rings).map(r => r.map(([x, y]) => [(x / R + 1) * 180, unY(y)])), hits = Array.from({ length: ROWS }, () => [])
for (const ring of all) for (let i = 1; i < ring.length; i++) { const [x1, y1] = ring[i - 1], [x2, y2] = ring[i], lo = Math.min(y1, y2), hi = Math.max(y1, y2); for (let r = Math.max(0, Math.ceil((TOP - hi) * 4 - .5)); r < ROWS; r++) { const lat = TOP - (r + .5) / 4; if (lat < lo) break; if (lat >= hi) continue; hits[r].push(x1 + (lat - y1) / (y2 - y1) * (x2 - x1)) } }
const land = new Uint8Array(COLS * ROWS); hits.forEach((h, r) => { h.sort((a, b) => a - b); for (let i = 0; i + 1 < h.length; i += 2) for (let c = Math.max(0, Math.ceil(h[i] * 4 - .5)); c < COLS && (c + .5) / 4 < h[i + 1]; c++) land[r * COLS + c] = 1 })
const grid = []; for (let r = 0; r < ROWS; r++) { const runs = []; let v = 0, n = 0; for (let c = 0; c < COLS; c++) { if (land[r * COLS + c] !== v) { runs.push(n); n = 0; v ^= 1 } n++ } runs.push(n); grid.push(runs.map(x => x.toString(36)).join(',')) }
out('harita.json', { w: W, ulkeler: countries, iller: provinces, deniz: { ust: TOP, satirlar: grid } })

// 3. Yerler: [ad, ülke, il, boylam, enlem, nüfus (bin), öbür adlar]
const cities = createRequire(join(dir, 'x.js'))(join(dir, 'all-the-cities')), admin = new Map(read('admin1.json').map(a => [a.code, a.name.replace(/ (Province|County|Region)$/, '')])), ne = read('yer.json'), ports = read('liman.json')
const trNames = new Map(provinces.map(p => [fold(p.ad), p.ad])), EU = new Set('AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IT LT LU LV MD ME MK MT NL NO PL PT RO RS SE SI SK UA XK GE AZ AM IL IQ SY LB JO EG LY TN DZ MA SA AE QA KW BH OM'.split(' '))
const ilOf = (cc, code) => { const n = admin.get(`${cc}.${code}`) ?? ''; return cc === 'TR' ? trNames.get(fold(n)) ?? n : n }, byName = new Map(), rows = [], clean = (ad, cc) => cc === 'TR' && trNames.get(fold(ad)) || ad.replace(/ș/g, 'ş').replace(/ț/g, 't')
const put = (ad0, cc, il, lon, lat, pop, alt = []) => { const ad = clean(ad0, cc), row = [ad, cc, il, r2(lon), r2(lat), Math.round(pop / 1000), alt]; rows.push(row); for (const n of [ad, ...alt]) byName.set(fold(n), [...(byName.get(fold(n)) ?? []), row]); return row }
for (const c of cities) if (c.country === 'TR' ? c.population > 0 || /^PPL[AC]/.test(c.featureCode) : c.population >= (EU.has(c.country) ? 20000 : 100000)) if (c.featureCode !== 'PPLX' || c.country === 'TR') put(c.name, c.country, ilOf(c.country, c.adminCode), ...c.loc.coordinates, c.population)
const near = (name, lon, lat, d) => (byName.get(fold(name)) ?? []).find(r => Math.hypot((r[3] - lon) * Math.cos(lat / 57.3), r[4] - lat) < d)
for (const c of ne) { const names = [...new Set([c.a, c.n, c.na].filter(Boolean))], hit = names.map(n => near(n, c.lo, c.la, .6)).find(Boolean), show = clean(c.a || c.n, c.k); if (!hit) { put(show, c.k, c.il ?? '', c.lo, c.la, c.p, names.filter(n => fold(n) !== fold(show))); continue } if (fold(hit[0]) !== fold(show)) { hit[6].push(hit[0]); hit[0] = show; byName.set(fold(show), [...(byName.get(fold(show)) ?? []), hit]) } }
let added = 0; for (const p of ports) if (p.name && !near(p.name, p.lo, p.la, .5)) { rows.push([p.name, '', 'liman', r2(p.lo), r2(p.la), 0, []]); added++ }
out('yerler.json', rows.sort((a, b) => b[5] - a[5]).map(r => [r[0], r[1], fold(r[2]) === fold(r[0]) ? '' : r[2], r[3], r[4], r[5], ...r[6].filter(n => fold(n) !== fold(r[0]))].join('|')).join('\n'))
console.log(countries.length, provinces.length, rows.length, 'liman', added)
