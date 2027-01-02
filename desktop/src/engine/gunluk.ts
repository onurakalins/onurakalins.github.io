import { FACTORS } from '../data/factors'
import { exact } from './bicim'
import { MASTER } from './master'
import { STAGES } from './product'
import { FUELS, vehiclesOf } from './tasima'
import type { AppState, Factor } from './types'

/** İşlem günlüğünün bir satırı. Sıra, kullanıcı ve özet ana süreçte eklenir (electron/gunluk.cjs). */
export interface LogItem { t: string; op: string; kind: string; rec: string; ch: [alan: string, eski: string, yeni: string][]; src?: string; auto?: boolean }
/** src: değişikliğin geldiği dosya ya da bağlantı, op: verilirse işlem adının yerine geçer, auto: takvimle çalışan çekme */
export interface Why { src?: string; auto?: boolean; op?: string }

/** Bundan çok kayıt birden eklenir ya da silinirse tek satırda toplamlarıyla yazılır; değişiklikler her zaman tek tek yazılır. */
const MANY = 20
type Rec = Record<string, unknown>
type Kind = 'sites' | 'partners' | 'materials' | 'meters' | 'assets' | 'packs' | 'customFactors' | 'batches' | 'activities' | 'readings' | 'products' | 'flows' | 'goods' | 'connections' | 'mappings' | 'vehicles' | 'carriers' | 'routes' | 'shipments' | 'trucks' | 'fuelLogs'
const LISTS: Record<Kind, { one: string; many: string; name: (r: Rec, n: Names) => string; key?: (r: Rec) => string }> = {
  sites: { one: 'Tesis', many: 'Tesis', name: r => `${r.code} ${r.name}` }, partners: { one: 'Tedarikçi', many: 'Tedarikçi', name: r => `${r.code} ${r.name}` },
  materials: { one: 'Malzeme', many: 'Malzeme', name: r => `${r.code} ${r.name}` }, meters: { one: 'Sayaç', many: 'Sayaç', name: r => `${r.tag} ${r.name}` }, assets: { one: 'Ekipman', many: 'Ekipman', name: r => `${r.code} ${r.name}` },
  packs: { one: 'Faktör paketi', many: 'Faktör paketi', name: r => String(r.name) }, customFactors: { one: 'Emisyon faktörü', many: 'Eklenen faktör', name: r => String(r.name) },
  batches: { one: 'Aktarım', many: 'Aktarım', name: r => String(r.name) },
  activities: { one: 'Faaliyet verisi', many: 'Faaliyet verisi', name: (r, n) => `${n.of(r.factorId)}, ${n.of(r.siteId)}, ${month(r.period)}` },
  readings: { one: 'Sayaç okuması', many: 'Sayaç okuması', name: r => `${r.tag}, ${month(r.period)}` },
  products: { one: 'Ürün', many: 'Ürün', name: r => `${r.sku} ${r.name}` }, flows: { one: 'Enerji akışı', many: 'Enerji akışı', name: r => String(r.name) },
  goods: { one: 'CBAM malı', many: 'CBAM malı', name: (r, n) => n.of(r.productId) }, connections: { one: 'Sistem bağlantısı', many: 'Sistem bağlantısı', name: r => String(r.name) },
  carriers: { one: 'Nakliyeci', many: 'Nakliyeci', name: r => `${r.code} ${r.name}` }, vehicles: { one: 'Araç tipi', many: 'Araç tipi', name: r => `${r.code} ${r.name}` }, routes: { one: 'Güzergâh', many: 'Güzergâh', name: r => `${r.code} ${r.name}` }, shipments: { one: 'Sevkiyat', many: 'Sevkiyat', name: r => `${r.no}, ${day(r.date)}` },
  trucks: { one: 'Araç', many: 'Araç', name: r => String(r.plate) }, fuelLogs: { one: 'Araç yakıtı', many: 'Araç yakıtı', name: r => `${r.plate}, ${month(r.period)}` },
  // Aynı düzendeki dosya her aktarımda yeni kimlikle saklanır
  mappings: { one: 'Sütun eşlemesi', many: 'Sütun eşlemesi', name: r => String(r.name), key: r => (r.columns as string[]).join('|') },
}
const listOf = (s: AppState, k: Kind) => (k === 'goods' ? s.cbam.goods : s[k]) as unknown as Rec[]

