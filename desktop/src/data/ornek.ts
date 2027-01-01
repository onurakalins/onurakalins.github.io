import veri from '../../deneme-sunucusu/ornek.json'
import { setOwner, unknownPlates } from '../engine/arac'
import { computeRows, sumRows } from '../engine/calc'
import { emptyMapping, guessFields, parseRows, applyParsed, suggestValues, type RawRow } from '../engine/importer'
import { applyMaster, describeMaster, findByCode, guessColumns, planMaster } from '../engine/master'
import { computePcf } from '../engine/product'
import { applySync, describe, planSync } from '../engine/sync'
import { applyShipments, planShipments } from '../engine/tasima'
import { describeShipments, shipOptions, startShipMap } from '../engine/tasimaCekme'
import { approve, checkDraft, materialsOf, readAnswer, webForm, type SentForm, type WebAnswer, type WebForm, type WebItem } from '../engine/tedarikci'
import type { AppState, CbamGood, Connection, Factor, Flow, FlowEdge, FlowNode, ImportTarget, MasterKind, StageLine } from '../engine/types'
import { emptyState } from './bos'
import { FACTORS } from './factors'

/**
 * Örnek Alüminyum A.Ş., kurgusal. Kayıtlar deneme-sunucusu/ornek.json dosyasındadır: programın içindeki
 * deneme sunucusu da hazır örnek de oradan okur, böylece adım adım gidilen yol ile hazır sonuç aynı rakamı verir.
 */
export const YEAR = veri.yil
const PRE = 'ornek-', PATH = '/sap/opu/odata/sap/ZORNEK_SRV/'
const SETS: { set: string; name: string; master?: MasterKind; target?: ImportTarget; ships?: true }[] = [
  { set: 'Tesis', name: 'SAP tesisler', master: 'tesis' }, { set: 'Tedarikci', name: 'SAP tedarikçiler', master: 'tedarikci' }, { set: 'Malzeme', name: 'SAP malzemeler', master: 'malzeme' },
  { set: 'Urun', name: 'SAP ürünler', master: 'urun' }, { set: 'Sayac', name: 'SAP sayaçlar', master: 'sayac' }, { set: 'Ekipman', name: 'SAP ekipman', master: 'ekipman' }, { set: 'Nakliyeci', name: 'SAP nakliyeciler', master: 'nakliyeci' }, { set: 'Guzergah', name: 'SAP güzergâhlar', master: 'guzergah' }, { set: 'Arac', name: 'SAP araçlar', master: 'plaka' },
  { set: 'Tuketim', name: 'SAP aylık tüketim', target: 'faaliyet' }, { set: 'Okuma', name: 'MII aylık sayaç okuması', target: 'okuma' }, { set: 'Uretim', name: 'SAP aylık üretim', target: 'uretim' }, { set: 'Sevkiyat', name: 'SAP sevkiyatlar', ships: true }, { set: 'AracYakit', name: 'Yakıt kartı dökümü', master: 'yakit' },
]
const idOf = (set: string) => PRE + set.toLowerCase()
export const MASTER_IDS = SETS.filter(x => x.master && x.master !== 'yakit').map(x => idOf(x.set)), MONTH_IDS = SETS.filter(x => !x.master || x.master === 'yakit').map(x => idOf(x.set))
/** Durum adım adım gidilen örnek şirket mi */
export const isSample = (s: AppState) => s.demo && s.connections.some(c => c.id.startsWith(PRE))
/** Henüz veri girilmemiş program: örnek şirket önerilir */
export const isBlank = (s: AppState) => !s.activities.length && !s.products.length && !s.materials.length && !s.connections.length && !s.readings.length && !s.flows.length && !s.shipments.length && !s.trucks.length && !s.fuelLogs.length

