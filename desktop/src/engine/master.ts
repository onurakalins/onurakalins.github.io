import { en } from '../dil/cevir'
import { renew } from './arac'
import { fuelCode, FUEL_BY, FUELS, OWNERS, plateKey, showPlate } from './plaka'
import { fold, parseNumber, parsePeriod, detectDecimal, type RawRow } from './importer'
import { convert, normUnit } from './units'
import { rowLimitHit } from './sync'
import { guessVehicle, libraryVehicle, MODES, parseDay, slim, vehiclesOf } from './tasima'
import type { AppState, Connection, Factor, MasterKind, Material, StageLine, Term, Truck, Vehicle } from './types'

export type { MasterKind }
export type ListKey = 'sites' | 'products' | 'materials' | 'meters' | 'assets' | 'partners' | 'vehicles' | 'carriers' | 'routes' | 'trucks' | 'fuelLogs'
export type Rec = { id: string } & Record<string, unknown>
export interface MasterField {
  key: string; label: string
  type: 'metin' | 'sayi' | 'birim' | 'tesis' | 'faktor' | 'tedarikci' | 'tur' | 'yol' | 'sahip' | 'alan' | 'yakit' | 'gun' | 'ay' | 'tip' | 'nakliyeci'
  required?: boolean
  hint?: string
  suffix?: string
  /** Listede gösterilmez, yalnızca formda ve Excel'de */
  detail?: boolean
  /** Boş bırakılabilen sayı */
  nullable?: boolean
  /** Emisyon faktörü gibi küçük sayılar beş haneyle gösterilir */
  fine?: boolean
  /** Yalnızca aktarımda okunur, kayda yazılmaz */
  virtual?: boolean
  /** Sütun başlığı tahmini; SAP alan adları dahil */
  guess: string[]
}
export interface MasterDef { list: ListKey; title: string; one: string; sub: string; code: string; fields: MasterField[]; blank: Record<string, unknown>; /** Diğer alanlardan bulunanlar */ auto?: (r: Rec) => Partial<Rec> }

/** Kaynak sistemin kendi kodlarını kullandığı seçenekli alanlar. Tanınmayan kod bir kez eşlenir ve hatırlanır. */
export const CHOICES: Partial<Record<MasterField['type'], { value: string; label: string; guess: RegExp }[]>> = {
  sahip: [{ value: 'ozmal', label: OWNERS.ozmal, guess: /^(oz ?mal|kendi|sirket|firma|own(ed)?\b|company)/ }, { value: 'kiralik', label: OWNERS.kiralik, guess: /kira|^rent|^leas|^hire/ }, { value: 'nakliyeci', label: OWNERS.nakliyeci, guess: /nakliyeci|tasiyici|taseron|^carrier|subcontract|third ?party/ }],
  alan: [{ value: 'biz', label: FUEL_BY.biz, guess: /^(biz|bizim|sirket|firma|evet|own|company|we|us)\b/ }, { value: 'nakliyeci', label: FUEL_BY.nakliyeci, guess: /nakliyeci|tasiyici|taseron|^carrier|^hayir|^kendisi/ }],
  yakit: FUELS.map(f => ({ value: f.id, label: f.label, guess: f.guess })),
}
/** Kod eşlemesinin saklandığı anahtar; sabit değerlerle aynı yerde durur ve alan adlarıyla karışmaz */
export const wordKey = (field: string, word: string) => `=${field}:${fold(word)}`

export const ASSET_KINDS = { hat: 'Üretim adımı', altyapi: 'Altyapı' } as const

