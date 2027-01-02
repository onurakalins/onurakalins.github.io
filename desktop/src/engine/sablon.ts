import { en } from '../dil/cevir'
import { FIELDS, fold } from './importer'
import { ASSET_KINDS, CHOICES, MASTER, type MasterField, type MasterKind } from './master'
import { DIRECTIONS, MODES, SHIP_FIELDS, vehiclesOf, type ShipField } from './tasima'
import type { AppState, Factor, ImportTarget } from './types'
import { UNITS } from './units'

/** Excel'den alınabilen bütün veriler: ana veri, sevkiyat ve aylık rakamlar */
export type SheetKind = MasterKind | 'sevkiyat' | ImportTarget
export const isTarget = (k: SheetKind): k is ImportTarget => k in FIELDS
export const isMaster = (k: SheetKind): k is MasterKind => k in MASTER

/** Kayıtlar birbirine kodla bağlandığı için sıra önemlidir: önce bağlanılan liste doldurulur */
export const TEMPLATE_GROUPS: { title: string; note: string; kinds: SheetKind[] }[] = [
  { title: 'Ana veri', note: 'Bir kez doldurulur', kinds: ['tesis', 'tedarikci', 'malzeme', 'urun', 'ekipman', 'sayac'] },
  { title: 'Taşıma ana verisi', note: 'Bir kez doldurulur', kinds: ['guzergah', 'nakliyeci', 'arac', 'plaka'] },
  { title: 'Aylık veri', note: 'Her ay doldurulur', kinds: ['faaliyet', 'okuma', 'uretim', 'sevkiyat', 'yakit'] },
]
export const TEMPLATE_KINDS = TEMPLATE_GROUPS.flatMap(g => g.kinds)

const OTHER = {
  faaliyet: ['Faaliyet verisi', 'Elektrik, doğal gaz, yakıt, su ve satın alınan malzeme'],
  okuma: ['Sayaç okuması', 'Sayaçların aylık tüketimi'],
  uretim: ['Üretim miktarı', 'Ürünlerin aylık üretimi'],
  sevkiyat: ['Sevkiyatlar', 'Gelen ve giden yükler, plakasıyla'],
} as const
const ABOUT: Record<MasterKind, string> = {
  tesis: 'Fabrika, depo, ofis', tedarikci: 'Malzeme aldığınız firmalar', malzeme: 'Hammadde, yakıt, ambalaj ve emisyon faktörü', urun: 'Üretip sattığınız mallar', ekipman: 'Fırın, pres, kompresör', sayac: 'Sayaç etiketleri ve birimleri',
  guzergah: 'Nereden, nereye, kaç km', nakliyeci: 'Yükünüzü taşıyan firmalar', arac: 'Yalnızca kendi araç tipiniz varsa. Tır, kamyon, gemi hazır gelir', plaka: 'Plaka, sahiplik ve kira dönemi', yakit: 'Plakaların aylık yakıtı',
}
export const sheetTitle = (k: SheetKind): string => isMaster(k) ? MASTER[k].title : OTHER[k][0]
export const sheetAbout = (k: SheetKind): string => isMaster(k) ? ABOUT[k] : OTHER[k][1]

export interface TemplateColumn { key: string; head: string; required: boolean; note: string; list?: string[]; /** Kod, tarih ve dönem metin kalır: Excel baştaki sıfırı atmaz, 01.2026'yı sayıya çevirmez */ text: boolean; examples: (string | number)[] }
export interface Template { kind: SheetKind; file: string; title: string; cols: TemplateColumn[] }

const FILE: Record<SheetKind, string> = { tesis: 'tesis', tedarikci: 'tedarikci', malzeme: 'malzeme', urun: 'urun', ekipman: 'ekipman', sayac: 'sayac', guzergah: 'guzergah', nakliyeci: 'nakliyeci', arac: 'arac-tipi', plaka: 'arac', yakit: 'arac-yakiti', faaliyet: 'faaliyet', okuma: 'sayac-okuma', uretim: 'uretim', sevkiyat: 'sevkiyat' }