/** İlk adım: şirket kartı ve bağlantılar hazır, ana veri ve tüketim boş */
export function startSample(base: string): AppState {
  const e = emptyState()
  return {
    ...e, demo: true,
    company: { ...e.company, name: 'Örnek Alüminyum A.Ş.', sector: 'Alüminyum ekstrüzyon', address: 'Organize Sanayi Bölgesi, Gebze, Kocaeli', contact: 'surdurulebilirlik@ornek.invalid', year: YEAR, baseYear: YEAR - 1, baseline: { s1: 2150, s2: 3180, s3: 31500 },
      baseYearReason: 'Tüm tesislerde sayaç verisinin tam olduğu ilk yıl', target: { year: 2035, s12pct: 50, s3pct: 30 }, revenueMTRY: 1850, employees: 340 },
    connections: SETS.map(x => link(x, base)),
  }
}
const link = (x: typeof SETS[number], base: string): Connection => ({ id: idOf(x.set), name: x.name, type: 'odata', url: `${base}${PATH}${x.set}Set`, auth: 'none', master: x.master, ...(x.ships && { ships: true }) })
/** Önceki sürümde açılmış örneğe sonradan eklenen bağlantılar */
export const withLinks = (s: AppState, base: string): AppState => { const add = SETS.filter(x => !s.connections.some(c => c.id === idOf(x.set))); return add.length ? { ...s, connections: [...s.connections, ...add.map(x => link(x, base))] } : s }
/** Sevkiyatların kullandığı, ana veride henüz olmayan güzergâh, nakliyeci ve araçları getirecek bağlantılar. Eski sürümde açılmış örnekte boş değildir */
export const missingFreight = (s: AppState): string[] => [...(['Guzergah', 'Nakliyeci'] as const).filter(k => { const have = new Set((k === 'Guzergah' ? s.routes : s.carriers).map(x => x.code)); return veri.ana[k].some(x => !have.has('Route' in x ? x.Route : x.Tdlnr)) }), ...(s.trucks.length ? [] : ['Arac'])].map(idOf)
/** Deneme sunucusu başka bir portta açıldıysa bağlantılar oraya döner */
export const pointTo = (s: AppState, base: string): AppState => s.connections.every(c => !c.id.startsWith(PRE) || c.url.startsWith(base)) ? s
  : { ...s, connections: s.connections.map(c => c.id.startsWith(PRE) ? { ...c, url: base + c.url.replace(/^https?:\/\/[^/]+/, '') } : c) }

/** Ayın alımı ya da üretimi yüklere bölünür, her yük bir sevkiyattır (deneme-sunucusu/ornek.cjs ile aynı) */
const loads = (): RawRow[] => { const turns: Record<string, number> = {}, plates = veri.plaka as Record<string, string[] | undefined>, own = veri.nakliyecisiz as Record<string, number>; return veri.sevkiyat.flatMap(x => { let k = 0; return (veri.tuketim.find(t => t.Kaynak === x.Matnr) ?? veri.uretim.find(u => u.Urun === x.Matnr))!.Aylar.flatMap((total, m) => { const n = Math.ceil(total / x.Yuk), mm = String(m + 1).padStart(2, '0'); return Array.from({ length: n }, (_, i) => {
  // Yükler güzergâhlara sırayla dağılır, küçük kalan profil yükü uçakla gider
  const Brgew = Math.round(Math.min(x.Yuk, total - i * x.Yuk) * 1000) / 1000, Route = x.Acil && Brgew < 10 ? x.Acil : x.Sira[k++ % x.Sira.length], h: { Vsart: string; Firma?: string; Tdlnr: string; Inco1: string } = veri.hat[Route as 'AB0010'], list = plates[Route], turn = turns[Route] ?? 0, Plaka = list ? list[turn % list.length] : '', no = `${x.No}${mm}${String(i + 1).padStart(3, '0')}`; turns[Route] = turn + 1
  return { Tknum: no, Wadat: `${YEAR}${mm}${String(1 + Math.floor(i * 28 / n)).padStart(2, '0')}`, Werks: '1010', Yon: x.Yon, Firma: x.Firma ?? h.Firma!, Matnr: x.Matnr, Brgew, Gewei: x.Birim ?? 'TO', Route, Vsart: h.Vsart, Tdlnr: m + 1 >= own[Plaka] ? '' : h.Tdlnr, Inco1: h.Inco1, Plaka, SeferNo: Plaka && `S-${no}` } }) }) }).sort((a, b) => a.Wadat.localeCompare(b.Wadat) || a.Tknum.localeCompare(b.Tknum)) }
