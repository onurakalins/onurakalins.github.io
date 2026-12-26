import type { Factor } from '../engine/types'

const IPCC = 'IPCC 2006 Kılavuzu, Cilt 2 (Enerji)'
const IPPU = 'IPCC 2006 Kılavuzu, Cilt 3 (Endüstriyel prosesler)'
const DEFRA = 'UK DESNZ/DEFRA dönüşüm faktörleri 2026'
const ETKB = 'ETKB tüketim noktası emisyon faktörü, 2024 yılı'

type P = Partial<Factor>
const fuel = (id: string, name: string, unit: string, ncv: number, co2: number, ch4: number, n2o: number, x: P = {}): Factor => ({
  id, name, unit, group: 'Sabit yanma', scope: 1, basis: { kind: 'fuel', ncv, co2, ch4, n2o }, source: IPCC, year: 2006, verification: 'standart', energy: 'fuel', ...x })
const mob = (id: string, name: string, unit: string, ncv: number, co2: number, ch4: number, n2o: number, x: P = {}): Factor =>
  fuel(id, name, unit, ncv, co2, ch4, n2o, { group: 'Hareketli yanma', ...x })
const gas = (id: string, name: string, mix: Record<string, number>, x: P = {}): Factor => ({
  id, name, unit: 'kg', group: 'Kaçak gazlar', scope: 1, basis: { kind: 'gas', mix }, source: 'IPCC KIP değerleri (seçili AR setine göre)', year: 2021, verification: 'standart', ...x })
const proc = (id: string, name: string, co2PerT: number, x: P = {}): Factor => ({
  id, name, unit: 't', group: 'Proses', scope: 1, basis: { kind: 'direct', co2e: co2PerT * 1000, gas: 'CO2' }, source: IPPU, year: 2006, verification: 'standart', ...x })
const s3 = (id: string, cat: number, group: string, name: string, unit: string, co2e: number, x: P = {}): Factor => ({
  id, name, unit, group, scope: 3, s3cat: cat, basis: { kind: 'direct', co2e }, source: DEFRA, year: 2026, verification: 'veritabani', ...x })

/**
 * GRI standartları emisyon faktörü tablosu içermez; kullanılan faktörün kaynağını açıklamayı ister.
 * Bu yüzden her kaydın kaynağı, yılı ve doğrulama durumu ayrı tutulur ve rapora yazılır.
 */
