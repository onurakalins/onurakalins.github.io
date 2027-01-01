export type Scope = 1 | 2 | 3
export type GwpSet = 'AR6' | 'AR5'

/** Yakıt faktörü: kütle/hacim birimini NCV ile enerjiye, enerjiyi gaz bazında emisyona çevirir. */
export interface FuelBasis {
  kind: 'fuel'
  /** GJ / birim (net kalorifik değer) */
  ncv: number
  /** kg CO2 / GJ (kg/TJ değil) */
  co2: number
  /** g CH4 / GJ = kg / TJ */
  ch4: number
  /** g N2O / GJ = kg / TJ */
  n2o: number
  /** Yakıt biyokütle ise CO2 kapsam toplamına girmez, ayrı raporlanır */
  biogenic?: boolean
}
/** Doğrudan kg CO2e / birim */
export interface DirectBasis { kind: 'direct'; co2e: number; gj?: number; gas?: GasKey }
/** Kaçak gaz: kg gaz / birim × GWP */
export interface GasBasis { kind: 'gas'; mix: Partial<Record<string, number>> }

export type GasKey = 'CO2' | 'CH4' | 'N2O' | 'HFC' | 'PFC' | 'SF6' | 'NF3' | 'CO2e'
export type Basis = FuelBasis | DirectBasis | GasBasis
export type Verification = 'standart' | 'veritabani' | 'ikincil' | 'kullanici' | 'paket' | 'tedarikci'

/** Onaylanmış tedarikçi değerinin dayanağı. Değer değişmez; yeni belge yeni faktör olur, eski dönemler eskisini korur. */
export interface SupplierProof {
  materialId: string; partnerId: string
  /** Geçerli olduğu ilk ve son ay, YYYY-MM. to boşsa kaldırılana kadar geçerli */
  from: string; to?: string
  /** beyan: tedarikçinin verdiği değer, hesap: üretim verisinden programın hesabı */
  method: 'beyan' | 'hesap'
  boundary: 'kapi' | 'kismi'
  /** Fabrikamıza nakliye değerin içinde mi; boşsa bilinmiyor */
  transport?: boolean
  docType: string; docNo: string; verifier?: string
  country?: string; installation?: string; cn?: string
  /** CBAM gömülü emisyonları, t CO2e / t. Karbon ayak izinin yerine geçmez */
  seeDirect?: number; seeIndirect?: number
  /** Üretim verisinden hesaplandıysa kalemleri */
  calc?: string
  file?: string
  approvedAt: string
}

export interface Factor {
  id: string
  name: string
  group: string
  scope: Scope
  /** Kapsam 3 kategorisi 1..15 */
  s3cat?: number
  unit: string
  basis: Basis
  source: string
  year: number
  verification: Verification
  energy?: 'fuel' | 'electricity' | 'heat'
  /** İçe aktarmada otomatik eşleme için */
  aliases?: string[]
  /** Dışarıdan yüklenen paketten geldiyse */
  packId?: string
  /** Paketteki faktör kodu */
  code?: string
  /** Doluysa bir malzemenin tek tedarikçiye ait onaylı değeridir */
  supplier?: SupplierProof
}
/** Dışarıdan yüklenen faktör listesi. Faktörleri customFactors içinde packId ile durur. */
export interface FactorPack { id: string; name: string; source: string; year: number; version: string; file: string; at: string }

export interface Site {
  id: string; code: string; name: string; city: string; country: string
  address?: string; unlocode?: string; lat?: string; lon?: string
  /** Konsolidasyon payı % */
  share: number
}

/* ---------- Ana veri ---------- */
export interface Partner { id: string; code: string; name: string; country: string; contact?: string }
export interface Material {
  id: string; code: string; name: string
  /** SAP temel ölçü birimi */
  unit: string
  /** Boşsa henüz seçilmedi */
  factorId: string
  /** Birimler çevrilemiyorsa: 1 malzeme birimi = kaç faktör birimi */
  perUnit: number | null
  partnerId?: string
}
export interface Meter { id: string; tag: string; name: string; siteId: string; medium?: string; unit: string }
export interface Asset { id: string; code: string; name: string; siteId: string; kind: 'altyapi' | 'hat' }