/** Sunucunun aynı kayıtlardan üreteceği satırlar; tarayıcı önizlemesinde ve hazır sonuçta kullanılır */
export function sampleRows(id: string): RawRow[] {
  const set = SETS.find(x => idOf(x.set) === id)!.set
  if (Object.hasOwn(veri.ana, set)) return veri.ana[set as 'Tesis']
  if (set === 'Sevkiyat') return loads()
  if (set === 'AracYakit') return Array.from({ length: 12 }, (_, m) => m).flatMap(m => veri.yakit.filter(x => x.Litre[m]).map(x => ({ Plaka: x.Plaka, Donem: `${YEAR}-${String(m + 1).padStart(2, '0')}`, YakitTuru: 'Motorin', Litre: x.Litre[m], Km: x.Km[m] })))
  const spread = <T extends { Aylar: number[] }>(list: T[], row: (x: T, Donem: string, v: number) => RawRow) => Array.from({ length: 12 }, (_, m) => `${YEAR}-${String(m + 1).padStart(2, '0')}`).flatMap((p, m) => list.filter(x => x.Aylar[m]).map(x => row(x, p, x.Aylar[m])))
  return set === 'Tuketim' ? spread(veri.tuketim as { Tesis: string; Kaynak: string; Birim: string; Belge: string; Lifnr?: string; Aylar: number[] }[], (x, Donem, Miktar) => ({ Donem, Tesis: x.Tesis, Kaynak: x.Kaynak, Lifnr: x.Lifnr ?? '', Miktar, Birim: x.Birim, BelgeNo: `${x.Tesis}-${Donem}-${x.Belge}` }))
    : set === 'Okuma' ? spread(veri.okuma, (x, Donem, Deger) => ({ Donem, Tag: x.Tag, Deger }))
      : spread(veri.uretim, (x, Donem, Miktar) => ({ Donem, Urun: x.Urun, Miktar, Birim: x.Birim }))
}

/** Çekilen satırları, Sistem bağlantıları ekranındaki aynı tahmin, denetim ve kayıt adımlarından geçirir. */
export function takeRows(s: AppState, factors: Map<string, Factor>, id: string, rows: RawRow[], uid: () => string): { state: AppState; text: string } {
  const c = s.connections.find(x => x.id === id), at = new Date().toISOString()
  if (!c) throw new Error('Örnek bağlantı silinmiş. Örneği baştan başlatın.')
  const done = (state: AppState, text: string, patch: Partial<Connection>) => ({ text, state: { ...state, connections: state.connections.map(x => x.id === id ? { ...x, ...patch, lastRun: at, lastStatus: text, lastLevel: 'ok' as const, log: [{ at, auto: false, level: 'ok' as const, text }, ...(x.log ?? [])].slice(0, 20) } : x) } })
  const columns = [...new Set(rows.flatMap(r => Object.keys(r)))]
  if (c.ships) {
    // Önceki sürümde çekilmiş örnekte plaka sütunu eşli değildir
    const first = startShipMap(c, columns), m = c.shipMap ? { ...c.shipMap, cols: { ...first.cols, ...c.shipMap.cols } } : first, plan = planShipments(s, rows, m, { ...shipOptions(c, new Date()), span: [`${YEAR}-01-01`, `${YEAR}-12-31`] }), bad = plan.items.find(p => p.status === 'hata')
    if (bad) throw new Error(`${c.name}: ${bad.message}`)
    return done(applyShipments(s, plan, uid), describeShipments(plan), { shipMap: m })
  }
  if (c.master) {
    const cols = c.masterCols ?? guessColumns(c.master, columns), plan = planMaster(s, factors, c.master, rows, cols, { dot: true, source: 'api' }), bad = plan.find(p => p.status === 'hata')
    if (bad) throw new Error(`${c.name}: ${bad.message}`)
    return done(applyMaster(s, c.master, plan, uid), describeMaster(plan), { masterCols: cols })
  }
  const target = SETS.find(x => idOf(x.set) === id)!.target!, base = c.mapping ?? { ...emptyMapping(target), fields: guessFields(columns, target) }
  const m = { ...base, values: suggestValues(rows, base, s, [...factors.values()]) }, parsed = parseRows(rows, m, s, factors), bad = parsed.find(p => p.status === 'hata')
  if (bad) throw new Error(`${c.name}: ${bad.message}`)
  if (target === 'uretim') return done(applyParsed(s, parsed, c.name, 'api', target, uid), `${parsed.length} satır, ${YEAR} üretimi yazıldı`, { mapping: m })
  // Örnek yılın on iki ayı da kapanmış sayılır
  // 0.33 ve öncesinde araç motorini tüketim listesindeydi, şimdi plakalı yakıt listesinde: iki kez sayılmasın
  if (target === 'faaliyet') s = { ...s, activities: s.activities.filter(a => a.conn !== id || !a.ref?.endsWith('-MTR')) }
  const items = planSync(s, parsed, id, target, new Date(YEAR + 1, 0, 15), false)
  return done(applySync(s, items, c, target, uid), describe(items), { mapping: m })
}