const FIELD: Record<string, string> = {
  name: 'Ad', sector: 'Sektör', address: 'Adres', country: 'Ülke', contact: 'İletişim', consolidation: 'Konsolidasyon yaklaşımı', gwp: 'Küresel ısınma potansiyeli', baseYear: 'Temel yıl', s1: 'Kapsam 1', s2: 'Kapsam 2', s3: 'Kapsam 3',
  baseline: 'Temel yıl toplamı', baseYearReason: 'Temel yıl gerekçesi', target: 'Hedef', s12pct: 'Kapsam 1 ve 2 azaltımı, %', s3pct: 'Kapsam 3 azaltımı, %', revenueMTRY: 'Ciro, milyon TL', employees: 'Çalışan sayısı',
  code: 'Kod', tag: 'Etiket', sku: 'Ürün kodu', unit: 'Birim', siteId: 'Tesis', factorId: 'Emisyon faktörü', materialId: 'Malzeme', partnerId: 'Tedarikçi', productId: 'Ürün', productIds: 'Ürünler', flowId: 'Enerji akışı', assetId: 'Ekipman', installationSiteId: 'Üreten tesis',
  period: 'Dönem', quantity: 'Miktar', value: 'Değer', source: 'Kaynak', ref: 'Belge no', note: 'Not', marketFactor: 'Piyasa bazlı faktör', year: 'Yıl', version: 'Sürüm', file: 'Dosya', rows: 'Aktarılan', skipped: 'Atlanan',
  group: 'Grup', scope: 'Kapsam', s3cat: 'Kapsam 3 kategorisi', verification: 'Doğrulama', energy: 'Enerji türü', aliases: 'Diğer adlar', packId: 'Paket', ncv: 'Net kalorifik değer', co2: 'CO₂', ch4: 'CH₄', n2o: 'N₂O', co2e: 'CO₂e', gj: 'GJ', gas: 'Gaz', mix: 'Karışım', biogenic: 'Biyokütle',
  massKg: 'Birim kütlesi, kg', cn: 'CN kodu', production: 'Üretim', lines: 'Kalem', stage: 'Aşama', qty: 'Miktar', nodes: 'Öğe', edges: 'Hat', qtyMode: 'Miktar kaynağı', manualKg: 'Elle girilen emisyon, kg CO₂e', reading: 'Okuma', readingMode: 'Okuma kaynağı', outputTotal: 'Toplam çıktı', kind: 'Tür', type: 'Tür',
  operator: 'İşletmeci', regNo: 'Sicil no', registryId: 'CBAM Sicil tesis kimliği', verifier: 'Doğrulayıcı kuruluş', certPrice: 'Sertifika fiyatı', gridFactor: 'Şebeke faktörü', route: 'Üretim rotası', exportedT: "AB'ye ihraç edilen, t", precursors: 'Öncül', ratio: 'Oran', seeDirect: 'Doğrudan SEE', seeIndirect: 'Dolaylı SEE', basis: 'Dayanak', installation: 'Tesis adı',
  nameEn: 'İngilizce ad', routeEn: 'İngilizce üretim rotası', defaultValue: 'AB varsayılan değeri', benchmark: 'AB kıyas değeri', carbonPricePaid: 'Ödenen karbon fiyatı',
  url: 'Adres', queryTemplate: 'Sorgu', params: 'Parametreler', auth: 'Kimlik doğrulama', username: 'Kullanıcı adı', rowPath: 'Kayıt yolu', master: 'Ana veri türü', masterCols: 'Sütun', masterFixed: 'Sabit değer', masterKnown: 'Yalnızca kayıtlı kodlar', ships: 'Sevkiyat getirir', every: 'Çekme sıklığı', at: 'Çekme saati', day: 'Çekme günü', months: 'Geriye bakılan ay', current: 'Bitmemiş ay da alınsın', approve: 'Onay beklesin',
  mode: 'Taşıma yolu', burn: 'Yakılan yakıt, kg CO₂e / t.km', upstream: 'Yakıtın üretimi, kg CO₂e / t.km', origin: 'Nereden', destination: 'Nereye', originAt: 'Çıkışın haritadaki konumu', destinationAt: 'Varışın haritadaki konumu', km: 'Mesafe, km', no: 'Sevkiyat no', date: 'Tarih', direction: 'Yön', party: 'Karşı taraf', tons: 'Ağırlık, t', payer: 'Navlunu ödeyen', legs: 'Ayak', routeId: 'Güzergâh', vehicleId: 'Araç tipi', carrierId: 'Nakliyeci', own: 'Sahiplik', fuelBy: 'Yakıtı alan', plate: 'Plaka', trip: 'Sefer no', past: 'Önceki dönem', fuelId: 'Yakıt türü', fuel: 'Harcanan yakıt', carrierKg: 'Nakliyecinin değeri, kg CO₂e', carrierFull: 'Yakıt üretimi dahil',
  supplier: 'Tedarikçi belgesi', from: 'Geçerlilik başlangıcı', to: 'Geçerlilik bitişi', method: 'Yöntem', boundary: 'Sınır', transport: 'Nakliye dahil', docType: 'Belge türü', docNo: 'Belge no', calc: 'Hesap', partner: 'Tedarikçi eşlemesi',
  fields: 'Sütun', fixed: 'Sabit değer', factor: 'Faktör eşlemesi', site: 'Tesis eşlemesi', product: 'Ürün eşlemesi', decimal: 'Ondalık ayracı', edition: 'GRI sürümü', notes: 'Not',
}
/** Hesabı ya da kaydı değiştirmeyen alanlar: kimlikler, ekran konumu ve bağlantının çalışma durumu */
const SKIP = new Set(['shipMap', 'id', 'x', 'y', 'icon', 'conn', 'partial', 'batchId', 'since', 'columns', 'paused', 'log', 'lastRun', 'lastStatus', 'lastLevel', 'lastAuto', 'approvedAt'])
const SKIP_IN: Record<string, string[]> = { packs: ['at'], batches: ['at'], company: ['year'], mappings: ['name'], cbam: ['goods'] }
/** Alt alanları kendi adıyla yazılan kaplar */
const CLEAR = new Set(['baseline', 'target', 'basis', 'mapping', 'values', 'schedule', 'supplier'])
/** Anahtarı kullanıcının verisi olan kaplar */
const OPEN = new Set(['production', 'notes', 'masterCols', 'masterFixed', 'fields', 'fixed', 'factor', 'site', 'product', 'partner', 'mix'])
const WORDS: Record<string, string> = {
  ozmal: 'Öz mal', kiralik: 'Kiralık', nakliyeci: 'Nakliyeci', biz: 'Biz',
  kara: 'Kara yolu', deniz: 'Deniz yolu', demir: 'Demir yolu', hava: 'Hava yolu', gelen: 'Gelen', giden: 'Giden', tesisler: 'Tesisler arası', musteri: 'Müşteri',
  operasyonel: 'Operasyonel kontrol', finansal: 'Finansal kontrol', sermaye: 'Sermaye payı', elle: 'Elle', excel: 'Excel', api: 'Sistem', okuma: 'Sayaç okuması', faaliyet: 'Faaliyet verisi', uretim: 'Üretim miktarı', altyapi: 'Altyapı', hat: 'Üretim adımı', kaynak: 'Enerji kaynağı', sayac: 'Sayaç',
  standart: 'Standart', veritabani: 'Veri tabanı', ikincil: 'Doğrulanmalı', kullanici: 'Kuruluşun değeri', paket: 'Paket', tedarikci: 'Tedarikçi belgesi', beyan: 'Tedarikçinin verdiği değer', hesap: 'Üretim verisinden hesap', kapi: 'Beşikten kapıya', kismi: 'Kısmi', fuel: 'Yakıt', electricity: 'Elektrik', heat: 'Isı', direct: 'Doğrudan', gas: 'Gaz', none: 'Yok', basic: 'Kullanıcı adı ve parola', bearer: 'Bearer anahtarı', saat: 'Saatte bir', gun: 'Her gün', hafta: 'Her hafta', ay: 'Her ay',
  gercek: 'Gerçek', varsayilan: 'Varsayılan', auto: 'Otomatik', mii: 'SAP MII', odata: 'SAP OData', rest: 'REST API', webhook: 'Dışarıdan gönderim', 'demir-celik': 'Demir çelik', aluminyum: 'Alüminyum', cimento: 'Çimento', gubre: 'Gübre', hidrojen: 'Hidrojen',
}
const CODED = new Set(['consolidation', 'source', 'qtyMode', 'readingMode', 'kind', 'verification', 'energy', 'auth', 'every', 'basis', 'decimal', 'type', 'sector', 'target', 'method', 'boundary', 'mode', 'direction', 'payer', 'own', 'fuelBy'])

