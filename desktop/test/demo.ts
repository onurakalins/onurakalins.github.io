// Testlerin sabit örnek verisi. Programdaki örnek şirket src/data/ornek.ts dosyasındadır.
import { emptyState } from '../src/data/bos'
import type { Activity, AppState, Flow, MeterReading } from '../src/engine/types'

export { emptyState }
const e = (from: string, to: string) => ({ id: `${from}>${to}`, from, to })
export const extrusionFlow = (year: number, siteId: string): Flow => ({
  id: 'flow-ekstruzyon', name: 'Ekstrüzyon hattı enerji akışı', siteId, year,
  nodes: [
    { id: 'n-gaz', kind: 'kaynak', name: 'Doğal gaz', icon: 'gaz', x: 0, y: 60, factorId: 'ng-m3', qtyMode: 'faaliyet' },
    { id: 'n-el', kind: 'kaynak', name: 'Elektrik', icon: 'elektrik', x: 0, y: 440, factorId: 'el-dist', qtyMode: 'faaliyet' },
    { id: 'n-g1', kind: 'sayac', name: 'Biyet fırını gaz', tag: 'NG-FRN-01', x: 220, y: 0, readingMode: 'okuma', unit: 'm³' },
    { id: 'n-g2', kind: 'sayac', name: 'Yaşlandırma gaz', tag: 'NG-YSL-01', x: 220, y: 150, readingMode: 'okuma', unit: 'm³' },
    { id: 'n-e1', kind: 'sayac', name: 'Pres elektrik', tag: 'EL-PRS-01', x: 220, y: 330, readingMode: 'okuma', unit: 'MWh' },
    { id: 'n-e2', kind: 'sayac', name: 'Kompresör elektrik', tag: 'EL-KMP-01', x: 220, y: 480, readingMode: 'okuma', unit: 'MWh' },
    { id: 'n-e3', kind: 'sayac', name: 'Paketleme elektrik', tag: 'EL-PKT-01', x: 220, y: 630, readingMode: 'okuma', unit: 'MWh' },
    { id: 'n-komp', assetId: 'e-komp', kind: 'altyapi', name: 'Basınçlı hava', icon: 'hava', x: 440, y: 480, unit: 'm³' },
    { id: 'n-h1', kind: 'sayac', name: 'Hava, pres', tag: 'HV-PRS-01', x: 660, y: 400, reading: 620000, unit: 'm³' },
    { id: 'n-h2', kind: 'sayac', name: 'Hava, paketleme', tag: 'HV-PKT-01', x: 660, y: 550, reading: 180000, unit: 'm³' },
    { id: 'n-firin', assetId: 'e-firin', kind: 'hat', name: 'Biyet ısıtma', icon: 'firin', x: 890, y: 0, productIds: ['p-profil', 'p-boru'] },
    { id: 'n-pres', assetId: 'e-pres', kind: 'hat', name: 'Ekstrüzyon presi', icon: 'pres', x: 890, y: 290, productIds: ['p-profil', 'p-boru'] },
    { id: 'n-yas', assetId: 'e-yas', kind: 'hat', name: 'Yaşlandırma', icon: 'firin', x: 890, y: 150, productIds: ['p-profil'] },
    { id: 'n-paket', assetId: 'e-paket', kind: 'hat', name: 'Kesim ve paketleme', icon: 'paket', x: 890, y: 600, productIds: ['p-profil', 'p-boru'] },
  ],
  edges: [e('n-gaz', 'n-g1'), e('n-gaz', 'n-g2'), e('n-el', 'n-e1'), e('n-el', 'n-e2'), e('n-el', 'n-e3'), e('n-g1', 'n-firin'), e('n-g2', 'n-yas'), e('n-e1', 'n-pres'),
    e('n-e2', 'n-komp'), e('n-komp', 'n-h1'), e('n-komp', 'n-h2'), e('n-h1', 'n-pres'), e('n-h2', 'n-paket'), e('n-e3', 'n-paket')],
})