export const FACTORS: Factor[] = [
  // Doğal gaz: alt ısıl değer 8.250 kcal/Sm³ = 34,54 MJ/Sm³
  fuel('ng-m3', 'Doğal gaz', 'm³', 0.03454, 56.1, 1, 0.1, { aliases: ['dogalgaz', 'natural gas', 'd.gaz', 'dgaz', 'gas'] }),
  // Türkiye faturalarında kWh üst ısıl değere göredir; alt/üst oranı 0,9
  fuel('ng-kwh', 'Doğal gaz (fatura kWh, üst ısıl)', 'kWh', 0.00324, 56.1, 1, 0.1, { aliases: ['dogalgaz kwh'] }),
  fuel('diesel-l', 'Motorin (jeneratör, kazan)', 'L', 0.0359, 74.1, 3, 0.6, { aliases: ['motorin', 'mazot', 'diesel', 'jenerator'] }),
  fuel('fueloil-t', 'Fuel oil', 't', 40.4, 77.4, 3, 0.6, { aliases: ['fuel oil', 'kalyak'] }),
  fuel('lpg-kg', 'LPG', 'kg', 0.0473, 63.1, 1, 0.1, { aliases: ['lpg', 'propan', 'butan'] }),
  fuel('lignite-t', 'Linyit', 't', 11.9, 101, 10, 1.5, { aliases: ['linyit', 'lignite'] }),
  fuel('coal-t', 'İthal taş kömürü (diğer bitümlü)', 't', 25.8, 94.6, 10, 1.5, { aliases: ['komur', 'coal', 'tas komuru'] }),
  fuel('coke-t', 'Kok kömürü', 't', 28.2, 107, 10, 1.5, { aliases: ['kok', 'coke'] }),
  fuel('petcoke-t', 'Petrokok', 't', 32.5, 97.5, 3, 0.6, { aliases: ['petrokok', 'petcoke'] }),
  fuel('wood-t', 'Odun / odun atığı (biyokütle)', 't', 15.6, 112, 30, 4,
    { basis: { kind: 'fuel', ncv: 15.6, co2: 112, ch4: 30, n2o: 4, biogenic: true }, aliases: ['odun', 'biyokutle', 'biomass', 'pelet'] }),

  mob('diesel-car', 'Motorin (araç filosu)', 'L', 0.0359, 74.1, 3.9, 3.9, { aliases: ['arac motorin', 'filo motorin', 'filo dizel'] }),
  mob('petrol-car', 'Benzin (araç filosu)', 'L', 0.0330, 69.3, 25, 8, { aliases: ['benzin', 'petrol', 'gasoline', 'filo benzin'] }),
  mob('lpg-car', 'Otogaz (LPG)', 'L', 0.0260, 63.1, 62, 0.2, { aliases: ['otogaz'] }),

  gas('r134a', 'R-134a kaçağı', { 'HFC-134a': 1 }, { aliases: ['r134a', 'r-134a'] }),
  gas('r32', 'R-32 kaçağı', { 'HFC-32': 1 }, { aliases: ['r32', 'r-32'] }),
  gas('r410a', 'R-410A kaçağı', { 'HFC-32': 0.5, 'HFC-125': 0.5 }, { aliases: ['r410a', 'r-410a'] }),
  gas('r404a', 'R-404A kaçağı', { 'HFC-125': 0.44, 'HFC-143a': 0.52, 'HFC-134a': 0.04 }, { aliases: ['r404a', 'r-404a'] }),
  gas('r407c', 'R-407C kaçağı', { 'HFC-32': 0.23, 'HFC-125': 0.25, 'HFC-134a': 0.52 }, { aliases: ['r407c', 'r-407c'] }),
  gas('sf6', 'SF₆ kaçağı (şalt ekipmanı)', { SF6: 1 }, { aliases: ['sf6'] }),
  gas('co2-gas', 'CO₂ (kaynak gazı, yangın tüpü)', { CO2: 1 }, { aliases: ['co2', 'karbondioksit'] }),
  gas('cf4', 'CF₄ (anot etkisi)', { CF4: 1 }, { group: 'Proses' }), gas('c2f6', 'C₂F₆ (anot etkisi)', { C2F6: 1 }, { group: 'Proses' }),

  proc('limestone', 'Kireç taşı kalsinasyonu (CaCO₃)', 0.43971, { aliases: ['kirec tasi', 'limestone'] }),
  proc('dolomite', 'Dolomit kalsinasyonu', 0.47732, { aliases: ['dolomit'] }),
  proc('magnesite', 'Manyezit kalsinasyonu (MgCO₃)', 0.52197, { aliases: ['manyezit kalsinasyonu', 'magnesite calcination', 'mgco3'] }),
  proc('soda', 'Soda külü (Na₂CO₃)', 0.41492, { aliases: ['soda'] }),
  proc('eaf-electrode', 'Ark ocağı karbon elektrotu', 3.00, { aliases: ['elektrot', 'electrode'] }),
  proc('eaf-carbon', 'Ark ocağı karbon şarjı', 3.04, { aliases: ['karbon sarji'] }),

  { id: 'el-dist', name: 'Elektrik, dağıtım hattı (Türkiye)', group: 'Satın alınan elektrik', scope: 2, unit: 'MWh', basis: { kind: 'direct', co2e: 462, gj: 3.6 }, source: ETKB, year: 2024, verification: 'standart', energy: 'electricity', aliases: ['elektrik', 'electricity', 'power', 'ele'] },
  { id: 'el-trans', name: 'Elektrik, iletim hattı (Türkiye)', group: 'Satın alınan elektrik', scope: 2, unit: 'MWh', basis: { kind: 'direct', co2e: 433, gj: 3.6 }, source: ETKB, year: 2024, verification: 'standart', energy: 'electricity', aliases: ['elektrik iletim'] },
  { id: 'steam', name: 'Satın alınan buhar / ısı', group: 'Satın alınan ısı', scope: 2, unit: 'GJ', basis: { kind: 'direct', co2e: 62.4, gj: 1 }, source: 'Türetilmiş: %90 verimli doğal gaz kazanı (IPCC 56,1 kg/GJ)', year: 2006, verification: 'ikincil', energy: 'heat', aliases: ['buhar', 'steam', 'isi'] },

  s3('m-al-primary', 1, 'Satın alınan malzeme', 'Alüminyum, birincil (kutu ve folyo)', 't', 9113.58251, { aliases: ['aluminyum', 'aluminium'] }),
  s3('m-al-recycled', 1, 'Satın alınan malzeme', 'Alüminyum, geri dönüştürülmüş', 't', 993.59114, { aliases: ['hurda aluminyum'] }),
  s3('m-steel-primary', 1, 'Satın alınan malzeme', 'Çelik, birincil (kutu)', 't', 2861.58251, { aliases: ['celik', 'steel'] }),
  s3('m-steel-recycled', 1, 'Satın alınan malzeme', 'Çelik, geri dönüştürülmüş', 't', 1821.58251),
  s3('m-plastic', 1, 'Satın alınan malzeme', 'Plastik, ortalama', 't', 3170.5068, { aliases: ['plastik', 'plastic'] }),
  s3('m-ldpe', 1, 'Satın alınan malzeme', 'LDPE film', 't', 2963.59114, { aliases: ['ldpe', 'strec', 'film'] }),
  s3('m-pp', 1, 'Satın alınan malzeme', 'Polipropilen (PP)', 't', 2575.25292, { aliases: ['pp', 'polipropilen'] }),
  s3('m-pvc', 1, 'Satın alınan malzeme', 'PVC', 't', 2942.43735, { aliases: ['pvc'] }),
  s3('m-board', 1, 'Satın alınan malzeme', 'Karton', 't', 1198.23866, { aliases: ['karton', 'cardboard'] }),
  s3('m-paper', 1, 'Satın alınan malzeme', 'Kâğıt', 't', 1343.59114, { aliases: ['kagit', 'paper'] }),
  s3('m-wood', 1, 'Satın alınan malzeme', 'Ahşap (palet)', 't', 269.50416, { aliases: ['ahsap', 'palet'] }),
  s3('m-glass', 1, 'Satın alınan malzeme', 'Cam', 't', 1402.76667, { aliases: ['cam', 'glass'] }),
  s3('m-concrete', 1, 'Satın alınan malzeme', 'Beton', 't', 118.80307, { aliases: ['beton'] }),
  s3('water', 1, 'Su', 'Şebeke suyu temini', 'm³', 0.1913, { aliases: ['su', 'water', 'sebeke suyu'] }),

  s3('wtt-ng', 3, 'Yakıt ve enerji (yukarı akış)', 'Doğal gaz üretim ve iletimi', 'm³', 0.3366),
  s3('wtt-diesel', 3, 'Yakıt ve enerji (yukarı akış)', 'Motorin üretim ve dağıtımı', 'L', 0.61101),
  s3('wtt-petrol', 3, 'Yakıt ve enerji (yukarı akış)', 'Benzin üretim ve dağıtımı', 'L', 0.58094),

  s3('f-hgv-up', 4, 'Taşıma', 'Kara yolu, tır/kamyon ortalaması (gelen)', 't.km', 0.10356, { aliases: ['tir', 'kamyon', 'kara yolu', 'truck', 'road'] }),
  s3('f-sea-up', 4, 'Taşıma', 'Deniz yolu, konteyner (gelen)', 't.km', 0.01612, { aliases: ['deniz yolu', 'gemi', 'sea'] }),
  s3('f-air-up', 4, 'Taşıma', 'Hava kargo, uluslararası (gelen)', 't.km', 0.89939, { aliases: ['hava kargo', 'ucak kargo'] }),
  s3('f-rail-up', 4, 'Taşıma', 'Demir yolu (gelen)', 't.km', 0.02583, { aliases: ['demir yolu', 'tren kargo', 'rail'] }),
  s3('f-hgv-down', 9, 'Taşıma', 'Kara yolu, tır/kamyon ortalaması (giden)', 't.km', 0.10356, { aliases: ['sevkiyat', 'giden kara yolu'] }),
  s3('f-sea-down', 9, 'Taşıma', 'Deniz yolu, konteyner (giden)', 't.km', 0.01612, { aliases: ['giden deniz yolu'] }),
  s3('f-rail-down', 9, 'Taşıma', 'Demir yolu (giden)', 't.km', 0.02583),

  s3('w-landfill', 5, 'Atık', 'Karışık işyeri atığı, düzenli depolama', 't', 520.58023, { aliases: ['atik', 'evsel atik', 'cop', 'waste'] }),
  s3('w-incin', 5, 'Atık', 'Atık, enerji geri kazanımlı yakma', 't', 4.65358, { aliases: ['yakma'] }),
  s3('w-metal', 5, 'Atık', 'Metal hurda, geri dönüşüm', 't', 4.65358, { aliases: ['hurda', 'metal atik'] }),
  s3('w-paper', 5, 'Atık', 'Kâğıt/karton, geri dönüşüm', 't', 4.65358, { aliases: ['kagit atik'] }),
  s3('w-water', 5, 'Atık', 'Atık su arıtma', 'm³', 0.17088, { aliases: ['atik su', 'wastewater'] }),

  s3('t-air-short', 6, 'İş seyahati', 'Uçuş, kısa mesafe ekonomi', 'yolcu.km', 0.12576, { aliases: ['ucus', 'flight', 'ucak'] }),
  s3('t-air-long', 6, 'İş seyahati', 'Uçuş, uzun mesafe ekonomi', 'yolcu.km', 0.11704, { aliases: ['uzun ucus'] }),
  s3('t-air-dom', 6, 'İş seyahati', 'Uçuş, yurt içi', 'yolcu.km', 0.22928, { aliases: ['yurt ici ucus'] }),
  s3('t-rail', 6, 'İş seyahati', 'Tren', 'yolcu.km', 0.03092, { aliases: ['tren'] }),
  s3('t-taxi', 6, 'İş seyahati', 'Taksi', 'yolcu.km', 0.14861, { aliases: ['taksi'] }),
  s3('t-hotel', 6, 'İş seyahati', 'Otel konaklaması (Türkiye)', 'gece', 32.1, { aliases: ['otel', 'hotel', 'konaklama'] }),

  s3('c-bus', 7, 'İşe gidiş geliş', 'Personel servisi (otobüs)', 'yolcu.km', 0.03948, { aliases: ['servis', 'personel servisi', 'commute'] }),
  s3('c-car', 7, 'İşe gidiş geliş', 'Özel araç, ortalama', 'km', 0.16591, { aliases: ['ozel arac', 'otomobil'] }),

  s3('eol-landfill', 12, 'Ürün ömür sonu', 'Karışık atık, düzenli depolama', 't', 520.58023),
  s3('eol-metal', 12, 'Ürün ömür sonu', 'Metal, geri dönüşüm', 't', 4.65358),
  s3('use-el', 11, 'Ürün kullanımı', 'Kullanımda elektrik (Türkiye şebekesi)', 'kWh', 0.462, { source: ETKB, year: 2024, verification: 'standart' }),
]