const NUM = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 10 }), MONTH = new Intl.DateTimeFormat('tr-TR', { month: 'short', year: 'numeric' })
const day = (p: unknown) => String(p ?? '').split('-').reverse().join('.')
const month = (p: unknown) => /^\d{4}-\d\d$/.test(String(p)) ? MONTH.format(new Date(`${p}-15T12:00`)) : String(p ?? '')
/** Bağlantı adresine yazılmış parola ve anahtarlar günlüğe geçmez. */
export const mask = (t: string) => t.replace(/\/\/[^/@?#]*@/, '//***@').replace(/((?:^|[?&;\r\n])[^=&?;\r\n]*(?:key|token|pass|secret|pwd|parola|sifre|şifre|sig|auth|credential)[^=&?;\r\n]*=)[^&;\r\n]*/gi, '$1***')

const HIDES = new Set(['url', 'params', 'queryTemplate'])

class Names {
  private names = new Map<string, string>(); private units = new Map<string, string>()
  constructor(states: AppState[]) {
    const put = (id: string, name: string, unit?: string) => { this.names.set(id, name); if (unit) this.units.set(id, unit) }
    for (const f of FACTORS) put(f.id, f.name, f.unit)
    for (const s of states) {
      for (const f of s.customFactors) put(f.id, f.name, f.unit)
      for (const x of s.sites) put(x.id, `${x.code} ${x.name}`)
      for (const x of s.materials) put(x.id, `${x.code} ${x.name}`)
      for (const x of [...s.partners, ...s.assets, ...s.carriers]) put(x.id, `${x.code} ${x.name}`)
      for (const x of [...vehiclesOf(s), ...s.routes, ...s.trucks, ...s.fuelLogs]) put(x.id, x.name)
      for (const x of s.shipments) for (const l of x.legs) put(l.id, this.of(l.routeId))
      for (const x of s.products) { put(x.id, `${x.sku} ${x.name}`, x.unit); for (const l of x.lines) put(l.id, l.name) }
      for (const x of s.packs) put(x.id, x.name)
      for (const x of s.flows) { put(x.id, x.name); for (const n of x.nodes) put(n.id, n.name) }
      for (const x of s.meters) this.units.set(`tag:${x.tag}`, x.unit)
    }
  }
  of(id: unknown) { const t = String(id ?? ''); return this.names.get(t.startsWith('mat:') ? t.slice(4) : t) ?? t }
  unit(id: unknown) { return this.units.get(String(id ?? '')) ?? '' }
}

const isObj = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
function text(key: string, v: unknown, n: Names, owner?: Rec): string {
  if (v == null || v === '' || typeof v === 'number' && !Number.isFinite(v)) return ''
  if (typeof v === 'boolean') return v ? 'Evet' : 'Hayır'
  if (typeof v === 'number') {
    const t = /year/i.test(key) ? String(v) : NUM.format(v), unit = key === 'quantity' ? n.unit(owner?.factorId) : key === 'value' ? n.unit(`tag:${owner?.tag}`) : key === 'qty' ? n.unit(owner?.materialId ? '' : owner?.factorId) : ''
    return unit ? `${t} ${unit}` : t
  }
  const s = String(v)
  if (key === 'period' || key === 'from' || key === 'to') return /^\d{4}-\d\d-\d\d$/.test(s) ? day(s) : month(s)
  if (key === 'date') return day(s)
  if (key === 'fuelId') return FUELS.find(x => x.id === s)?.label ?? s
  if (key === 'stage') return STAGES.find(x => x.key === s)?.label ?? s
  if (key === 'master') return MASTER[s as keyof typeof MASTER]?.title ?? s
  if (CODED.has(key)) return WORDS[s] ?? s
  if (/Ids?$/.test(key) || key === 'open') return n.of(s)
  return HIDES.has(key) ? mask(s) : s
}
/** Ürün kalemi, akış öğesi ve öncül gibi alt kayıtların tek satırlık anlatımı */
const brief = (e: Rec, n: Names) => e.from ? `${n.of(e.from)} → ${n.of(e.to)}` : `${e.name ?? n.of(e.factorId ?? e.routeId)}${(t => t && ` (${t})`)(Object.keys(e).filter(k => k !== 'name' && !SKIP.has(k) && !isObj(e[k]) && text(k, e[k], n, e)).map(k => `${FIELD[k] ?? k}: ${Array.isArray(e[k]) ? (e[k] as unknown[]).map(x => text(k, x, n)).join(', ') : text(k, e[k], n, e)}`).join(', '))}`

/** Yıl onayının günlükteki satırı: kim, ne zaman, hangi toplam ve özet */
const lockText = (v: unknown) => { try { const l = JSON.parse(String(v)) as { at: string; by: string; s1: number; s2: number; s3: number; hash: string }; return `${day(l.at.slice(0, 10))}, ${l.by || 'kullanıcı hesabı yok'}, ${exact((l.s1 + l.s2 + l.s3) / 1000)} t CO₂e, özet ${l.hash.slice(0, 12)}` } catch { return '' } }
/** Rapor açıklamasının günlükte okunan adı; veri türü faktörün kimliğiyle saklanır */
const LOCKED = /^kilit \d{4}$/
const noteName = (k: string, n: Names) => LOCKED.test(k) ? `${k.slice(6)} yılı onayı` : k.startsWith('kabul ') ? `${k.slice(6, 10)} veri kontrolünde kabul, ${k.slice(11)}` : k.startsWith('iso belirsiz ') ? `belirsizlik, ±%, ${n.of(k.split(' ').slice(3).join(' '))}, ${k.split(' ')[2]}` : k.startsWith('iso veri ') ? `veri türü, ${n.of(k.slice(9))}` : k.replace(/^iso önem /, 'önemlilik, kategori ').replace(/^iso eşik$/, 'önemlilik eşiği, %').replace(/^iso /, '')
function compare(where: string, a: Rec | undefined, b: Rec | undefined, n: Names): LogItem['ch'] {
  const out: LogItem['ch'] = [], label = (k: string) => k === 'target' && where !== 'company' ? 'Veri türü' : where === 'sites' && k === 'share' ? 'Pay, %' : (where === 'materials' && k === 'perUnit' ? 'Birim dönüşümü' : FIELD[k]) ?? ({ medium: 'Ölçülen', city: 'Şehir', unlocode: 'UN/LOCODE', lat: 'Enlem', lon: 'Boylam' } as Record<string, string>)[k] ?? k
  const walk = (pre: string, x: Rec | undefined, y: Rec | undefined, open: boolean) => {
    for (const k of new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {})])) {
      const o = x?.[k], v = y?.[k]
      if (o === v || !open && (SKIP.has(k) || !pre && SKIP_IN[where]?.includes(k))) continue
      const name = pre + (open ? pre.startsWith('Not') ? noteName(k, n) : k : label(k)), list = (o ?? v) as unknown
      if (Array.isArray(list)) {
        const p = (Array.isArray(o) ? o : []) as unknown[], q = (Array.isArray(v) ? v : []) as unknown[]
        if (![...p, ...q].some(isObj)) { const [s, t] = [p, q].map(z => z.map(e => text(k, e, n)).join(', ')); if (s !== t) out.push([name, s, t]); continue }
        const old = new Map((p as Rec[]).map(e => [e.id, e])), now = new Set((q as Rec[]).map(e => e.id))
        for (const e of p as Rec[]) if (!now.has(e.id)) out.push([`${name} silindi`, brief(e, n), ''])
        for (const e of q as Rec[]) { const was = old.get(e.id); if (!was) out.push([`${name} eklendi`, '', brief(e, n)]); else if (was !== e) walk(`${name} "${e.name ?? n.of(e.id)}": `, was, e, false) }
      } else if (isObj(o) || isObj(v)) walk(CLEAR.has(k) ? pre : `${name}: `, isObj(o) ? o : undefined, isObj(v) ? v : undefined, OPEN.has(k))
      else {
        const key = open ? 'open' : k, show = (z: unknown, w: Rec | undefined) => open && LOCKED.test(k) ? lockText(z) : text(key, z, n, w), s = show(o, x), t = show(v, y)
        if (s !== t) out.push([name, s, t]); else if (HIDES.has(k) && o && v) out.push([name, s, `${t} (gizli değer değişti)`])
      }
    }
  }
  walk('', a, b, false)
  return out
}
/** Günlükte hangi raporun açıklaması değiştiği yazar */
const reportOf = (a: AppState['gri'], b: AppState['gri']) => { const x = a?.notes ?? {}, y = b?.notes ?? {}, ch = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(k => x[k] !== y[k]); const iso = ch.filter(k => k.startsWith('iso ')).length; return !iso ? 'GRI raporu' : iso === ch.length && a.edition === b.edition ? 'ISO 14064-1 raporu' : 'GRI ve ISO raporları' }
/** Toplu eklenen ve silinen kayıtların faktör ya da sayaç bazında toplamı */
function totals(k: Kind, list: Rec[], n: Names): [string, string][] {
  const count = (x: number) => `${NUM.format(x)} kayıt`
  if (k !== 'activities' && k !== 'readings') return [['Toplam', count(list.length)]]
  const by = new Map<string, { c: number; sum: number; unit: string }>()
  for (const r of list) { const act = k === 'activities', name = act ? n.of(r.factorId) : String(r.tag), g = by.get(name) ?? { c: 0, sum: 0, unit: act ? n.unit(r.factorId) : n.unit(`tag:${r.tag}`) }; g.c++; g.sum += Number(act ? r.quantity : r.value) || 0; by.set(name, g) }
  return [['Toplam', count(list.length)], ...[...by].map(([name, g]): [string, string] => [name, `${count(g.c)}, ${NUM.format(+g.sum.toPrecision(12))} ${g.unit}`.trim()])]
}