/** Kurgusal şirket. Rakamlar programı denemek içindir, gerçek bir kuruluşa ait değildir. */
export function demoState(): AppState {
  const activities: Activity[] = [], readings: MeterReading[] = []
  let n = 0
  const season = [1.28, 1.22, 1.1, 0.98, 0.9, 0.86, 0.84, 0.7, 0.92, 1.0, 1.1, 1.1]
  const flat = [0.98, 0.96, 1.05, 1.02, 1.04, 1.0, 1.02, 0.78, 1.04, 1.06, 1.04, 1.01]
  const add = (site: string, factorId: string, monthly: number, shape: number[], growth: number, x: Partial<Activity> = {}) => {
    for (const y of [2025, 2026]) shape.forEach((s, m) => {
      if (y === 2026 && m === 11) return // Aralık 2026 henüz kapanmadı
      const digits = monthly < 10 ? 100 : 1
      activities.push({ id: `d${++n}`, siteId: site, period: `${y}-${String(m + 1).padStart(2, '0')}`, factorId, quantity: Math.round(monthly * s * (y === 2026 ? growth : 1) * digits) / digits, source: 'excel', ...x })
    })
  }
  add('s-gebze', 'ng-m3', 92000, season, 0.94)
  add('s-gebze', 'el-dist', 610, flat, 0.97)
  add('s-gebze', 'diesel-car', 3400, flat, 1.02)
  add('s-gebze', 'm-al-recycled', 420, flat, 1.08)
  add('s-gebze', 'm-al-primary', 190, flat, 0.9)
  add('s-gebze', 'm-board', 9, flat, 1)
  add('s-gebze', 'wtt-ng', 92000, season, 0.94)
  add('s-gebze', 'f-hgv-up', 480000, flat, 1.03)
  add('s-gebze', 'f-hgv-down', 610000, flat, 1.05)
  add('s-gebze', 'f-sea-down', 1350000, flat, 1.1)
  add('s-gebze', 'w-landfill', 6, flat, 0.95)
  add('s-gebze', 'w-metal', 38, flat, 1)
  add('s-gebze', 'c-bus', 96000, flat, 1)
  add('s-gebze', 't-air-short', 14000, flat, 1.15)
  add('s-manisa', 'ng-m3', 36000, season, 0.98)
  add('s-manisa', 'el-dist', 215, flat, 0.99, { marketFactor: 0, note: 'YEK-G belgesiyle karşılanıyor' })
  add('s-manisa', 'c-bus', 41000, flat, 1)
  add('s-manisa', 'w-landfill', 3, flat, 1)
  for (const [y, k] of [[2025, 1.1], [2026, 0.8]] as const) {
    activities.push({ id: `d${++n}`, siteId: 's-gebze', period: `${y}-06`, factorId: 'r410a', quantity: Math.round(14 * k), source: 'elle', note: 'Klima bakım formu' })
    activities.push({ id: `d${++n}`, siteId: 's-gebze', period: `${y}-09`, factorId: 't-hotel', quantity: Math.round(120 * k), source: 'elle' })
  }
  const months = activities.filter(a => a.siteId === 's-gebze' && a.period.startsWith('2026'))
  const meter = (tag: string, factorId: string, share: number, d = 1) => months.filter(a => a.factorId === factorId).forEach(a =>
    readings.push({ id: `r${++n}`, tag, period: a.period, value: Math.round(a.quantity * share * d) / d, source: 'api' }))
  meter('NG-FRN-01', 'ng-m3', 0.66); meter('NG-YSL-01', 'ng-m3', 0.325)
  meter('EL-PRS-01', 'el-dist', 0.7, 10); meter('EL-KMP-01', 'el-dist', 0.18, 10); meter('EL-PKT-01', 'el-dist', 0.11, 10)

  return {
    ...emptyState(), demo: true,
    company: { name: 'Örnek Alüminyum A.Ş.', sector: 'Alüminyum ekstrüzyon', address: 'Gebze, Kocaeli', country: 'Türkiye', contact: 'surdurulebilirlik@ornek.invalid', consolidation: 'operasyonel', gwp: 'AR6', year: 2026, baseYear: 2025, baseline: null,
      baseYearReason: 'Tüm tesislerde sayaç verisinin tam olduğu ilk yıl', target: { year: 2035, s12pct: 50, s3pct: 30 }, revenueMTRY: 1850, employees: 340 },
    sites: [
      { id: 's-gebze', code: '1010', name: 'Gebze Ekstrüzyon', city: 'Kocaeli', country: 'Türkiye', address: 'Organize Sanayi Bölgesi, Gebze', unlocode: 'TRGEB', lat: '40.80', lon: '29.43', share: 100 },
      { id: 's-manisa', code: '1020', name: 'Manisa Boyahane', city: 'Manisa', country: 'Türkiye', address: 'Organize Sanayi Bölgesi, Manisa', lat: '38.61', lon: '27.38', share: 100 },
    ],
    partners: [
      { id: 't-dokum', code: '300010', name: 'Örnek Dökümhane A.Ş.', country: 'Türkiye' }, { id: 't-izabe', code: '300020', name: 'Örnek İzabe A.Ş.', country: 'Türkiye' }, { id: 't-ambalaj', code: '300035', name: 'Örnek Ambalaj Ltd.', country: 'Türkiye' },
    ],
    materials: [
      { id: 'm1', code: '100101', name: 'İkincil alüminyum biyet', unit: 't', factorId: 'm-al-recycled', perUnit: null, partnerId: 't-dokum' }, { id: 'm2', code: '100102', name: 'Birincil alüminyum', unit: 't', factorId: 'm-al-primary', perUnit: null, partnerId: 't-izabe' },
      { id: 'm3', code: '200301', name: 'Karton ambalaj', unit: 'kg', factorId: 'm-board', perUnit: null, partnerId: 't-ambalaj' },
    ],
    meters: ([['NG-FRN-01', 'Biyet fırını gaz', 'Doğal gaz', 'm³'], ['NG-YSL-01', 'Yaşlandırma gaz', 'Doğal gaz', 'm³'], ['EL-PRS-01', 'Pres elektrik', 'Elektrik', 'MWh'], ['EL-KMP-01', 'Kompresör elektrik', 'Elektrik', 'MWh'], ['EL-PKT-01', 'Paketleme elektrik', 'Elektrik', 'MWh'], ['HV-PRS-01', 'Hava, pres', 'Basınçlı hava', 'm³'], ['HV-PKT-01', 'Hava, paketleme', 'Basınçlı hava', 'm³']] as const)
      .map(([tag, name, medium, unit]) => ({ id: `y-${tag}`, tag, name, siteId: 's-gebze', medium, unit })),
    assets: [
      { id: 'e-firin', code: 'FRN-01', name: 'Biyet ısıtma', siteId: 's-gebze', kind: 'hat' }, { id: 'e-pres', code: 'PRS-01', name: 'Ekstrüzyon presi', siteId: 's-gebze', kind: 'hat' }, { id: 'e-yas', code: 'YSL-01', name: 'Yaşlandırma', siteId: 's-gebze', kind: 'hat' },
      { id: 'e-paket', code: 'PKT-01', name: 'Kesim ve paketleme', siteId: 's-gebze', kind: 'hat' }, { id: 'e-komp', code: 'KMP-01', name: 'Basınçlı hava', siteId: 's-gebze', kind: 'altyapi' },
    ],
    activities, readings,
    products: [
      { id: 'p-profil', sku: 'PRF-6063-T5', name: 'Alüminyum profil 6063', unit: 't', massKg: 1000, siteId: 's-gebze', cn: '7604 29 10', production: { 2025: 5900, 2026: 5650 }, flowId: 'flow-ekstruzyon', lines: [
        { id: 'l1', stage: 'hammadde', name: 'İkincil alüminyum biyet', qty: 0.74, factorId: 'm-al-recycled', materialId: 'm1' },
        { id: 'l2', stage: 'hammadde', name: 'Birincil alüminyum', qty: 0.31, factorId: 'm-al-primary', materialId: 'm2' },
        { id: 'l3', stage: 'hammadde', name: 'Karton ambalaj', qty: 12, factorId: 'm-board', materialId: 'm3' },
        { id: 'l4', stage: 'tasima', name: 'Biyet nakliyesi, 620 km', qty: 651, factorId: 'f-hgv-up' },
        { id: 'l5', stage: 'dagitim', name: 'Müşteriye tır, 1.900 km', qty: 1900, factorId: 'f-hgv-down' },
        { id: 'l6', stage: 'omursonu', name: 'Metal geri dönüşüm', qty: 0.95, factorId: 'eol-metal' },
        { id: 'l7', stage: 'omursonu', name: 'Düzenli depolama', qty: 0.05, factorId: 'eol-landfill' },
      ] },
      { id: 'p-boru', sku: 'BRU-6060', name: 'Alüminyum boru 6060', unit: 't', massKg: 1000, siteId: 's-gebze', cn: '7608 20 81', production: { 2025: 1150, 2026: 1240 }, flowId: 'flow-ekstruzyon', lines: [
        { id: 'l8', stage: 'hammadde', name: 'İkincil alüminyum biyet', qty: 0.6, factorId: 'm-al-recycled', materialId: 'm1' },
        { id: 'l9', stage: 'hammadde', name: 'Birincil alüminyum', qty: 0.46, factorId: 'm-al-primary', materialId: 'm2' },
        { id: 'l10', stage: 'tasima', name: 'Biyet nakliyesi, 620 km', qty: 657, factorId: 'f-hgv-up' },
        { id: 'l11', stage: 'dagitim', name: 'Konteyner, 4.200 km', qty: 4200, factorId: 'f-sea-down' },
        { id: 'l12', stage: 'omursonu', name: 'Metal geri dönüşüm', qty: 1, factorId: 'eol-metal' },
      ] },
    ],
    flows: [extrusionFlow(2026, 's-gebze')],
    cbam: { operator: 'Örnek Alüminyum A.Ş.', regNo: '', installationSiteId: 's-gebze', registryId: '', verifier: '', certPrice: 0, gridFactor: null, goods: [
      { id: 'g1', productId: 'p-profil', cn: '7604 29 10', sector: 'aluminyum', route: 'Ekstrüzyon', nameEn: 'Aluminium profile 6063', routeEn: 'Extrusion', exportedT: 2100, defaultValue: null, benchmark: null, carbonPricePaid: 0, precursors: [
        { id: 'pr1', name: 'İşlenmemiş alüminyum, ikincil', nameEn: 'Unwrought aluminium, secondary', cn: '7601 20', country: 'TR', ratio: 0.74, seeDirect: 0.35, seeIndirect: 0.12, basis: 'gercek', installation: 'Örnek dökümhane' },
        { id: 'pr2', name: 'İşlenmemiş alüminyum, birincil', nameEn: 'Unwrought aluminium, primary', cn: '7601 10 00', country: 'TR', ratio: 0.31, seeDirect: 1.9, seeIndirect: 6.2, basis: 'gercek', installation: 'Örnek izabe tesisi' },
      ] },
    ] },
    connections: [{ id: 'c-mii', name: 'MII enerji sayaçları', type: 'mii', url: 'http://mii-sunucu:50000', queryTemplate: 'Enerji/Sorgu/SayacAylik', params: '', auth: 'basic', username: '' }],
    batches: [{ id: 'b0', at: '2026-12-01T08:30:00.000Z', name: 'Örnek veri', source: 'excel', target: 'faaliyet', rows: activities.length, skipped: 0 }],
  }
}