/** Sevkiyatta "Kendi aracımız" sorulmaz, sahiplik araç listesindeki plakadan gelir */
const SHIP: ShipField[] = ['no', 'date', 'direction', 'site', 'party', 'item', 'weight', 'unit', 'route', 'origin', 'destination', 'km', 'vehicle', 'carrier', 'plate', 'trip', 'payer', 'fuelType', 'fuel', 'carrierKg', 'note']
const SHIP_NOTE: Partial<Record<ShipField, string>> = {
  no: 'Teslimat ya da irsaliye numarası. Yol birkaç araca bölünüyorsa her ayağı aynı numarayla ayrı satıra yazın', direction: 'Gelen: size gelen mal. Giden: müşteriye giden mal', party: 'Gelen yükte tedarikçinin, giden yükte müşterinin kodu ya da adı', item: 'Malzeme ya da ürün kodu',
  unit: 'Boşsa ekranda sorulur', route: 'Güzergâhlar listesindeki kod. Yazarsanız nereden, nereye ve mesafe boş kalabilir', origin: 'Güzergâh kodu yoksa yazın', destination: 'Güzergâh kodu yoksa yazın', vehicle: 'Boşsa güzergâhın taşıma yolunun ortalaması kullanılır', carrier: 'Nakliyeci kodu ya da adı. Kendi aracınızda boş bırakın',
  plate: 'Kamyonla giden yükte yazın. Sahiplik ve yakıt bu plakayla bulunur', fuelType: 'Yalnızca sefer başına ölçülen yakıt varsa', fuel: 'Yalnızca sefer başına ölçülen yakıt varsa. Litre, elektrikte kWh', carrierKg: 'Nakliyeci bu sevkiyat için değer bildirdiyse', note: 'İstediğiniz açıklama',
}