/** İki durum arasındaki farkı günlük satırlarına çevirir. Değişmeyen listeler aynı nesne olduğu için atlanır. */
export function diffState(a: AppState, b: AppState, why: Why = {}, t = new Date().toISOString()): LogItem[] {
  const out: LogItem[] = [], n = new Names([a, b])
  const add = (op: string, kind: string, rec: string, ch: LogItem['ch']) => { out.push({ t, op: why.op ?? op, kind, rec, ch, ...(why.src && { src: why.src }), ...(why.auto && { auto: true }) }) }
  const single = (where: string, kind: string, x: unknown, y: unknown) => { if (x === y) return; const ch = compare(where, x as Rec, y as Rec, n); if (ch.length) add('Değiştirme', kind, kind, ch) }
  single('company', 'Kuruluş ayarları', a.company, b.company)
  for (const k of Object.keys(LISTS) as Kind[]) {
    const p = listOf(a, k), q = listOf(b, k), d = LISTS[k]
    if (p === q) continue
    const key = d.key ?? ((r: Rec) => String(r.id)), old = new Map(p.map(r => [key(r), r])), now = new Set(q.map(key))
    const gone = p.filter(r => !now.has(key(r))), fresh = q.filter(r => !old.has(key(r)))
    if (gone.length > MANY) add('Silme', d.one, `${NUM.format(gone.length)} kayıt`, totals(k, gone, n).map(([f, v]) => [f, v, '']))
    else for (const r of gone) add('Silme', d.one, d.name(r, n), compare(k, r, undefined, n))
    for (const r of q) { const was = old.get(key(r)); if (was && was !== r) { const ch = compare(k, was, r, n); if (ch.length) add('Değiştirme', d.one, d.name(r, n), ch) } }
    if (fresh.length > MANY) add('Ekleme', d.one, `${NUM.format(fresh.length)} kayıt`, totals(k, fresh, n).map(([f, v]) => [f, '', v]))
    else for (const r of fresh) add(k !== 'batches' ? 'Ekleme' : r.source === 'excel' ? 'Excel aktarımı' : 'Sistemden aktarım', d.one, d.name(r, n), compare(k, undefined, r, n))
  }
  if (a.factorOverrides !== b.factorOverrides) for (const f of FACTORS) {
    const x = a.factorOverrides[f.id], y = b.factorOverrides[f.id]
    if (x !== y) { const ch = compare('customFactors', { ...f, ...x } as Factor & Rec, { ...f, ...y } as Factor & Rec, n); if (ch.length) add('Değiştirme', 'Emisyon faktörü', f.name, ch) }
  }
  single('cbam', 'CBAM bilgileri', a.cbam, b.cbam); single('gri', reportOf(a.gri, b.gri), a.gri, b.gri)
  return out
}

/** Verinin tamamı değiştiğinde (yedekten açma, tüm veriyi silme) kayıt sayılarıyla tek satır */
export function replaced(a: AppState | null, b: AppState, op: string, rec: string, t = new Date().toISOString()): LogItem {
  const ch: LogItem['ch'] = [], put = (f: string, x: string, y: string) => { if (x !== y) ch.push([f, x, y]) }
  put('Kuruluş', a?.company.name ?? '', b.company.name)
  for (const k of Object.keys(LISTS) as Kind[]) if (k !== 'mappings') put(LISTS[k].many, a ? `${NUM.format(listOf(a, k).length)} kayıt` : '', `${NUM.format(listOf(b, k).length)} kayıt`)
  return { t, op, kind: 'Bütün veri', rec, ch }
}