/* ---------- Tedarikçi cevapları ---------- */
export interface Reply { code: string; by: 'form' | 'api'; material: string; value: number; docType: string; docNo: string }
export const REPLIES: Reply[] = Object.entries(veri.yanit).map(([code, y]) => ({ code, by: y.yol as 'form' | 'api', material: y.malzeme, value: y.value, docType: y.docType, docNo: y.docNo }))
const rawReply = (code: string) => veri.yanit[code as '300010']
export function sampleAnswer(code: string, form: WebForm): WebAnswer {
  const y = rawReply(code)
  return { v: 1, by: 'Örnek Kişi', items: form.mats.map((m): WebItem => m.code !== y.malzeme ? { mode: 'skip', f: {} } : { mode: 'value', f: {
    value: y.value, per: 'kg CO2e / t', boundary: 'Evet', transport: 'Hayır', docType: y.docType, docNo: y.docNo, from: `${YEAR}-01`, to: `${YEAR + 1}-12`, verifier: y.verifier, country: 'Türkiye', installation: y.installation, cn: y.cn, seeDirect: y.seeDirect, seeIndirect: y.seeIndirect } }) }
}
/** Tedarikçiye giden form. Değerler dolu gelir; tedarikçi rolünde yalnızca gözden geçirip gönderirsiniz. */
export function sampleForm(s: AppState, factors: Map<string, Factor>, code: string): WebForm {
  const p = findByCode(s, 'tedarikci', code)
  if (!p) throw new Error('Önce ana verileri çekin.')
  const f = webForm(s, p.id, materialsOf(s, factors, p.id).filter(m => m.code === rawReply(code).malzeme), YEAR, 'tr', 'Bu bir denemedir. Alanlar örnek değerlerle dolu geldi, denetleyip gönderin.')
  return { ...f, prev: sampleAnswer(code, f) }
}
/** Tedarikçinin sisteminin API'ye göndereceği gövde */
export function sampleBody(code: string) {
  const y = rawReply(code)
  return { preparedBy: 'Örnek Kişi', items: [{ material: y.malzeme, value: y.value, unit: 'kg CO2e / t', cradleToGate: true, validFrom: `${YEAR}-01`, validUntil: `${YEAR + 1}-12`, deliveryIncluded: false, documentType: y.docType === 'EPD' ? 'EPD' : 'ISO_14067', documentNo: y.docNo, verifiedBy: y.verifier, country: 'Türkiye', site: y.installation, cnCode: y.cn, cbamDirectTPerT: y.seeDirect, cbamIndirectTPerT: y.seeIndirect }] }
}
export const approved = (s: AppState, r: Reply) => s.customFactors.some(f => f.supplier && s.materials.some(m => m.id === f.supplier!.materialId && m.code === r.material) && s.partners.some(p => p.id === f.supplier!.partnerId && p.code === r.code))

/* ---------- Sahipliği bilinmeyen araç ---------- */
/** SAP listesinde olmayan plaka. Hem yakıt kartında hem nakliyecinin sevkiyatlarında geçer, program karar vermez */
export const LOST = '06 ORN 777'
export const lostPlates = (s: AppState, factors: Map<string, Factor>) => unknownPlates(s, factors, YEAR)
/** Örnekteki cevap: nakliyecinin aracı, mazotunu biz veriyoruz */
export const answerLost = (s: AppState, factors: Map<string, Factor>, uid: () => string) => setOwner(s, lostPlates(s, factors), { own: 'nakliyeci', fuelBy: 'biz' }, '', uid)