/* ---------- Taşıma ---------- */
export type Mode = 'kara' | 'deniz' | 'demir' | 'hava'
export interface Vehicle {
  id: string; code: string; name: string; mode: Mode
  /** Aracın yaktığı yakıt, kg CO2e / t.km */
  burn: number
  /** O yakıtın üretimi ve dağıtımı, kg CO2e / t.km; bilinmiyorsa null */
  upstream: number | null
  source: string
}
export interface Carrier { id: string; code: string; name: string; country: string; contact?: string }
export interface Route { id: string; code: string; name: string; origin: string; destination: string; mode: Mode; km: number; /** Haritada elle düzeltilen konum, [boylam, enlem]. Boşsa yer adından bulunur */ originAt?: [number, number]; destinationAt?: [number, number] }
/** Aracı kimin işlettiği. Kapsamı bu belirler: öz mal ve kiralık Kapsam 1, nakliyeci Kapsam 3 */
export type Ownership = 'ozmal' | 'kiralik' | 'nakliyeci'
/** Sahipliğin geçerli olduğu dönem; tarihler YYYY-MM-DD, boşsa sınırsız */
export interface Term { own: Ownership; /** Nakliyecinin aracında mazotu kim alıyor; boşsa nakliyeci */ fuelBy?: 'biz' | 'nakliyeci'; from?: string; to?: string }
/** Plakalı araç. Araç tipinden (Vehicle) farklıdır */
export interface Truck extends Term {
  id: string; plate: string
  /** Listelerde görünen ad, plakanın okunaklı yazımı */
  name: string
  vehicleId?: string; siteId?: string; carrierId?: string
  /** Sahipliği değişen aracın önceki dönemleri, yeniden eskiye */
  past?: Term[]
}
/** Bir plakanın bir ayda aldığı yakıt */
export interface FuelLog {
  id: string
  /** Plaka, ay ve yakıttan üretilir; aynı satır yeniden gelince güncellenir */
  code: string; name: string
  plate: string
  /** YYYY-MM */
  period: string
  fuelId: string; quantity: number; km?: number | null
  source: DataSource
}
/** Sevkiyatın bir ayağı. Emisyon sırasıyla harcanan yakıttan, nakliyecinin değerinden, araç tipinin ortalamasından bulunur. */
export interface Leg {
  id: string; routeId: string; vehicleId: string
  /** Güzergâh kaydındakinden farklıysa gerçek mesafe */
  km?: number
  carrierId?: string
  /** Kendi aracımız: yakıtı Kapsam 1'de sayıldığı için toplama yeniden girmez */
  own?: boolean
  fuelId?: string
  /** Bu sevkiyat için harcanan miktar, FUELS içindeki birimle */
  fuel?: number
  /** Nakliyecinin verdiği değer, kg CO2e */
  carrierKg?: number
  /** Nakliyecinin değerinde yakıtın üretimi de var */
  carrierFull?: boolean
  /** Aracın plakası. Araç listesinde varsa sahiplik oradan gelir */
  plate?: string
  /** Seferin numarası (SAP nakliye no) */
  trip?: string
}
export type Direction = 'gelen' | 'giden' | 'tesisler'
export interface Shipment {
  id: string; no: string
  /** YYYY-MM-DD */
  date: string
  direction: Direction
  siteId: string
  partnerId?: string
  /** Müşteri ya da ana veride olmayan karşı taraf */
  party?: string
  materialId?: string; productId?: string
  tons: number
  /** Giden sevkiyatta navlunu müşteri ödüyorsa; boşsa biz ödüyoruz */
  payer?: 'musteri'
  source: DataSource
  note?: string
  /** Getiren bağlantı. Yalnızca o bağlantı günceller */
  conn?: string
  legs: Leg[]
}

export type DataSource = 'elle' | 'excel' | 'api'
export interface Activity {
  id: string
  siteId: string
  /** YYYY-MM */
  period: string
  factorId: string
  /** Aktarım malzeme koduyla eşlendiyse */
  materialId?: string
  /** Malzemenin alındığı tedarikçi */
  partnerId?: string
  quantity: number
  source: DataSource
  ref?: string
  note?: string
  /** Piyasa bazlı elektrik faktörü (kg CO2e/birim); boşsa şebeke faktörü */
  marketFactor?: number | null
  batchId?: string
  /** Kaydı getiren bağlantı; yalnızca o bağlantı günceller */
  conn?: string
  /** Ay bitmeden alındı, sonraki çekmede değişmesi beklenir */
  partial?: boolean
}