/** Örnek satırlar birbirine bağlıdır: bir listedeki kod diğerinde geçer. Kodlar uydurmadır, emisyon değeri programın kitaplığındandır. */
function examples(s: AppState): Record<SheetKind, Record<string, [string | number, string | number]>> {
  const y = s.company.year, site = s.sites[0]?.code || '1000', both = <T,>(x: T): [T, T] => [x, x], lib = vehiclesOf(s).find(v => v.code === 'TIR-33')!
  return {
    tesis: { code: [site, `${site}-2`], name: ['Örnek fabrika', 'Örnek depo'], address: ['Organize Sanayi Bölgesi 1. Cadde', ''], city: ['Kocaeli', 'Ankara'], country: both('Türkiye'), unlocode: ['TRGEB', ''], lat: ['40.80', ''], lon: ['29.43', ''], share: [100, 50] },
    tedarikci: { code: ['ORN-T1', 'ORN-T2'], name: ['Örnek Metal A.Ş.', 'Örnek Ambalaj Ltd.'], country: both('Türkiye'), contact: ['cevre@ornek-metal.example', ''] },
    malzeme: { code: ['ORN-M1', 'ORN-M2'], name: ['Alüminyum külçe', 'Doğal gaz'], unit: ['t', 'm³'], factorId: ['Alüminyum, birincil (kutu ve folyo)', 'Doğal gaz'], perUnit: both(''), partnerId: ['ORN-T1', ''] },
    urun: { sku: ['ORN-U1', 'ORN-U2'], name: ['Alüminyum profil', 'Pencere kasası'], unit: ['t', 'adet'], massKg: [1000, 12.5], siteId: both(site), cn: ['7604 29 90', ''] },
    ekipman: { code: ['ORN-E1', 'ORN-E2'], name: ['Ergitme fırını', 'Kompresör'], siteId: both(site), kind: [ASSET_KINDS.hat, ASSET_KINDS.altyapi] },
    sayac: { tag: ['ORN_GAZ_01', 'ORN_ELK_01'], name: ['Fırın doğal gaz sayacı', 'Ana elektrik sayacı'], siteId: both(site), medium: ['Doğal gaz', 'Elektrik'], unit: ['m³', 'kWh'] },
    guzergah: { code: ['ORN-G1', 'ORN-G2'], origin: ['Konya', 'Kocaeli'], destination: ['Kocaeli', 'İzmir'], mode: both(MODES.kara), km: [610, 450] },
    nakliyeci: { code: ['ORN-N1', 'ORN-N2'], name: ['Örnek Lojistik A.Ş.', 'Örnek Denizcilik A.Ş.'], country: both('Türkiye'), contact: both('') },
    arac: { code: ['ORN-TIR', ''], name: ['Filomuzun tırı', ''], mode: [MODES.kara, ''], burn: [lib.burn, ''], upstream: [lib.upstream ?? '', ''], source: [lib.source, ''] },
    plaka: { plate: ['34 ORN 101', '34 ORN 103'], own: ['Öz mal', 'Kiralık'], fuelBy: both(''), from: ['', `01.07.${y}`], to: ['', `30.06.${y + 1}`], vehicleId: both(lib.name), siteId: both(site), carrierId: both('') },
    yakit: { plate: ['34 ORN 101', '34 ORN 101'], period: [`01.${y}`, `02.${y}`], fuelId: both('Motorin'), quantity: [1850, 1790], km: [6100, 5900] },
    faaliyet: { period: both(`01.${y}`), factor: ['Doğal gaz', 'ORN-M1'], quantity: [12500, 48], unit: ['m³', 't'], site: both(site), partner: ['', 'ORN-T1'], ref: ['FTR-001', 'FTR-002'], note: both('') },
    okuma: { period: [`01.${y}`, `02.${y}`], tag: both('ORN_GAZ_01'), quantity: [8200, 7900] },
    uretim: { period: [`01.${y}`, `02.${y}`], product: both('ORN-U1'), quantity: [320, 305] },
    sevkiyat: { no: ['ORN-0001', 'ORN-0002'], date: [`12.01.${y}`, `15.01.${y}`], direction: ['Gelen', 'Giden'], site: both(site), party: ['ORN-T1', 'Örnek Yapı'], item: ['ORN-M1', 'ORN-U1'], weight: [24, 18], unit: both('t'), route: ['ORN-G1', 'ORN-G2'], origin: both(''), destination: both(''), km: both(''), vehicle: both(''), carrier: ['ORN-N1', ''], plate: ['42 ORN 301', '34 ORN 101'], trip: ['S-001', 'S-002'], payer: ['', 'Biz'], fuelType: both(''), fuel: both(''), carrierKg: both(''), note: both('') },
  }
}