/* ---------- Enerji akışı, reçete, CBAM ---------- */
const FLOW = 'ornek-akis'
export function addFlow(s: AppState, year = YEAR): AppState {
  if (s.flows.some(f => f.id === FLOW)) return s
  const need = (k: MasterKind, code: string) => { const r = findByCode(s, k, code); if (!r) throw new Error(`${code} ana veride yok. Önce ana verileri çekin.`); return r }
  const profil = need('urun', 'PRF-6063').id, boru = need('urun', 'BRU-6060').id
  const meter = (id: string, tag: string, x: number, y: number): FlowNode => { const m = need('sayac', tag); return { id, kind: 'sayac', name: String(m.name), tag, x, y, readingMode: 'okuma', unit: String(m.unit) } }
  const step = (id: string, code: string, kind: 'hat' | 'altyapi', icon: string, x: number, y: number, productIds?: string[]): FlowNode => { const a = need('ekipman', code); return { id, kind, assetId: a.id, name: String(a.name), icon, x, y, ...(productIds ? { productIds } : { unit: 'm³' }) } }
  const edges = ['gaz>g1', 'gaz>g2', 'gaz>g3', 'el>e1', 'el>e2', 'el>e3', 'el>e4', 'g3>ortak', 'e4>ortak', 'g1>firin', 'g2>yas', 'e1>pres', 'e2>komp', 'komp>h1', 'komp>h2', 'h1>pres', 'h2>paket', 'e3>paket'].map((t): FlowEdge => { const [from, to] = t.split('>'); return { id: t, from, to } })
  const flow: Flow = { id: FLOW, name: 'Gebze ekstrüzyon hattı', siteId: need('tesis', '1010').id, year, edges, nodes: [
    { id: 'gaz', kind: 'kaynak', name: 'Doğal gaz', icon: 'gaz', x: 0, y: 60, factorId: 'ng-m3', qtyMode: 'faaliyet' }, { id: 'el', kind: 'kaynak', name: 'Elektrik', icon: 'elektrik', x: 0, y: 440, factorId: 'el-dist', qtyMode: 'faaliyet' },
    meter('g1', 'GBZ-GAZ-01', 220, 0), meter('g2', 'GBZ-GAZ-02', 220, 150), meter('e1', 'GBZ-ELK-01', 220, 330), meter('e2', 'GBZ-ELK-02', 220, 480), meter('e3', 'GBZ-ELK-03', 220, 630), meter('e4', 'GBZ-ELK-04', 220, 780), meter('g3', 'GBZ-GAZ-03', 220, 930),
    step('komp', 'GBZ-KMP', 'altyapi', 'hava', 440, 480), meter('h1', 'GBZ-HAV-01', 660, 400), meter('h2', 'GBZ-HAV-02', 660, 550),
    step('firin', 'GBZ-FRN', 'hat', 'firin', 890, 0, [profil, boru]), step('yas', 'GBZ-YSL', 'hat', 'firin', 890, 150, [profil]), step('pres', 'GBZ-PRS', 'hat', 'pres', 890, 290, [profil, boru]), step('paket', 'GBZ-PKT', 'hat', 'paket', 890, 600, [profil, boru]), step('ortak', 'GBZ-ORT', 'hat', 'hat', 890, 850, [profil, boru]),
  ] }
  return { ...s, flows: [...s.flows, flow], products: s.products.map(p => p.id === profil || p.id === boru ? { ...p, flowId: FLOW } : p) }
}
export const hasFlow = (s: AppState) => s.flows.some(f => f.id === FLOW)