export interface Company {
  name: string; sector: string; address: string; country: string; contact: string
  consolidation: 'operasyonel' | 'finansal' | 'sermaye'
  gwp: GwpSet
  year: number
  baseYear: number
  /** Temel yıl için elle girilen toplam (t CO2e); veri yoksa kullanılır */
  baseline: { s1: number; s2: number; s3: number } | null
  baseYearReason: string
  target: { year: number; s12pct: number; s3pct: number } | null
  revenueMTRY: number
  employees: number
}

export type StageKey = 'hammadde' | 'tasima' | 'uretim' | 'dagitim' | 'kullanim' | 'omursonu'
export interface StageLine {
  id: string; stage: StageKey; name: string
  /** Bir birim ürün için miktar; malzeme seçiliyse malzemenin biriminde */
  qty: number
  factorId: string
  /** Seçiliyse faktör malzemeden gelir */
  materialId?: string
}
export interface Product {
  id: string; sku: string; name: string
  unit: string
  /** Bir birimin kütlesi, kg */
  massKg: number
  siteId: string
  cn?: string
  /** Yıllık üretim (birim) */
  production: Record<string, number>
  flowId?: string
  lines: StageLine[]
}

/* ---------- Enerji akışı ---------- */
export type NodeKind = 'kaynak' | 'sayac' | 'altyapi' | 'hat'
export interface FlowNode {
  id: string; kind: NodeKind; name: string; x: number; y: number
  icon?: string
  /** Ana verideki ekipman (altyapı ve üretim adımı) */
  assetId?: string
  /* kaynak */
  factorId?: string
  qtyMode?: 'elle' | 'faaliyet'
  quantity?: number
  /** Elle girilen toplam emisyon (kg CO2e); verilirse faktör yerine geçer */
  manualKg?: number | null
  /* sayaç */
  tag?: string
  reading?: number | null
  readingMode?: 'elle' | 'okuma'
  unit?: string
  /* altyapı */
  outputTotal?: number | null
  /* hat */
  productIds?: string[]
}
export interface FlowEdge { id: string; from: string; to: string }
export interface Flow {
  id: string; name: string; siteId: string; year: number
  nodes: FlowNode[]; edges: FlowEdge[]
}
export interface MeterReading { id: string; tag: string; period: string; value: number; source: DataSource; batchId?: string; conn?: string; partial?: boolean }

/* ---------- CBAM ---------- */
export type CbamSector = 'demir-celik' | 'aluminyum' | 'cimento' | 'gubre' | 'hidrojen'
export interface Precursor {
  id: string; name: string; cn: string; country: string
  /** t girdi / t ürün */
  ratio: number
  seeDirect: number; seeIndirect: number
  basis: 'gercek' | 'varsayilan'
  installation?: string
  /** AB'ye giden İngilizce raporda kullanılır */
  nameEn?: string
}
export interface CbamGood {
  id: string; productId: string; cn: string; sector: CbamSector; route: string
  /** AB'ye ihraç edilen miktar, t */
  exportedT: number
  precursors: Precursor[]
  defaultValue: number | null
  benchmark: number | null
  carbonPricePaid: number
  /** AB'ye giden İngilizce raporda kullanılır */
  nameEn?: string; routeEn?: string
}
export interface CbamState {
  operator: string; regNo: string; installationSiteId: string
  registryId: string; verifier: string
  certPrice: number
  /** CBAM için şebeke faktörü, kg CO2/MWh; boşsa kütüphanedeki elektrik faktörü */
  gridFactor: number | null
  goods: CbamGood[]
}