export const MASTER: Record<MasterKind, MasterDef> = {
  tesis: {
    list: 'sites', title: 'Tesisler', one: 'Tesis', code: 'code', sub: 'Koda SAP üretim yeri kodunu yazarsanız aktarımlar kendiliğinden eşlenir.',
    blank: { code: '', name: '', city: '', country: 'Türkiye', share: 100 },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['werks', 'plant', 'uretim yeri', 'tesis kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name1', 'plantname', 'name', 'tesis adi', 'tesis', 'tanim'] },
      { key: 'address', label: 'Adres', type: 'metin', detail: true, guess: ['stras', 'address'] }, { key: 'city', label: 'Şehir', type: 'metin', guess: ['ort01', 'city', 'il'] }, { key: 'country', label: 'Ülke', type: 'metin', guess: ['land1', 'country'] },
      { key: 'unlocode', label: 'UN/LOCODE', type: 'metin', detail: true, hint: 'CBAM için', guess: ['locode'] }, { key: 'lat', label: 'Enlem', type: 'metin', detail: true, guess: ['latitude', 'lat'] }, { key: 'lon', label: 'Boylam', type: 'metin', detail: true, guess: ['longitude', 'lon'] },
      { key: 'share', label: 'Pay', type: 'sayi', suffix: '%', hint: 'Sahiplik payı. Toplamları etkiler.', guess: ['share', 'sahiplik'] },
    ],
  },
  urun: {
    list: 'products', title: 'Ürünler', one: 'Ürün', code: 'sku', sub: 'Üretip sattığınız mallar. Ayak izi, "Ürün ayak izi" ekranında hesaplanır.',
    blank: { sku: '', name: '', unit: 'adet', massKg: 1, siteId: '', cn: '', production: {}, lines: [] },
    fields: [
      { key: 'sku', label: 'Ürün kodu', type: 'metin', required: true, guess: ['matnr', 'product', 'sku', 'material', 'malzeme', 'malzeme no', 'kod', 'stok kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['maktx', 'productdescription', 'materialname', 'name', 'urun adi', 'tanim', 'description', 'malzeme tanimi'] },
      { key: 'unit', label: 'Birim', type: 'birim', guess: ['meins', 'baseunit', 'unit', 'uom', 'temel olcu birimi'] }, { key: 'massKg', label: 'Birim kütlesi', type: 'sayi', suffix: 'kg', hint: 'Akıştaki emisyon ürünlere kütle oranında bölünür', guess: ['ntgew', 'netweight', 'net agirlik', 'mass', 'kutle'] }, { key: 'massUnit', label: 'Kütle birimi', type: 'metin', virtual: true, guess: ['gewei', 'weightunit', 'agirlik birimi'] },
      { key: 'siteId', label: 'Tesis', type: 'tesis', required: true, guess: ['werks', 'plant', 'uretim yeri'] }, { key: 'cn', label: 'CN kodu', type: 'metin', hint: 'CBAM için', guess: ['stawn', 'gtip', 'cn code', 'commodity code'] },
    ],
  },
  malzeme: {
    list: 'materials', title: 'Malzemeler', one: 'Malzeme', code: 'code', sub: 'Satın alınan hammadde, yardımcı malzeme, yakıt ve ambalaj. Her birine bir emisyon faktörü bağlanır.',
    blank: { code: '', name: '', unit: 'kg', factorId: '', perUnit: null, partnerId: '' },
    fields: [
      { key: 'code', label: 'Malzeme kodu', type: 'metin', required: true, guess: ['matnr', 'product', 'material', 'malzeme', 'malzeme no', 'kod', 'stok kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['maktx', 'productdescription', 'materialname', 'name', 'malzeme adi', 'tanim', 'description', 'malzeme tanimi'] },
      { key: 'unit', label: 'Birim', type: 'birim', required: true, guess: ['meins', 'baseunit', 'unit', 'uom', 'temel olcu birimi'] }, { key: 'factorId', label: 'Emisyon faktörü', type: 'faktor', guess: ['faktor', 'factor', 'faktor kodu', 'emisyon faktoru kodu', 'factor code'] },
      { key: 'perUnit', label: 'Birim dönüşümü', type: 'sayi', detail: true, guess: ['donusum'] }, { key: 'partnerId', label: 'Tedarikçi', type: 'tedarikci', guess: ['lifnr', 'satici', 'supplier', 'vendor'] },
    ],
  },
  sayac: {
    list: 'meters', title: 'Sayaçlar', one: 'Sayaç', code: 'tag', sub: "Etiket, MII'deki ya da Excel'deki etiketle birebir aynı olmalı.",
    blank: { tag: '', name: '', siteId: '', medium: '', unit: 'kWh' },
    fields: [
      { key: 'tag', label: 'Etiket', type: 'metin', required: true, guess: ['tag', 'tagname', 'sayac', 'sayac etiketi', 'meter', 'equnr'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name', 'sayac adi', 'tanim', 'description', 'eqktx'] },
      { key: 'siteId', label: 'Tesis', type: 'tesis', required: true, guess: ['werks', 'plant', 'uretim yeri', 'swerk'] }, { key: 'medium', label: 'Ölçülen', type: 'metin', hint: 'Doğal gaz, elektrik, basınçlı hava', guess: ['enerji', 'medium', 'enerji turu'] },
      { key: 'unit', label: 'Birim', type: 'birim', required: true, guess: ['unit', 'uom', 'meins', 'msehi'] },
    ],
  },
  ekipman: {
    list: 'assets', title: 'Ekipman', one: 'Ekipman', code: 'code', sub: "Fırın, pres, kompresör gibi iş merkezleri. Enerji akışında adım olarak seçilir.",
    blank: { code: '', name: '', siteId: '', kind: 'hat' },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['arbpl', 'workcenter', 'equnr', 'is yeri', 'is merkezi', 'work center', 'equipment', 'ekipman'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name', 'ktext', 'eqktx', 'workcentertext', 'equipmentname', 'ekipman adi', 'tanim', 'description'] },
      { key: 'siteId', label: 'Tesis', type: 'tesis', required: true, guess: ['werks', 'plant', 'uretim yeri', 'swerk'] }, { key: 'kind', label: 'Tür', type: 'tur', guess: ['type', 'kind'] },
    ],
  },
  tedarikci: {
    list: 'partners', title: 'Tedarikçiler', one: 'Tedarikçi', code: 'code', sub: 'Malzemelerin nereden geldiği. Karbon ayak izi değerlerini "Tedarikçi verisi" ekranından isteyip onaylarsınız.',
    blank: { code: '', name: '', country: '', contact: '' },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['lifnr', 'supplier', 'partner', 'vendor', 'satici', 'satici no'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['name1', 'suppliername', 'name', 'unvan', 'tedarikci', 'satici adi'] },
      { key: 'country', label: 'Ülke', type: 'metin', guess: ['land1', 'country'] }, { key: 'contact', label: 'İletişim', type: 'metin', guess: ['smtp_addr', 'email', 'e-posta', 'contact'] },
    ],
  },
  nakliyeci: {
    list: 'carriers', title: 'Nakliyeciler', one: 'Nakliyeci', code: 'code', sub: 'Sevkiyatları taşıyan lojistik firmaları.',
    blank: { code: '', name: '', country: '', contact: '' },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['tdlnr', 'carrier', 'nakliyeci', 'nakliyeci kodu', 'tasiyici'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['carriername', 'nakliyeci adi', 'tasiyici adi', 'name1', 'unvan'] },
      { key: 'country', label: 'Ülke', type: 'metin', guess: ['land1', 'country'] }, { key: 'contact', label: 'İletişim', type: 'metin', guess: ['smtp_addr', 'email', 'e-posta', 'contact'] },
    ],
  },
  guzergah: {
    list: 'routes', title: 'Güzergâhlar', one: 'Güzergâh', code: 'code', sub: 'Mesafe bir kez girilir, aynı yolu kullanan sevkiyatlarda kendiliğinden gelir. Sevkiyatta yazdığınız yeni güzergâh da buraya eklenir.',
    blank: { code: '', name: '', origin: '', destination: '', mode: 'kara', km: 0 }, auto: r => ({ name: `${String(r.origin ?? '').trim()} → ${String(r.destination ?? '').trim()}` }),
    fields: [
      { key: 'code', label: 'Güzergâh kodu', type: 'metin', required: true, guess: ['route', 'guzergah', 'guzergah no'] }, { key: 'origin', label: 'Nereden', type: 'metin', required: true, guess: ['cikis', 'cikis yeri', 'origin', 'departure', 'yukleme yeri'] }, { key: 'destination', label: 'Nereye', type: 'metin', required: true, guess: ['varis', 'varis yeri', 'destination', 'teslim yeri'] },
      { key: 'mode', label: 'Taşıma yolu', type: 'yol', guess: ['vsart', 'transportmode', 'tasima turu', 'tasima sekli', 'yol'] }, { key: 'km', label: 'Mesafe', type: 'sayi', suffix: 'km', required: true, guess: ['distz', 'distance', 'km', 'mesafe km'] },
    ],
  },
  plaka: {
    list: 'trucks', title: 'Araçlar', one: 'Araç', code: 'plate', sub: 'Plakalı araçlar. Sahiplik kapsamı belirler: öz mal ve kiralık Kapsam 1, nakliyeci Kapsam 3.',
    blank: { plate: '', name: '', own: '', siteId: '' }, auto: r => ({ plate: showPlate(r.plate), name: showPlate(r.plate) }),
    fields: [
      { key: 'plate', label: 'Plaka', type: 'metin', required: true, guess: ['plaka', 'plaka no', 'arac plakasi', 'license_num', 'licenseplate', 'license plate', 'kfz', 'traid'] }, { key: 'own', label: 'Sahiplik', type: 'sahip', required: true, guess: ['sahiplik', 'arac sahipligi', 'mulkiyet', 'ownership', 'owner', 'arac turu'] },
      { key: 'fuelBy', label: 'Yakıtı alan', type: 'alan', hint: 'Yalnızca nakliyecinin aracında sorulur. Boşsa nakliyeci alıyor sayılır', guess: ['yakiti alan', 'yakit alan', 'yakit kimin', 'yakit', 'fuelby', 'fuel by'] },
      { key: 'from', label: 'Başlangıç', type: 'gun', hint: 'Sahiplik değiştiyse yeni dönemin ilk günü', guess: ['baslangic', 'baslangic tarihi', 'begda', 'datab', 'gecerlilik baslangici', 'validfrom', 'from', 'start'] }, { key: 'to', label: 'Bitiş', type: 'gun', hint: 'Kira sözleşmesinin son günü', guess: ['bitis', 'bitis tarihi', 'endda', 'datbi', 'gecerlilik bitisi', 'validto', 'to', 'end'] },
      { key: 'vehicleId', label: 'Araç tipi', type: 'tip', guess: ['arac tipi', 'tip', 'vehicletype', 'vehicle type', 'fleet_cat'] }, { key: 'siteId', label: 'Tesis', type: 'tesis', hint: 'Yakıtı bu tesise yazılır', guess: ['werks', 'plant', 'uretim yeri', 'swerk'] }, { key: 'carrierId', label: 'Nakliyeci', type: 'nakliyeci', guess: ['tdlnr', 'carrier', 'nakliyeci kodu', 'lifnr'] },
    ],
  },
  yakit: {
    list: 'fuelLogs', title: 'Araç yakıtı', one: 'Yakıt kaydı', code: 'code', sub: 'Plakaların aylık yakıtı. Yakıt kartı, pompa ya da fatura listesi. Aynı plaka ve ayın satırları toplanır.',
    blank: { code: '', name: '', plate: '', period: '', fuelId: 'diesel-car', quantity: 0, km: null, source: 'elle' }, auto: r => ({ plate: showPlate(r.plate), code: fuelCode(r.plate, String(r.period), String(r.fuelId)), name: `${showPlate(r.plate)}, ${r.period}` }),
    fields: [
      { key: 'plate', label: 'Plaka', type: 'metin', required: true, guess: ['plaka', 'plaka no', 'arac plakasi', 'license_num', 'licenseplate', 'license plate', 'kfz'] }, { key: 'period', label: 'Ay', type: 'ay', required: true, guess: ['donem', 'tarih', 'alim tarihi', 'period', 'spmon', 'budat', 'date'] },
      { key: 'fuelId', label: 'Yakıt', type: 'yakit', required: true, guess: ['yakit turu', 'yakit cinsi', 'yakitturu', 'urun', 'fuel type', 'fueltype'] }, { key: 'quantity', label: 'Miktar', type: 'sayi', required: true, hint: 'Litre, elektrikte kWh', guess: ['litre', 'miktar', 'alinan yakit', 'menge', 'liters', 'quantity', 'erfmg'] }, { key: 'unit', label: 'Birim', type: 'metin', virtual: true, guess: ['birim', 'meins', 'unit'] },
      { key: 'km', label: 'O ay yapılan yol', type: 'sayi', suffix: 'km', nullable: true, hint: 'Litre ya da km yanlışını yakalamak için. Hesabı değiştirmez', guess: ['km', 'yapilan km', 'yol', 'mesafe', 'distance'] },
    ],
  },
  arac: {
    list: 'vehicles', title: 'Araç tipleri', one: 'Araç tipi', code: 'code', sub: 'Bir ton yükü bir kilometre taşımanın emisyonu. Hazır tipler DEFRA 2026 değerleridir; kendi ölçtüğünüz değeri yazabilir, yeni tip ekleyebilirsiniz.',
    blank: { code: '', name: '', mode: 'kara', burn: 0, upstream: null, source: '' },
    // Hazır tipin değeri değiştirilince kaynağı DEFRA olarak kalmasın
    auto: r => { const l = libraryVehicle(r.id); return l && r.source === l.source && (r.burn !== l.burn || r.upstream !== l.upstream) ? { source: 'Kuruluşun değeri' } : {} },
    fields: [
      { key: 'code', label: 'Kod', type: 'metin', required: true, guess: ['vehicletype', 'arac kodu', 'arac tipi kodu'] }, { key: 'name', label: 'Ad', type: 'metin', required: true, guess: ['arac tipi', 'arac adi', 'vehicletypename'] }, { key: 'mode', label: 'Taşıma yolu', type: 'yol', guess: ['tasima turu', 'transportmode'] },
      { key: 'burn', label: 'Yakılan yakıt', type: 'sayi', suffix: 'kg CO₂e / t.km', fine: true, hint: 'GRI toplamına giren değer', guess: ['kg co2e / t.km', 'ttw'] }, { key: 'upstream', label: 'Yakıtın üretimi', type: 'sayi', suffix: 'kg CO₂e / t.km', fine: true, nullable: true, hint: 'ISO 14083 sütununda kullanılır, bilmiyorsanız boş bırakın', guess: ['wtt'] },
      { key: 'source', label: 'Kaynak', type: 'metin', hint: 'Değerin geldiği belge ve yılı', guess: ['kaynak', 'source'] },
    ],
  },
}
export const KINDS = Object.keys(MASTER) as MasterKind[]
export const records = (s: AppState, k: MasterKind) => (k === 'arac' ? vehiclesOf(s) : s[MASTER[k].list]) as unknown as Rec[]
/** Hazır araç tipleri veride durmaz, yalnızca değiştirilenler ve eklenenler yazılır */
const store = (k: MasterKind, list: Rec[]) => k === 'arac' ? list.filter(r => libraryVehicle(r.id) !== r as unknown as Vehicle) : list
/** Menüde Taşıma bölümünde duran ana veriler */
export const FREIGHT_KINDS: MasterKind[] = ['guzergah', 'nakliyeci', 'arac']
/** Kendi listesi olan kayıtlar: Araçlar ve yakıt sayfası */
export const isFleet = (k?: string): k is 'plaka' | 'yakit' => k === 'plaka' || k === 'yakit'
export const isFreight = (k?: string) => FREIGHT_KINDS.includes(k as MasterKind) || isFleet(k)
/** Ana veri kayıtları sayfasındaki kayıt sayısı */
export const countRecords = (s: AppState) => KINDS.filter(k => !isFreight(k)).reduce((a, k) => a + s[MASTER[k].list].length, 0)
/** Kodun yanında eşlenmesi gereken sütunlar */
export const mustMap = (k: MasterKind) => k === 'yakit' ? ['plate', 'period', 'quantity'] : MASTER[k].fields.filter(f => f.required && f.type === 'metin').map(f => f.key)

/** SAP kodlarındaki baştaki sıfırlar Excel'de düşebilir. Sayaç etiketi ise okumalarla birebir karşılaştırılır. */
export const codeKey = (v: unknown) => { const t = fold(String(v ?? '')); return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t }
const keyOf = (k: MasterKind, v: unknown) => k === 'plaka' ? plateKey(v) : k === 'sayac' ? String(v ?? '').trim() : codeKey(v)
export const findByCode = (s: AppState, k: MasterKind, code: unknown) => { const c = keyOf(k, code); return c ? records(s, k).find(r => keyOf(k, r[MASTER[k].code]) === c) : undefined }

/* ---------- Malzeme → faktör ---------- */
/** Bir malzeme biriminin kaç faktör birimi ettiği */
export const materialRate = (m: Pick<Material, 'unit' | 'perUnit'>, f: Factor): number | null => convert(1, m.unit, f.unit) ?? (m.perUnit && m.perUnit > 0 ? m.perUnit : null)

export type Resolved = { factor: Factor; rate: number; unit: string; material?: Material; error?: undefined } | { error: string; unit?: string; material?: Material; factor?: undefined; rate?: undefined }
export function resolveMaterial(m: Material, factors: Map<string, Factor>): Resolved {
  const factor = factors.get(m.factorId)
  if (!factor) return { error: `${m.name}: malzemenin emisyon faktörü seçilmedi.`, unit: m.unit, material: m }
  const rate = materialRate(m, factor)
  return rate == null ? { error: `${m.name}: ${m.unit} birimi ${factor.unit} birimine çevrilemiyor, malzemeye birim dönüşümü girin.`, unit: m.unit, material: m } : { factor, rate, unit: m.unit, material: m }
}
export function resolveLine(s: Pick<AppState, 'materials'>, factors: Map<string, Factor>, l: StageLine): Resolved {
  if (l.materialId) {
    const m = s.materials.find(x => x.id === l.materialId)
    return m ? resolveMaterial(m, factors) : { error: `${l.name || 'Adsız satır'}: malzeme ana veride yok.` }
  }
  const factor = factors.get(l.factorId)
  return factor ? { factor, rate: 1, unit: factor.unit } : { error: `${l.name || 'Adsız satır'}: emisyon faktörü seçilmedi.` }
}
/** Eşlemede ve seçim listelerinde malzemeyi faktörden ayırır */
export const MAT = 'mat:'

/* ---------- Kullanım, kayıt, silme ---------- */
export function usage(s: AppState, k: MasterKind, r: Rec): string[] {
  const sent = (hit: (x: AppState['shipments'][0]) => boolean) => n(s.shipments.filter(hit).length, 'sevkiyat'), nodes = s.flows.flatMap(f => f.nodes), n = (c: number, t: string) => c ? [`${c} ${t}`] : []
  switch (k) {
    case 'tesis': return [...n(s.activities.filter(a => a.siteId === r.id).length, 'faaliyet kaydı'), ...n(s.products.filter(p => p.siteId === r.id).length, 'ürün'), ...n(s.flows.filter(f => f.siteId === r.id).length, 'akış'), ...n(s.meters.filter(m => m.siteId === r.id).length, 'sayaç'), ...n(s.assets.filter(a => a.siteId === r.id).length, 'ekipman'), ...sent(x => x.siteId === r.id), ...n(s.trucks.filter(x => x.siteId === r.id).length, 'araç'), ...(s.cbam.installationSiteId === r.id ? ['CBAM tesisi'] : [])]
    case 'urun': return [...n(nodes.filter(x => x.productIds?.includes(r.id)).length, 'üretim adımı'), ...n(s.cbam.goods.filter(g => g.productId === r.id).length, 'CBAM kaydı'), ...sent(x => x.productId === r.id)]
    case 'malzeme': return [...n(s.products.filter(p => p.lines.some(l => l.materialId === r.id)).length, 'ürün'), ...n(s.activities.filter(a => a.materialId === r.id).length, 'faaliyet kaydı'), ...n(s.connections.filter(c => Object.values(c.mapping?.values.factor ?? {}).includes(MAT + r.id) || c.mapping?.fixed.factor === MAT + r.id).length, 'bağlantı'), ...n(s.customFactors.filter(f => f.supplier?.materialId === r.id).length, 'tedarikçi değeri'), ...sent(x => x.materialId === r.id)]
    case 'sayac': return [...n(nodes.filter(x => x.kind === 'sayac' && x.tag === r.tag).length, 'akış adımı'), ...n(s.readings.filter(x => x.tag === r.tag).length, 'okuma')]
    case 'ekipman': return n(nodes.filter(x => x.assetId === r.id).length, 'akış adımı')
    case 'tedarikci': return [...n(s.materials.filter(m => m.partnerId === r.id).length, 'malzeme'), ...n(s.activities.filter(a => a.partnerId === r.id).length, 'faaliyet kaydı'), ...n(s.customFactors.filter(f => f.supplier?.partnerId === r.id).length, 'onaylı değer'), ...sent(x => x.partnerId === r.id)]
    case 'nakliyeci': return [...sent(x => x.legs.some(l => l.carrierId === r.id)), ...n(s.trucks.filter(x => x.carrierId === r.id).length, 'araç')]
    case 'guzergah': return sent(x => x.legs.some(l => l.routeId === r.id))
    case 'arac': return [...sent(x => x.legs.some(l => l.vehicleId === r.id)), ...n(s.trucks.filter(x => x.vehicleId === r.id).length, 'araç')]
    case 'plaka': { const p = plateKey(r.plate); return [...sent(x => x.legs.some(l => l.plate && plateKey(l.plate) === p)), ...n(s.fuelLogs.filter(x => plateKey(x.plate) === p).length, 'yakıt kaydı')] }
    case 'yakit': return []
  }
}

export function problem(s: AppState, k: MasterKind, r: Rec): string | null {
  const d = MASTER[k], miss = d.fields.find(f => f.required && !String(r[f.key] ?? '').trim())
  if (miss) return `${miss.label} boş olamaz.`
  if (k === 'guzergah' && !(Number(r.km) > 0)) return 'Mesafe sıfırdan büyük olmalı.'
  if (k === 'yakit' && !(Number(r.quantity) > 0)) return 'Miktar sıfırdan büyük olmalı.'
  if (k === 'plaka' && !plateKey(r.plate)) return 'Plaka okunamadı.'
  if (k === 'plaka' && r.from && r.to && String(r.to) < String(r.from)) return 'Bitiş, başlangıçtan önce olamaz.'
  const old = records(s, k).find(x => x.id === r.id)
  if (old && k === 'plaka' && plateKey(old.plate) !== plateKey(r.plate) && usage(s, k, old).length) return 'Yakıtı ya da seferi olan aracın plakası değişmez.'
  // Mesafe taşıma yoluna aittir; kullanılan güzergâhta değişirse sevkiyatın aracıyla çelişir
  if (old && (k === 'guzergah' || k === 'arac') && old.mode !== r.mode && usage(s, k, old).length) return 'Sevkiyatta kullanılan kaydın taşıma yolu değişmez.'
  if (old && k === 'ekipman' && old.kind !== r.kind && usage(s, k, old).length) return 'Akışta kullanılan ekipmanın türü değişmez.'
  if (old && k === 'sayac' && old.tag !== r.tag && usage(s, k, old).length) return 'Okuması ya da akışı olan sayacın etiketi değişmez.'
  const other = findByCode(s, k, { ...r, ...d.auto?.(r) }[d.code])
  if (other && other.id !== r.id && k === 'yakit') return 'Bu plakanın aynı ay ve yakıt için kaydı var. O kaydı düzeltin.'
  if (other && other.id !== r.id) return `"${String(r[d.code])}" kodu zaten kullanılıyor: ${String(other.name)}`
  return null
}

/** Kaydeder ve adı, birimi değişen kaydı kullanan akış adımlarını günceller. */
/** Yakıtı alan yalnızca nakliyecinin aracında anlamlıdır. Yeni başlangıçla değişen sahiplikte eski dönem saklanır. */
const truckOf = (r: Rec, old?: Rec): Rec => { const x = slim({ ...r, fuelBy: r.own === 'nakliyeci' ? r.fuelBy : undefined, carrierId: r.own === 'nakliyeci' ? r.carrierId : undefined }); return (old && (x as unknown as Truck).past === (old as unknown as Truck).past ? renew(old as unknown as Truck, x as unknown as Truck) : x) as unknown as Rec }
/** Yer adı değişen güzergâhta haritada seçilmiş eski konum kalmaz */
const settled = (k: MasterKind, r: Rec, old?: Rec): Rec => { if (k === 'plaka') return truckOf(r, old); if (k !== 'guzergah' || !old) return r; const x = { ...r }; if (old.origin !== r.origin) delete x.originAt; if (old.destination !== r.destination) delete x.destinationAt; return x }
export function saveRecord(s: AppState, k: MasterKind, given: Rec): AppState {
  const list = MASTER[k].list, old = records(s, k).find(x => x.id === given.id), r = settled(k, { ...given, ...MASTER[k].auto?.(given) }, old)
  const next = { ...s, [list]: store(k, old ? records(s, k).map(x => x.id === r.id ? r : x) : [...records(s, k), r]) } as AppState
  if (k !== 'sayac' && k !== 'ekipman') return next
  const hit = (n: AppState['flows'][0]['nodes'][0]) => k === 'sayac' ? n.kind === 'sayac' && n.tag === r.tag : n.assetId === r.id
  if (!next.flows.some(f => f.nodes.some(hit))) return next
  // Yeni kaydedilen sayaçta tuvaldeki ad korunur, yalnızca birim ana veriden gelir
  return { ...next, flows: next.flows.map(f => f.nodes.some(hit) ? { ...f, nodes: f.nodes.map(n => hit(n) ? { ...n, ...(k === 'ekipman' || old && old.name !== r.name ? { name: String(r.name) } : {}), ...(k === 'sayac' ? { unit: String(r.unit) } : {}) } : n) } : f) }
}
export const removeRecord = (s: AppState, k: MasterKind, id: string): AppState => ({ ...s, [MASTER[k].list]: store(k, records(s, k).filter(x => x.id !== id)) }) as AppState

/** Okumalarda ya da akışlarda geçen ama ana veride olmayan etiketler */
export function unregisteredMeters(s: AppState): Rec[] {
  const known = new Set(s.meters.map(m => m.tag)), out = new Map<string, Rec>()
  for (const f of s.flows) for (const n of f.nodes) if (n.kind === 'sayac' && n.tag && !known.has(n.tag) && !out.has(n.tag)) out.set(n.tag, { id: '', tag: n.tag, name: n.name || n.tag, siteId: f.siteId, medium: '', unit: n.unit ?? 'kWh', sure: true })
  for (const r of s.readings) if (!known.has(r.tag) && !out.has(r.tag)) out.set(r.tag, { id: '', tag: r.tag, name: r.tag, siteId: s.sites.length === 1 ? s.sites[0].id : '', medium: '', unit: '', sure: false })
  return [...out.values()]
}

/* ---------- Excel ---------- */
/** Aynı alanın birden çok dilde geldiği SAP metinleri için dil sırası (OData ve tablo yazımı) */
const LANGS = ['TR', 'T', 'EN', 'E']
/** İç içe OData alanlarını düz sütuna indirir: to_Description.results[] → to_Description.ProductDescription */
export function flatten(r: RawRow, prefix = '', out: RawRow = {}): RawRow {
  for (const [k, v] of Object.entries(r)) {
    if (k.startsWith('__') || k.includes('@')) continue
    if (v == null || typeof v !== 'object' || v instanceof Date) { out[prefix + k] = v; continue }
    const list = Array.isArray(v) ? v : Array.isArray((v as { results?: unknown }).results) ? (v as { results: unknown[] }).results : null
    if (!list) { flatten(v as RawRow, `${prefix}${k}.`, out); continue }
    const rows = list.filter((x): x is RawRow => !!x && typeof x === 'object')
    const lang = (x: RawRow) => { const i = LANGS.indexOf(String(x.Language ?? x.SPRAS ?? '').toUpperCase()); return i < 0 ? 9 : i }
    // Dili olmayan çoklu listede hangi satırın geçerli olduğu bilinemez
    if (rows.length === 1 || rows.length > 1 && ('Language' in rows[0] || 'SPRAS' in rows[0])) flatten([...rows].sort((a, b) => lang(a) - lang(b))[0], `${prefix}${k}.`, out)
  }
  return out
}

const BLANKS = ['', '-', 'yok']
export const cellOut = (s: AppState, factors: Map<string, Factor>, f: MasterField, r: Rec): string | number => {
  const v = r[f.key]
  if (v == null || v === '') return ''
  if (f.type === 'sayi') return v as number
  if (f.type === 'tesis') return s.sites.find(x => x.id === v)?.code ?? ''
  if (f.type === 'tedarikci') return s.partners.find(x => x.id === v)?.code ?? ''
  if (f.type === 'faktor') return factors.get(String(v))?.name ?? ''
  if (f.type === 'tur') return ASSET_KINDS[v as 'hat'] ?? ''
  if (f.type === 'yol') return MODES[v as 'kara'] ?? ''
  if (CHOICES[f.type]) return CHOICES[f.type]!.find(x => x.value === v)?.label ?? ''
  if (f.type === 'gun') return String(v).split('-').reverse().join('.')
  if (f.type === 'ay') return String(v).split('-').reverse().join('.')
  if (f.type === 'tip') return vehiclesOf(s).find(x => x.id === v)?.name ?? ''
  if (f.type === 'nakliyeci') return s.carriers.find(x => x.id === v)?.code ?? ''
  return String(v)
}
export function guessColumns(k: MasterKind, columns: string[]): Record<string, string> {
  const out: Record<string, string> = {}, used = new Set<string>(), cols = columns.map(c => [c, fold(c).split('.').at(-1)!] as const)
  const tests = [(f: MasterField, c: string) => fold(f.label) === c || fold(en(f.label)) === c, (f: MasterField, c: string) => f.guess.includes(c), (f: MasterField, c: string) => f.guess.some(g => g.length > 3 && c.includes(g))]
  for (const t of tests) for (const f of MASTER[k].fields) if (!out[f.key]) { const h = cols.find(([c, x]) => !used.has(c) && t(f, x)); if (h) { out[f.key] = h[0]; used.add(h[0]) } }
  return out
}
const STEM: Record<MasterKind, RegExp> = { tesis: /tesis|plant/, urun: /urun|product/, malzeme: /malzeme|material/, sayac: /sayac|meter/, ekipman: /ekipman|workcenter|equipment/, tedarikci: /tedarikci|supplier|vendor/, arac: /arac|vehicle/, nakliyeci: /nakliyeci|carrier|forwarder/, guzergah: /guzergah|route/, plaka: /plaka|filo|fleet|truck/, yakit: /yakit|fuel/ }
/** Gelen sütunlar hangi ana veriye benziyor? Önce adresin son parçasına, sonra dolan alan sayısına bakar. Eşitlikte tahmin etmez. */
export function guessKind(columns: string[], address = ''): MasterKind | undefined {
  const fit = KINDS.map(k => ({ k, g: guessColumns(k, columns) })).filter(({ k, g }) => mustMap(k).every(f => g[f]) && (k !== 'plaka' || g.own)).map(({ k, g }) => ({ k, n: Object.keys(g).length }))
  const last = fold(address.split('?')[0].split('/').filter(Boolean).at(-1) ?? ''), named = fit.filter(({ k }) => STEM[k].test(last))
  if (named.length === 1) return named[0].k
  const top = Math.max(...fit.map(x => x.n)), best = fit.filter(x => x.n === top)
  return best.length === 1 ? best[0].k : undefined
}
export interface MasterRow { row: number; status: 'yeni' | 'guncel' | 'ayni' | 'hata' | 'atla'; code: string; name: string; message?: string; rec?: Rec; old?: Rec; /** Karşılığı seçilmesi gereken kod */ word?: { field: string; text: string } }
export interface PlanOptions { source?: 'excel' | 'api'; fixed?: Record<string, string>; knownOnly?: boolean; dot?: boolean }
/** SAP servisleri sayıyı noktalı yazar: "2.700" 2,7 demektir, Excel'deki gibi belirsiz sayılmaz. */
export const dotted = (c?: Pick<Connection, 'type'>) => c?.type === 'odata' || c?.type === 'mii'
const indexBy = (list: Rec[], key: (r: Rec) => string) => { const m = new Map<string, Rec[]>(); for (const r of list) { const k = key(r); const o = m.get(k); if (o) o.push(r); else m.set(k, [r]) } return m }

/** Kod eşleşirse günceller, yoksa ekler. Boş hücre var olan değeri silmez, dosyada olmayan kayıt silinmez. */
export function planMaster(s: AppState, factors: Map<string, Factor>, k: MasterKind, rows: RawRow[], cols: Record<string, string>, opt: PlanOptions = {}): MasterRow[] {
  if (k === 'yakit') rows = fuelRows(rows, cols, opt)
  const d = MASTER[k], seen = new Map<string, string>(), fixed = Object.fromEntries(Object.entries(opt.fixed ?? {}).filter(([x]) => !x.startsWith('='))), fields = d.fields.filter(f => !f.virtual)
  const mine = indexBy(records(s, k), r => keyOf(k, r[d.code])), facs = indexBy([...factors.values()] as unknown as Rec[], f => fold(String(f.name))), facsEn = indexBy([...factors.values()] as unknown as Rec[], f => fold(en(String(f.name)))), facCodes = indexBy([...factors.values()].filter(f => f.code) as unknown as Rec[], f => codeKey(f.code))
  const refs = Object.fromEntries((['tesis', 'tedarikci', 'nakliyeci'] as const).map(t => [t, { code: indexBy(records(s, t), r => codeKey(r[MASTER[t].code])), name: indexBy(records(s, t), r => fold(String(r.name))), other: indexBy(records(s, t), r => fold(en(String(r.name)))) }]))
  const dec = Object.fromEntries(d.fields.filter(f => f.type === 'sayi' && cols[f.key]).map(f => [f.key, detectDecimal(rows.map(r => r[cols[f.key]])) ?? (opt.dot ? '.' : null)]))
  const plan = rows.map((raw, i): MasterRow => {
    const cell = (key: string) => cols[key] ? String(raw[cols[key]] ?? '').trim() : ''
    const base = { row: k === 'yakit' ? Number(raw[AT]) : i + 1, code: k === 'yakit' ? `${showPlate(cell('plate'))} ${cell('period')}`.trim() : cell(d.code), name: cell('name') || [cell('origin'), cell('destination')].filter(Boolean).join(' → ') }, bad = (message: string): MasterRow => ({ ...base, status: 'hata', message })
    if (raw[BAD]) return bad(String(raw[BAD]))
    if (!base.code) return bad(k === 'plaka' ? 'Plaka boş' : 'Kod boş')
    // Aynı plakanın farklı başlangıçlı satırları sahiplik dönemleridir
    const main = k === 'yakit' ? codeKey(raw[CODE]) : keyOf(k, base.code), id = k === 'plaka' ? `${main}|${cell('from')}` : main, print = JSON.stringify(d.fields.map(f => cell(f.key)))
    if (seen.has(id)) return seen.get(id) === print ? { ...base, status: 'atla', message: 'Aynı satır yineleniyor' } : bad('Aynı kod farklı bilgilerle ikinci kez geçiyor')
    seen.set(id, print)
    const old = mine.get(main)?.[0]
    if (!old && opt.knownOnly) return { ...base, status: 'atla', message: 'Programda kayıtlı değil' }
    const rec: Rec = old ? { ...old } : { ...structuredClone(d.blank), ...fixed, id: '' }
    // Kaynakta sütunu olan dönem bilgisi boş geliyorsa boştur, eski dönemin tarihi yeni döneme kalmaz
    if (k === 'plaka') for (const f of ['fuelBy', 'from', 'to']) if (cols[f]) delete rec[f]
    let mass = !!old
    for (const f of fields) {
      const t = cell(f.key)
      if (f.key === 'code' && k === 'yakit') continue
      if (f.key === d.code) { if (!old) rec[f.key] = ['malzeme', 'urun', 'tedarikci'].includes(k) && /^0+\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t; continue }
      if (BLANKS.includes(fold(t))) continue
      if (f.type === 'metin' || f.type === 'ay') rec[f.key] = t
      else if (CHOICES[f.type]) {
        const list = CHOICES[f.type]!, told = opt.fixed?.[wordKey(f.key, t)], hit = told ?? (list.find(x => x.value === t || [x.label, en(x.label)].some(l => fold(l) === fold(t))) ?? list.find(x => x.guess.test(fold(t))))?.value
        if (!hit) return { ...bad(`${f.label} tanınmadı: "${t}". Karşılığını seçin`), word: { field: f.key, text: t } }
        rec[f.key] = hit
      } else if (f.type === 'gun') { const v = raw[cols[f.key]], x = /^0{8}$|^9999/.test(t) ? '' : parseDay(typeof v === 'string' ? t : v); if (x == null) { if (/^(31[-./]12[-./]9999)/.test(t)) continue; return bad(`${f.label} okunamadı: "${t}"`) } if (x) rec[f.key] = x }
      else if (f.type === 'tip') { const x = guessVehicle(t, vehiclesOf(s)); if (!x) return bad(`Araç tipi tanınmadı: "${t}"`); rec[f.key] = x }
      else if (f.type === 'birim') {
        // SAP'nin tanınmayan birimleri (PAL, M2) malzeme ve üründe olduğu gibi kalır, dönüşümü kullanıcı girer
        const u = normUnit(t) ?? (k !== 'sayac' && /^[\p{L}\d²³]{1,6}$/u.test(t) ? t : null)
        if (!u) return bad(`Birim tanınmadı: "${t}"`)
        rec[f.key] = u
      } else if (f.type === 'sayi') {
        const v = raw[cols[f.key]], n = dec[f.key] === null && typeof v === 'string' && /[.,]/.test(v) ? NaN : parseNumber(v, dec[f.key] ?? 'auto')
        if (n == null) return bad(`${f.label} okunamadı: "${t}"`)
        if (Number.isNaN(n)) return bad(`${f.label}: "${t}" iki türlü okunabiliyor. Sütunu Excel'de sayı olarak biçimlendirin`)
        if (n < 0 || (f.key === 'share' && n > 100)) return bad(`${f.label} geçersiz: ${t}`)
        if (f.key !== 'massKg') { rec[f.key] = n; continue }
        // SAP'de 0, net ağırlığın girilmediği anlamına gelir
        if (n === 0) continue
        const mu = cell('massUnit'), kg = mu ? convert(n, mu, 'kg') : n
        if (kg == null) return bad(`Kütle birimi tanınmadı: "${mu}"`)
        rec.massKg = +kg.toPrecision(12); mass = true
      } else if (f.type === 'tur') { const x = fold(t); if (/altyapi|kazan|kompresor|sogutma|utility|infrastructure/.test(x)) rec[f.key] = 'altyapi'; else if (/uretim|hat|line|production/.test(x)) rec[f.key] = 'hat'; else return bad(`Tür "Üretim adımı" ya da "Altyapı" olmalı: "${t}"`) }
      else if (f.type === 'yol') { const x = fold(t), m = /deniz|gemi|sea|ship|vessel/.test(x) ? 'deniz' : /demir|tren|rail/.test(x) ? 'demir' : /hava|ucak|air/.test(x) ? 'hava' : /kara|kamyon|tir|road|truck/.test(x) ? 'kara' : null; if (!m) return bad(`Taşıma yolu tanınmadı: "${t}"`); rec[f.key] = m }
      else if (f.type === 'faktor') {
        // Aynı kod ya da ad birden çok pakette olabilir: önce kaydın şu anki faktörü, sonra en yeni yıl
        const h = facCodes.get(codeKey(t)) ?? facs.get(fold(t)) ?? facsEn.get(fold(t)) ?? [], top = Math.max(...h.map(x => Number(x.year))), last = h.filter(x => x.year === top), pick = h.find(x => x.id === rec[f.key]) ?? (last.length === 1 && (h.length === 1 || facCodes.has(codeKey(t))) ? last[0] : undefined)
        if (!pick) return bad(h.length ? `"${t}" adında birden çok faktör var, faktör kodunu yazın` : `Emisyon faktörü bulunamadı: "${t}"`)
        rec[f.key] = pick.id
      }
      else { const x = refs[f.type as 'tesis'], byName = x.name.get(fold(t)) ?? x.other.get(fold(t)), h = x.code.get(codeKey(t))?.[0] ?? (byName?.length === 1 ? byName[0] : undefined); if (!h) return bad(`${f.label} ana veride yok: "${t}"`); rec[f.key] = h.id }
    }
    if (k === 'urun' && !mass) { const kg = convert(1, String(rec.unit), 'kg'); if (kg == null) return bad('Birim kütlesi (kg) gerekli'); rec.massKg = kg }
    if ('siteId' in rec && !rec.siteId && s.sites.length === 1) rec.siteId = s.sites[0].id
    const miss = fields.find(f => f.required && !String(rec[f.key] ?? '').trim())
    if (miss) return bad(`${miss.label} boş olamaz.`)
    if (k === 'guzergah' && !(Number(rec.km) > 0)) return bad('Mesafe boş ya da sıfır')
    if (old && (k === 'guzergah' || k === 'arac') && old.mode !== rec.mode && usage(s, k, old).length) return bad('Sevkiyatta kullanılan kaydın taşıma yolu değişmez.')
    if (k === 'plaka' && rec.from && rec.to && String(rec.to) < String(rec.from)) return bad('Bitiş başlangıçtan önce')
    if (k === 'yakit') rec.source = opt.source ?? 'excel'
    Object.assign(rec, d.auto?.(rec))
    if (old && k === 'ekipman' && old.kind !== rec.kind && usage(s, k, old).length) return bad('Akışta kullanılan ekipmanın türü değişmez.')
    return { ...base, name: String(rec.name), rec, old, status: !old ? 'yeni' : fields.every(f => (old[f.key] ?? '') === (rec[f.key] ?? '')) ? 'ayni' : 'guncel' }
  })
  return k === 'plaka' ? terms(plan) : plan
}
/** Aynı plakanın birden çok satırı sahiplik dönemleridir: en yenisi aracın bugünkü hâli, ötekiler geçmişidir */
function terms(plan: MasterRow[]): MasterRow[] {
  const day = (r: Rec) => String(r.from ?? ''), groups = new Map<string, MasterRow[]>()
  for (const p of plan) if (p.rec) { const key = plateKey(p.rec.plate), g = groups.get(key); if (g) g.push(p); else groups.set(key, [p]) }
  const out = new Map<MasterRow, MasterRow>()
  for (const g of groups.values()) {
    if (g.length === 1) { const p = g[0], rec = truckOf(p.rec!, p.old); out.set(p, { ...p, rec }); continue }
    const sorted = [...g].sort((a, b) => day(b.rec!).localeCompare(day(a.rec!))), [top, ...rest] = sorted, last = (i: number) => { const d = day(sorted[i].rec!); return d ? new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10) : undefined }
    const past = rest.map(({ rec: r }, i): Term => { const end = last(i), to = r!.to as string | undefined; return slim({ own: r!.own, fuelBy: r!.own === 'nakliyeci' ? r!.fuelBy : undefined, from: r!.from, to: to && (!end || to < end) ? to : end }) as unknown as Term })
    const rec: Rec = { ...truckOf({ ...top.rec!, past: undefined }), past }, same = top.status === 'ayni' && JSON.stringify(top.old!.past ?? []) === JSON.stringify(past)
    out.set(top, { ...top, rec, status: !top.old ? 'yeni' : same ? 'ayni' : 'guncel' })
    for (const p of rest) out.set(p, { ...p, rec: undefined, old: undefined, status: 'atla', message: 'Önceki sahiplik dönemi olarak kaydedilir' })
  }
  return plan.map(p => out.get(p) ?? p)
}
const AT = '__satir', CODE = '__kod', BAD = '__hata'
/** Yakıt listesinin satırları plaka, ay ve yakıta göre toplanır: kart dökümünde her alım ayrı satırdır */
function fuelRows(rows: RawRow[], cols: Record<string, string>, opt: PlanOptions): RawRow[] {
  const cell = (r: RawRow, k: string) => cols[k] ? String(r[cols[k]] ?? '').trim() : '', out: RawRow[] = [], groups = new Map<string, { row: RawRow; kms: number[] }>()
  const dec = Object.fromEntries(['quantity', 'km'].filter(k => cols[k]).map(k => [k, opt.dot ? '.' : detectDecimal(rows.map(r => r[cols[k]]))]))
  const read = (r: RawRow, k: string, label: string) => { const v = r[cols[k]]; if (!cols[k] || BLANKS.includes(fold(String(v ?? '')))) return null; const n = dec[k] === null && typeof v === 'string' && /[.,]/.test(v) ? undefined : parseNumber(v, dec[k] ?? 'auto'); if (n == null) throw `${label} okunamadı: "${v}"`; return n }
  rows.forEach((r, i) => {
    const base: RawRow = { ...r, [AT]: i + 1 }, plate = cell(r, 'plate')
    try {
      if (!plateKey(plate)) { if (Object.values(cols).some(c => String(r[c] ?? '').trim())) throw 'Plaka boş'; return }
      const v = r[cols.period], day = v instanceof Date ? null : parsePeriod(v), period = day ?? parseDay(v)?.slice(0, 7); if (!period) throw `Ay okunamadı: "${cell(r, 'period')}"`
      const raw = read(r, 'quantity', 'Miktar'), unit = cell(r, 'unit'), q = raw == null ? null : unit && normUnit(unit) !== 'kWh' ? convert(raw, unit, 'L') : raw; if (raw == null) throw 'Miktar boş'; if (q == null) throw `Birim tanınmadı: "${unit}"`
      const km = read(r, 'km', 'Yol'), word = cell(r, 'fuelId'), list = CHOICES.yakit!, fuel = opt.fixed?.[wordKey('fuelId', word)] ?? list.find(x => x.value === word || x.guess.test(fold(word)))?.value ?? (word || opt.fixed?.fuelId || 'diesel-car')
      const code = fuelCode(plate, period, fuel), g = groups.get(code)
      if (g) { g.row[cols.quantity] = Number(g.row[cols.quantity]) + q; if (km != null) g.kms.push(km); return }
      const row: RawRow = { ...base, [cols.period]: period, [cols.quantity]: q, [CODE]: code }; groups.set(code, { row, kms: km == null ? [] : [km] }); out.push(row)
    } catch (e) { if (typeof e !== 'string') throw e; out.push({ ...base, [BAD]: e }) }
  })
  for (const g of groups.values()) {
    g.row[cols.quantity] = +Number(g.row[cols.quantity]).toPrecision(12)
    // Ayın yolu her alım satırında yinelenmiş olabilir
    if (cols.km) g.row[cols.km] = !g.kms.length ? '' : g.kms.every(x => x === g.kms[0]) ? g.kms[0] : g.kms.reduce((a, x) => a + x, 0)
    if (!(Number(g.row[cols.quantity]) > 0)) g.row[BAD] = 'Miktar sıfır ya da eksi'
  }
  return out
}
export const writes = (plan: MasterRow[]) => plan.filter(p => p.status === 'yeni' || p.status === 'guncel')
export function applyMaster(s: AppState, k: MasterKind, plan: MasterRow[], uid: () => string): AppState {
  const w = writes(plan)
  // Ekipman ve sayaç değişikliği akışlara da yansır
  if (k === 'sayac' || k === 'ekipman') return w.reduce((a, p) => saveRecord(a, k, { ...p.rec!, id: p.rec!.id || uid() }), s)
  const upd = new Map(w.filter(p => p.rec!.id).map(p => [p.rec!.id, p.rec!]))
  return { ...s, [MASTER[k].list]: store(k, [...records(s, k).map(r => { const u = upd.get(r.id); return u ? settled(k, u, r) : r }), ...w.filter(p => !p.rec!.id).map(p => ({ ...p.rec!, id: uid() }))]) } as AppState
}

/* ---------- SAP'den otomatik çekme ---------- */
/** Kullanılan kayıtta değişince geçmiş ya da güncel hesabı değiştiren alanlar */
const CALC = ['unit', 'massKg', 'siteId', 'share', 'factorId', 'perUnit', 'km', 'burn', 'mode']
export function describeMaster(plan: MasterRow[]): string {
  const c = (x: MasterRow['status']) => plan.filter(p => p.status === x).length, bad = plan.find(p => p.status === 'hata')
  const parts = [[c('yeni'), 'yeni kayıt'], [c('guncel'), 'güncellendi']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`)
  return (parts.join(', ') || 'Değişiklik yok') + (bad ? `. ${c('hata')} satır alınamadı: ${bad.message}` : '')
}
/** Tüketim verisinden farklı olarak hatalı satır diğerlerini bekletmez; kayıtlar birbirinden bağımsızdır. */
export function decideMaster(s: AppState, conn: Connection, rows: RawRow[], factors: Map<string, Factor>): { hold: string } | { plan: MasterRow[] } {
  const k = conn.master!, cols = conn.masterCols
  if (!cols) return { hold: 'Sütunlar henüz eşlenmedi' }
  const limit = rowLimitHit(conn, rows.length)
  if (limit) return { hold: `Yanıt ${limit} satırlık sınıra dayandı, liste eksik olabilir. Parametrelere daha büyük bir RowCount ekleyin` }
  const have = new Set(rows.flatMap(r => Object.keys(r))), gone = Object.values(cols).filter(c => !have.has(c))
  if (gone.length) return { hold: `Beklenen sütun gelmedi: ${gone.join(', ')}` }
  const plan = planMaster(s, factors, k, rows, cols, { source: 'api', fixed: conn.masterFixed, knownOnly: conn.masterKnown, dot: dotted(conn) }), w = writes(plan)
  if (plan.length && plan.every(p => p.status === 'hata')) return { hold: `Hiçbir satır alınamadı. ${plan[0].message}` }
  for (const p of w) {
    const f = p.old && MASTER[k].fields.find(f => CALC.includes(f.key) && (p.old![f.key] ?? '') !== (p.rec![f.key] ?? ''))
    if (f && (k === 'urun' || usage(s, k, p.old!).length)) return { hold: `${p.code} ${p.name}: ${f.label.toLocaleLowerCase('tr')} ${cellOut(s, factors, f, p.old!) || 'boş'} yerine ${cellOut(s, factors, f, p.rec!)} oldu, hesapları değiştirir` }
  }
  const odd = k === 'plaka' ? w.find(p => p.old && p.old.own !== p.rec!.own && p.rec!.past === p.old.past && usage(s, k, p.old).length) : undefined
  if (odd) return { hold: `${odd.code}: sahiplik ${OWNERS[odd.old!.own as 'ozmal']} yerine ${OWNERS[odd.rec!.own as 'ozmal']} oldu ve başlangıç tarihi yok. Geçmiş ayların kapsamı da değişir` }
  const jump = k === 'yakit' ? w.find(p => p.old && Math.abs(Number(p.rec!.quantity) / Number(p.old.quantity) - 1) > .5 && String(p.rec!.period) < new Date().toISOString().slice(0, 7)) : undefined
  if (jump) return { hold: `${jump.name}: miktar ${jump.old!.quantity} yerine ${jump.rec!.quantity} oldu` }
  if (conn.schedule?.approve && w.length) return { hold: `${w.length} kayıt onayınızı bekliyor` }
  return { plan }
}
/** S/4HANA'nın standart servisleri. Alan adları sürüme göre değişebilir. */
export const S4_PATH: Partial<Record<MasterKind, string>> = {
  malzeme: "/sap/opu/odata/sap/API_PRODUCT_SRV/A_Product?$select=Product,BaseUnit,to_Description&$expand=to_Description&$filter=ProductType eq 'ROH' or ProductType eq 'VERP'&$inlinecount=allpages",
  urun: "/sap/opu/odata/sap/API_PRODUCT_SRV/A_Product?$select=Product,BaseUnit,NetWeight,WeightUnit,to_Description&$expand=to_Description&$filter=ProductType eq 'FERT'&$inlinecount=allpages",
  tedarikci: '/sap/opu/odata/sap/API_BUSINESS_PARTNER/A_Supplier?$select=Supplier,SupplierName&$inlinecount=allpages',
}