const RECIPE = veri.recete as Record<string, Record<string, number>>
/** Reçetedeki malzemeler, taşıma ve ömür sonu; CBAM için öncül metal */
export function addRecipes(s: AppState): AppState {
  const lines = (sku: string): StageLine[] => {
    const metal = RECIPE[sku]['100101'] + RECIPE[sku]['100102'], sea = sku === 'BRU-6060', row = (stage: StageLine['stage'], name: string, qty: number, factorId: string): StageLine => ({ id: `${sku}-${factorId}`, stage, name, qty, factorId })
    return [
      ...Object.entries(RECIPE[sku]).map(([code, qty]): StageLine => { const m = s.materials.find(x => x.code === code); if (!m) throw new Error(`${code} ana veride yok. Önce ana verileri çekin.`); return { id: `${sku}-${code}`, stage: 'hammadde', name: m.name, qty, factorId: m.factorId, materialId: m.id } }),
      row('tasima', 'Metal nakliyesi, 600 km', +(metal * 600).toFixed(2), 'f-hgv-up'),
      sea ? row('dagitim', 'Portekiz\'deki müşteriye gemi, 4.200 km', 4200, 'f-sea-down') : row('dagitim', 'Almanya\'daki müşteriye tır, 1.900 km', 1900, 'f-hgv-down'),
      row('omursonu', 'Metal geri dönüşüm', .95, 'eol-metal'), row('omursonu', 'Düzenli depolama', .05, 'eol-landfill'),
    ]
  }
  const good = (sku: string, nameEn: string, exportedT: number): CbamGood => ({ id: `cbam-${sku}`, productId: findByCode(s, 'urun', sku)!.id, cn: s.products.find(p => p.sku === sku)!.cn ?? '', sector: 'aluminyum', route: 'Ekstrüzyon', nameEn, routeEn: 'Extrusion', exportedT, defaultValue: null, benchmark: null, carbonPricePaid: 0,
    precursors: ([['300010', 'İşlenmemiş alüminyum, ikincil', 'Unwrought aluminium, secondary'], ['300020', 'İşlenmemiş alüminyum, birincil', 'Unwrought aluminium, primary']] as const).map(([code, name, en]) => { const y = rawReply(code); return { id: `${sku}-${code}`, name, nameEn: en, cn: y.cn, country: 'TR', ratio: RECIPE[sku][y.malzeme], seeDirect: y.seeDirect, seeIndirect: y.seeIndirect, basis: 'gercek' as const, installation: y.installation } }) })
  if (!findByCode(s, 'urun', 'PRF-6063') || !findByCode(s, 'urun', 'BRU-6060')) throw new Error('Ürünler ana veride yok. Önce ana verileri çekin.')
  const goods = [good('PRF-6063', 'Aluminium profile 6063', 2400), good('BRU-6060', 'Aluminium tube 6060', 500)]
  return {
    ...s, products: s.products.map(p => RECIPE[p.sku] ? { ...p, lines: lines(p.sku) } : p),
    cbam: { ...s.cbam, operator: s.company.name, installationSiteId: findByCode(s, 'tesis', '1010')?.id ?? '', goods: [...s.cbam.goods.filter(g => !goods.some(x => x.productId === g.productId)), ...goods] },
  }
}
export const hasRecipes = (s: AppState) => Object.keys(RECIPE).every(sku => s.products.some(p => p.sku === sku && p.lines.length))

/* ---------- Hazır sonuç ---------- */
const factorsOf = (s: AppState) => new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f]))
/** Bütün adımları aynı işlevlerle tamamlar. */
export function finishedSample(base: string, now = new Date().toISOString()): AppState {
  let s = startSample(base), n = 0
  const uid = () => `o${++n}`
  for (const c of s.connections) s = takeRows(s, factorsOf(s), c.id, sampleRows(c.id), uid).state
  s = answerLost(s, factorsOf(s), uid)
  const list = REPLIES.flatMap(r => { const f = factorsOf(s), form = sampleForm(s, f, r.code), sent: SentForm = { id: r.code, form, created: now, expires: now, answered: now, answer: form.prev, api: r.by === 'api' }; return readAnswer(sent, s, f, uid).drafts.map(draft => ({ draft, co2e: checkDraft(s, f, draft, `${YEAR}-12`).co2e! })) })
  s = approve(s, factorsOf(s), list, uid, now)
  return addRecipes(addFlow(s))
}
export interface Result { key: string; label: string; unit: string; value: number }
export function results(s: AppState, factors: Map<string, Factor>): Result[] {
  const t = sumRows(computeRows(s, factors, { year: YEAR })), gate = (sku: string) => { const p = s.products.find(x => x.sku === sku); return p ? computePcf(s, factors, p, YEAR).gate : 0 }
  return [
    { key: 's1', label: 'Kapsam 1', unit: 't CO₂e', value: t.s1 / 1000 }, { key: 's2', label: 'Kapsam 2', unit: 't CO₂e', value: t.s2 / 1000 }, { key: 's3', label: 'Kapsam 3', unit: 't CO₂e', value: t.s3 / 1000 }, { key: 'toplam', label: 'Toplam', unit: 't CO₂e', value: t.total / 1000 },
    { key: 'profil', label: 'Alüminyum profil 6063, beşikten kapıya', unit: 'kg CO₂e / t', value: gate('PRF-6063') }, { key: 'boru', label: 'Alüminyum boru 6060, beşikten kapıya', unit: 'kg CO₂e / t', value: gate('BRU-6060') },
  ]
}
let goal: Result[] | null = null
/** Bütün adımlar bitince görülmesi gereken sonuçlar */
export const expected = () => goal ??= (() => { const s = finishedSample('http://127.0.0.1'); return results(s, factorsOf(s)) })()