/* ---------- Bağlantılar ---------- */
export type ImportTarget = 'faaliyet' | 'okuma' | 'uretim'
export interface Mapping {
  target: ImportTarget
  /** hedef alan -> kaynak sütun */
  fields: Record<string, string>
  /** kaynak değer -> factorId ya da mat:malzemeId / siteId / productId / partnerId */
  values: { factor: Record<string, string>; site: Record<string, string>; product: Record<string, string>; partner?: Record<string, string> }
  /** sütun yoksa sabit değerler */
  fixed: Record<string, string>
  decimal: 'auto' | ',' | '.'
}
export type MasterKind = 'tesis' | 'urun' | 'malzeme' | 'sayac' | 'ekipman' | 'tedarikci' | 'arac' | 'nakliyeci' | 'guzergah' | 'plaka' | 'yakit'
export interface Schedule {
  every: 'saat' | 'gun' | 'hafta' | 'ay'
  /** SS:DD */
  at: string
  /** hafta: 1 (pazartesi) - 7, ay: 1 - 28 */
  day: number
  /** Kaç ay geriye bakılacağı */
  months: number
  /** İçinde bulunulan bitmemiş ay da alınsın */
  current: boolean
  /** Her değişiklik gelen kutusunda onay beklesin */
  approve: boolean
  since: string
  /** Veri Supabase'deyken yalnızca takvimi kuran bilgisayar çeker; aynı kayıt iki kez eklenmesin */
  pc?: string
}
export type ShipField = 'no' | 'date' | 'direction' | 'site' | 'toSite' | 'party' | 'item' | 'weight' | 'unit' | 'origin' | 'destination' | 'route' | 'vehicle' | 'km' | 'carrier' | 'own' | 'payer' | 'fuelType' | 'fuel' | 'carrierKg' | 'note' | 'plate' | 'trip'
/** Güzergâh kodunun nereden nereye gittiği; ana veride yoksa eşleme ekranında girilir */
export interface RouteInfo { origin?: string; destination?: string; km?: number; mode?: Mode }
export interface ShipMap { cols: Partial<Record<ShipField, string>>; fixed: { direction?: Direction; site?: string; unit?: string; vehicle?: string }; vehicles: Record<string, string>; km: Record<string, number>; routes?: Record<string, RouteInfo> }
export type RunLevel = 'ok' | 'bekliyor' | 'hata'
export interface Connection {
  id: string; name: string
  type: 'mii' | 'odata' | 'rest' | 'webhook'
  url: string
  /** MII */
  queryTemplate?: string
  params?: string
  auth: 'none' | 'basic' | 'bearer'
  username?: string
  rowPath?: string
  mapping?: Mapping
  /** Doluysa bağlantı tüketim değil ana veri getirir */
  master?: MasterKind
  /** ana veri alanı -> kaynak sütun */
  masterCols?: Record<string, string>
  /** Kaynakta sütunu olmayan alanın yeni kayıtlardaki değeri */
  masterFixed?: Record<string, string>
  /** Yalnızca programda kayıtlı kodlar güncellensin */
  masterKnown?: boolean
  /** Bağlantı sevkiyat getirir */
  ships?: true
  shipMap?: ShipMap
  lastRun?: string
  lastStatus?: string
  lastLevel?: RunLevel
  schedule?: Schedule
  /** Son tamamlanan otomatik çekme */
  lastAuto?: string
  /** Hesap kilitlenmesin diye durdurulma nedeni */
  paused?: string
  log?: { at: string; auto: boolean; level: RunLevel; text: string }[]
}
export interface ImportBatch { id: string; at: string; name: string; source: DataSource; target: ImportTarget; rows: number; skipped: number }

export interface AppState {
  schema: 1
  demo: boolean
  /** Verinin Supabase'deki şirket kimliği. Verinin içinde durur: başka bir veri açılınca eski şirketin satırlarına yazılmaz */
  sirket?: string
  company: Company
  sites: Site[]
  materials: Material[]
  meters: Meter[]
  assets: Asset[]
  partners: Partner[]
  customFactors: Factor[]
  packs: FactorPack[]
  factorOverrides: Record<string, Partial<Factor>>
  activities: Activity[]
  products: Product[]
  flows: Flow[]
  readings: MeterReading[]
  /** Yalnızca kuruluşun eklediği ya da değiştirdiği araç tipleri; hazır olanlar src/data/araclar.ts içindedir */
  vehicles: Vehicle[]
  carriers: Carrier[]
  trucks: Truck[]
  fuelLogs: FuelLog[]
  routes: Route[]
  shipments: Shipment[]
  cbam: CbamState
  connections: Connection[]
  mappings: { id: string; name: string; columns: string[]; mapping: Mapping }[]
  batches: ImportBatch[]
  gri: { edition: '2025' | '2016'; notes: Record<string, string> }
}