const some = (l: string[]) => { const x = [...new Set(l.filter(Boolean))]; return x.length ? x : undefined }
export function buildTemplate(s: AppState, factors: Iterable<Factor>, kind: SheetKind): Template {
  const ex = examples(s)[kind], names = [...factors].map(f => f.name).sort((a, b) => a.localeCompare(b, 'tr')), sites = some(s.sites.map(x => x.code)), col = (key: string, head: string, required: boolean, note: string, text: boolean, list?: string[]): TemplateColumn => ({ key, head, required, note, text, list, examples: [...(ex[key] ?? ['', ''])] })
  const make = (cols: TemplateColumn[]): Template => ({ kind, file: `yaprak-${FILE[kind]}-sablonu.xlsx`, title: sheetTitle(kind), cols })
  if (isMaster(kind)) {
    const list = (f: MasterField) => f.type === 'tesis' ? sites : f.type === 'tedarikci' ? some(s.partners.map(x => x.code)) : f.type === 'nakliyeci' ? some(s.carriers.map(x => x.code)) : f.type === 'faktor' ? some(names) : f.type === 'birim' ? UNITS
      : f.type === 'tur' ? Object.values(ASSET_KINDS) : f.type === 'yol' ? Object.values(MODES) : f.type === 'tip' ? some(vehiclesOf(s).map(v => v.name)) : CHOICES[f.type]?.map(x => x.label)
    const note = (f: MasterField) => [f.suffix && f.type === 'sayi' ? `Sayı, ${f.suffix}` : '', { tesis: 'Tesisler listesindeki kod', tedarikci: 'Tedarikçiler listesindeki kod', nakliyeci: 'Nakliyeciler listesindeki kod. Kendi aracınızda boş bırakın', faktor: 'Programdaki emisyon faktörünün adı ya da kodu. Bilmiyorsanız boş bırakın, sonra ekrandan seçersiniz', gun: 'Gün.ay.yıl', ay: 'Ay.yıl ya da tarih', tip: 'Programdaki araç tipinin adı' }[f.type as string] ?? '', NOTE[`${kind}.${f.key}`] ?? f.hint ?? ''].filter(Boolean).join('. ')
    return make(MASTER[kind].fields.filter(f => !f.virtual).map(f => col(f.key, f.label, !!f.required, note(f), f.type !== 'sayi', list(f))))
  }
  if (kind === 'sevkiyat') return make(SHIP.map(k => {
    const f = SHIP_FIELDS.find(x => x.key === k)!, list = { direction: Object.values(DIRECTIONS), site: sites, unit: ['t', 'kg'], route: some(s.routes.map(r => r.code)), vehicle: some(vehiclesOf(s).map(v => v.name)), carrier: some(s.carriers.map(x => x.code)), plate: some(s.trucks.map(x => x.plate)), payer: ['Biz', 'Müşteri'], fuelType: CHOICES.yakit!.map(x => x.label) }[k as string]
    return col(k, f.label, !!f.required, SHIP_NOTE[k] ?? f.hint ?? { date: 'Gün.ay.yıl', site: 'Tesisler listesindeki kod', weight: 'Sayı' }[k as string] ?? '', !['weight', 'km', 'fuel', 'carrierKg'].includes(k), list)
  }))
  const list = { factor: some([...s.materials.map(m => m.code), ...names]), site: sites, unit: UNITS, partner: some(s.partners.map(x => x.code)), tag: some(s.meters.map(x => x.tag)), product: some(s.products.map(x => x.sku)) } as Record<string, string[] | undefined>
  const note: Record<string, string> = { period: 'Ay.yıl ya da tarih', factor: 'Malzeme kodu, malzeme adı ya da programdaki emisyon faktörünün adı', quantity: kind === 'okuma' ? 'O ayın tüketimi, sayaçtaki toplam değil' : kind === 'uretim' ? 'Ürünün kendi biriminde' : 'Sayı', site: 'Tesisler listesindeki kod', tag: 'Sayaçlar listesindeki etiketle aynı', product: 'Ürünler listesindeki kod', ref: 'Fatura ya da belge numarası' }
  return make(FIELDS[kind].map(f => col(f.key, f.label, f.required, f.hint ?? note[f.key] ?? '', f.key !== 'quantity', list[f.key])))
}
const NOTE: Record<string, string> = {
  'urun.massKg': 'Bir birimin ağırlığı', 'tesis.share': 'Sahiplik payınız', 'tesis.code': 'SAP üretim yeri kodu ya da kendi kodunuz', 'tedarikci.code': 'SAP satıcı numarası ya da kendi kodunuz', 'malzeme.perUnit': 'Malzemenin birimi faktörün birimine çevrilemiyorsa. Çoğunlukla boş kalır',
  'guzergah.code': 'SAP güzergâh kodu ya da kendi kodunuz', 'plaka.own': 'Öz mal ve kiralık Kapsam 1, nakliyeci Kapsam 3', 'yakit.plate': 'Aynı plaka ve ayın satırları toplanır', 'ekipman.kind': 'Ürünün geçtiği makine üretim adımı, kazan ve kompresör altyapı',
}

/** Yüklenen sayfa bizim şablonumuzsa hangi veri olduğu sayfanın adından anlaşılır */
export const kindOfSheet = (name: string): SheetKind | undefined => TEMPLATE_KINDS.find(k => [sheetTitle(k), en(sheetTitle(k))].some(t => fold(t).slice(0, 31) === fold(name).slice(0, 31)))
