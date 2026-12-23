// Manyezit ve refrakter üreticisi örneği: cevherden sinter, kalsine ve ergitilmiş manyezite, oradan tuğla ve harca.
// Proses adımları ve ürün aileleri sektöre göre seçildi. Kodlar, firmalar, tesis dağılımı ve bütün miktarlar uydurmadır.
// Miktarlar elle yazılmaz: her ay önce üretim bulunur, yakıt, elektrik ve cevher o üretimden birim tüketimle hesaplanır.
const table = (columns, rows) => rows.map(r => Object.fromEntries(columns.map((c, i) => [c, r[i]])))
const K = '2100', T = '2200', O = '2300'

/** Ayın çalışma oranı. Döner fırınlar astar değişimi için sırayla durur: fırın 1 şubatta, 2 ağustosta, 3 haziranda. */
const RUN = {
  f1: [1, .55, 1.03, 1.02, 1.04, 1.03, 1.02, 1, 1.03, 1.04, 1.02, .98], f2: [1, 1.01, 1.03, 1.02, 1.04, 1.03, .95, .5, 1.02, 1.04, 1.02, .98], f3: [.98, 1, 1.03, 1.02, 1, .5, 1.02, 1, 1.03, 1.04, 1.02, .97],
  hat: [.97, .96, 1.04, .98, 1.02, 1.01, 1.03, .84, 1.05, 1.06, 1.04, .98], kis: [1.9, 1.75, 1.4, .8, .35, .1, .1, .1, .2, .75, 1.35, 1.8],
}
/** Üretim hatları: aylık ton */
const LINES = { S1: [4000, 'f1'], S2: [4000, 'f2'], S3: [2000, 'f3'], KL: [3000, 'hat'], DL: [1000, 'hat'], ER: [1000, 'hat'], PT: [2000, 'hat'], KT: [2000, 'hat'], HR: [1800, 'hat'] }
const output = m => ({ ...Object.fromEntries(Object.entries(LINES).map(([k, [base, run]], i) => [k, base * RUN[run][m] * (1 + ((m * 5 + i * 3) % 7 - 3) / 100)])), kis: RUN.kis[m] })

const GAS = .03454, COKE = 32.5 // GJ/m³, GJ/t
/** Sinter 8, kalsine ve dolomit 7 GJ/t; sinter fırınında ısının %60'ı petrokoktan */
const coke = t => t * 8 * .6 / COKE, gas = (t, gj) => t * gj / GAS
/** 1 t sinter 1,99 t, 1 t kalsine manyezit 1,88 t MgCO₃ ister; konsantrenin %94'ü MgCO₃ */
const MGCO3 = .94, feed = p => p / MGCO3

/** Sayaçlar: etiket, ad, tesis, ölçülen, birim, üretimden okumaya */
const METERS = [
  ['KTH-KNT-F1', 'Döner fırın 1 konsantre kantarı', K, 'Manyezit konsantresi', 'TO', p => feed(p.S1 * 1.99)],
  ['KTH-KNT-F2', 'Döner fırın 2 konsantre kantarı', K, 'Manyezit konsantresi', 'TO', p => feed(p.S2 * 1.99)],
  ['KTH-PTK-F1', 'Döner fırın 1 petrokok', K, 'Petrokok', 'TO', p => coke(p.S1)],
  ['KTH-PTK-F2', 'Döner fırın 2 petrokok', K, 'Petrokok', 'TO', p => coke(p.S2)],
  ['KTH-GAZ-F1', 'Döner fırın 1 doğal gaz', K, 'Doğal gaz', 'M3', p => gas(p.S1, 3.2)],
  ['KTH-GAZ-F2', 'Döner fırın 2 doğal gaz', K, 'Doğal gaz', 'M3', p => gas(p.S2, 3.2)],
  ['KTH-GAZ-TF', 'Tünel fırın doğal gaz', K, 'Doğal gaz', 'M3', p => gas(p.PT, 4.5)],
  ['KTH-GAZ-TM', 'Temperleme fırını doğal gaz', K, 'Doğal gaz', 'M3', p => gas(p.KT, .8)],
  ['KTH-GAZ-KZ', 'Isıtma kazanı doğal gaz', K, 'Doğal gaz', 'M3', p => 30000 * p.kis],
  ['KTH-ELK-CZ', 'Cevher zenginleştirme elektrik', K, 'Elektrik', 'MWH', p => (p.S1 + p.S2) * .11],
  ['KTH-ELK-DF', 'Döner fırınlar 1-2 elektrik', K, 'Elektrik', 'MWH', p => (p.S1 + p.S2) * .12],
  ['KTH-ELK-AO', 'Ergitme ark ocağı elektrik', K, 'Elektrik', 'MWH', p => p.ER * 3.8],
  ['KTH-ELK-PR', 'Karıştırma ve pres elektrik', K, 'Elektrik', 'MWH', p => (p.PT + p.KT) * .12],
  ['KTH-ELK-TF', 'Tünel ve temperleme fırını elektrik', K, 'Elektrik', 'MWH', p => p.PT * .08 + p.KT * .06],
  ['KTH-ELK-KF', 'Kompresör ve toz filtresi elektrik', K, 'Elektrik', 'MWH', p => 180 + (p.S1 + p.S2) * .03],
  ['TVS-KNT-F3', 'Döner fırın 3 konsantre kantarı', T, 'Manyezit konsantresi', 'TO', p => feed(p.S3 * 1.99)],
  ['TVS-KNT-KF', 'Kalsinasyon fırını konsantre kantarı', T, 'Manyezit konsantresi', 'TO', p => feed(p.KL * 1.88)],
  ['TVS-KNT-DL', 'Dolomit fırını besleme kantarı', T, 'Dolomit', 'TO', p => p.DL * 2],
  ['TVS-PTK-F3', 'Döner fırın 3 petrokok', T, 'Petrokok', 'TO', p => coke(p.S3)],
  ['TVS-GAZ-F3', 'Döner fırın 3 doğal gaz', T, 'Doğal gaz', 'M3', p => gas(p.S3, 3.2)],
  ['TVS-GAZ-KF', 'Kalsinasyon fırını doğal gaz', T, 'Doğal gaz', 'M3', p => gas(p.KL, 7)],
  ['TVS-GAZ-DL', 'Dolomit fırını doğal gaz', T, 'Doğal gaz', 'M3', p => gas(p.DL, 7)],
  ['TVS-ELK-FR', 'Tavşanlı fırınlar elektrik', T, 'Elektrik', 'MWH', p => (p.S3 + p.DL) * .12 + p.KL * .1],
  ['OSB-GAZ-KR', 'Harç kurutucu doğal gaz', O, 'Doğal gaz', 'M3', p => gas(p.HR, .3)],
  ['OSB-ELK-HR', 'Harç hattı elektrik', O, 'Elektrik', 'MWH', p => p.HR * .045],
].map(([Tag, Name, Werks, Enerji, Unit, read]) => ({ Tag, Name, Werks, Enerji, Unit, read }))

const PRODUCTS = [
  ['MNY-S97', 'Sinter manyezit 97', K, '25199030', 'S1', 1], ['MNY-S95', 'Sinter manyezit 95', K, '25199030', 'S2', 1], ['MNY-S92', 'Sinter manyezit 92', T, '25199030', 'S3', 1],
  ['MNY-K90', 'Kalsine manyezit, endüstriyel', T, '25199090', 'KL', .7], ['MNY-K85', 'Kalsine manyezit, tarım', T, '25199090', 'KL', .3], ['MNY-D01', 'Sinter dolomit', T, '25182000', 'DL', 1],
  ['MNY-E97', 'Ergitilmiş manyezit 97', K, '25199090', 'ER', 1],
  ['TGL-MAG', 'Pişmiş manyezit tuğla', K, '69021000', 'PT', .55], ['TGL-SPN', 'Pişmiş manyezit spinel tuğla', K, '69021000', 'PT', .45],
  ['TGL-MGC', 'Manyezit karbon tuğla', K, '69021000', 'KT', .6], ['TGL-AMC', 'Alümina manyezit karbon tuğla', K, '69022099', 'KT', .25], ['TGL-DOL', 'Temperlenmiş dolomit tuğla', K, '69021000', 'KT', .15],
  ['HRC-KTS', 'Katkısız manyezit harcı', O, '38160090', 'HR', .65], ['HRC-ORG', 'Hazır örgü harcı', O, '38160090', 'HR', .35],
]

const MASTER = {
  Tesis: { title: 'Tesisler', rows: table(['Werks', 'Name1', 'Ort01', 'Land1'], [[K, 'Kütahya Entegre Tesisi', 'Kütahya', 'Türkiye'], [T, 'Tavşanlı Tesisi', 'Kütahya', 'Türkiye'], [O, 'Kütahya OSB Harç Tesisi', 'Kütahya', 'Türkiye']]) },
  Tedarikci: { title: 'Tedarikçiler', rows: table(['Lifnr', 'Name1', 'Land1', 'Email'], [
    ['400100', 'Örnek Petrokok Ticaret A.Ş.', 'Türkiye', 'petrokok@ornek.invalid'], ['400110', 'Örnek Grafit Co.', 'Çin', 'grafit@ornek.invalid'], ['400120', 'Örnek Reçine Kimya A.Ş.', 'Türkiye', 'recine@ornek.invalid'],
    ['400130', 'Örnek Alümina GmbH', 'Almanya', 'alumina@ornek.invalid'], ['400140', 'Örnek Elektrot A.Ş.', 'Türkiye', 'elektrot@ornek.invalid'], ['400150', 'Örnek Dolomit Madencilik Ltd.', 'Türkiye', 'dolomit@ornek.invalid'],
    ['400160', 'Örnek Metal Tozu Ltd.', 'Türkiye', 'metaltozu@ornek.invalid'], ['400170', 'Örnek Ambalaj A.Ş.', 'Türkiye', 'ambalaj@ornek.invalid'], ['400180', 'Örnek Palet Ltd.', 'Türkiye', 'palet@ornek.invalid'], ['400190', 'Örnek Bağlayıcı Kimya Ltd.', 'Türkiye', 'baglayici@ornek.invalid']]) },
  Malzeme: { title: 'Malzemeler', rows: table(['Matnr', 'Maktx', 'Meins', 'Lifnr', 'Faktor'], [
    ['HM-1010', 'Pul grafit', 'TO', '400110', ''], ['HM-1020', 'Fenolik reçine', 'TO', '400120', ''], ['HM-1030', 'Alüminyum metal tozu', 'KG', '400160', ''], ['HM-1040', 'Manyezit alümina spinel', 'TO', '400130', ''], ['HM-1050', 'Tabular alümina', 'TO', '400130', ''],
    ['HM-1060', 'Ham dolomit', 'TO', '400150', ''], ['HM-1070', 'Fosfat bağlayıcı', 'KG', '400190', ''], ['HM-1080', 'Grafit elektrot', 'TO', '400140', 'Ark ocağı karbon elektrotu'], ['YK-2010', 'Petrokok (fırın yakıtı)', 'TO', '400100', 'Petrokok'],
    ['AM-3010', 'Ahşap palet', 'KG', '400180', 'Ahşap (palet)'], ['AM-3020', 'Streç film', 'KG', '400170', 'LDPE film'], ['AM-3030', 'Polipropilen big bag', 'KG', '400170', 'Polipropilen (PP)']]) },
  Urun: { title: 'Ürünler', rows: PRODUCTS.map(([Matnr, Maktx, Werks, Stawn]) => ({ Matnr, Maktx, Meins: 'TO', Ntgew: '1000.000', Gewei: 'KG', Werks, Stawn })) },
  Sayac: { title: 'Sayaçlar', rows: METERS.map(({ read, ...m }) => m) },
  Ekipman: { title: 'Ekipman', rows: table(['Arbpl', 'Ktext', 'Werks', 'Tur'], [
    ['KTH-CZ', 'Kırma ve cevher zenginleştirme', K, 'Üretim adımı'], ['KTH-DF1', 'Döner fırın 1 (sinter)', K, 'Üretim adımı'], ['KTH-DF2', 'Döner fırın 2 (sinter)', K, 'Üretim adımı'], ['KTH-AO', 'Ergitme ark ocağı', K, 'Üretim adımı'],
    ['KTH-KR', 'Dozajlama ve karıştırma', K, 'Üretim adımı'], ['KTH-PR', 'Tuğla presleri', K, 'Üretim adımı'], ['KTH-TF', 'Tünel fırın', K, 'Üretim adımı'], ['KTH-TM', 'Temperleme fırını', K, 'Üretim adımı'], ['KTH-PK', 'Tuğla paketleme', K, 'Üretim adımı'],
    ['KTH-KMP', 'Kompresör', K, 'Altyapı'], ['KTH-FLT', 'Toz filtresi', K, 'Altyapı'], ['KTH-KZN', 'Isıtma kazanı', K, 'Altyapı'],
    ['TVS-DF3', 'Döner fırın 3 (sinter)', T, 'Üretim adımı'], ['TVS-KF', 'Kalsinasyon fırını', T, 'Üretim adımı'], ['TVS-DL', 'Dolomit fırını', T, 'Üretim adımı'], ['TVS-FLT', 'Toz filtresi, Tavşanlı', T, 'Altyapı'],
    ['OSB-KR', 'Harç kurutma', O, 'Üretim adımı'], ['OSB-HR', 'Harç karıştırma ve torbalama', O, 'Üretim adımı']]) },
}

const YEAR = 2026
const months = () => Array.from({ length: 12 }, (_, m) => ({ key: `${YEAR}-${String(m + 1).padStart(2, '0')}`, p: output(m) }))
const round = v => v >= 1000 ? Math.round(v) : Math.round(v * 10) / 10
const readings = () => months().flatMap(({ key, p }) => METERS.map(m => ({ Donem: key, Tag: m.Tag, Deger: round(m.read(p)) })))
const production = () => months().flatMap(({ key, p }) => PRODUCTS.map(([Urun, , , , line, share]) => ({ Donem: key, Urun, Miktar: Math.round(p[line] * share), Birim: 'TO' })))
/** Fatura, sayaçların toplamından biraz fazladır: gazda %1, elektrikte %4 ölçülmeyen tüketim */
const consumption = () => months().flatMap(({ key, p }) => {
  const sum = (site, what) => METERS.filter(m => m.Werks === site && m.Enerji === what).reduce((s, m) => s + round(m.read(p)), 0), brick = p.PT + p.KT
  const energy = s => [['Doğal gaz', sum(s, 'Doğal gaz') * 1.01, 'm3', 'GAZ'], ['Elektrik', sum(s, 'Elektrik') * 1.04, 'MWh', 'ELK']]
  const kiln = s => [['Petrokok', sum(s, 'Petrokok'), 't', 'PTK'], ['Manyezit kalsinasyonu', sum(s, 'Manyezit konsantresi') * MGCO3, 't', 'MGC']]
  const rows = {
    [K]: [...energy(K), ...kiln(K), ['Ark ocağı karbon elektrotu', p.ER * .01, 't', 'ELT'], ['Araç motorin', (p.S1 + p.S2) * 17, 'L', 'MTR'], ['Benzin', 2400 * RUN.hat[+key.slice(5) - 1], 'L', 'BNZ'], ['LPG', brick * .9, 'kg', 'LPG'],
      ['Şebeke suyu', 5200 + (p.S1 + p.S2) * 1.6, 'm3', 'SU'], ['Ahşap palet', brick * 18, 'kg', 'PLT'], ['Streç film', brick * .8, 'kg', 'FLM'], ['Polipropilen big bag', p.ER * 1.8, 'kg', 'BBG']],
    [T]: [...energy(T), ...kiln(T), ['Dolomit kalsinasyonu', p.DL * 2, 't', 'DLM'], ['Araç motorin', (p.S3 + p.KL + p.DL) * 12, 'L', 'MTR'], ['Şebeke suyu', 1900 + p.S3 * .8, 'm3', 'SU'], ['Polipropilen big bag', p.KL * 1.8, 'kg', 'BBG']],
    [O]: [...energy(O), ['LPG', p.HR * .5, 'kg', 'LPG'], ['Şebeke suyu', 420 + p.HR * .1, 'm3', 'SU'], ['Ahşap palet', p.HR * 14, 'kg', 'PLT'], ['Polipropilen big bag', p.HR * 1.5, 'kg', 'BBG']],
  }
  return Object.entries(rows).flatMap(([Tesis, list]) => list.map(([Kaynak, v, Birim, no]) => ({ Donem: key, Tesis, Kaynak, Miktar: round(v), Birim, BelgeNo: `${Tesis}-${key}-${no}` })))
})
const MONTHLY = { Tuketim: { title: 'Tüketim', rows: consumption }, Okuma: { title: 'Sayaç okuması', rows: readings }, Uretim: { title: 'Üretim', rows: production } }

const SRV = '/sap/opu/odata/sap/ZMANYEZIT_SRV/'
const SETS = Object.fromEntries([...Object.entries(MASTER).map(([k, m]) => [k, () => m.rows]), ...Object.entries(MONTHLY).map(([k, m]) => [k, m.rows])])
/** OData kayıt kümesi ya da MII sorgu şablonu adından kayıtlar; bu örneğe ait değilse null */
const odata = path => { const i = path.indexOf(SRV), k = i < 0 ? '' : path.slice(i + SRV.length).replace(/Set$/, ''); return Object.hasOwn(SETS, k) ? SETS[k]() : null }
const mii = template => { const [dir, k] = template.split('/').slice(-2); return dir === 'Manyezit' && Object.hasOwn(SETS, k) ? SETS[k]() : null }

const list = b => {
  const all = [...Object.entries(MASTER).map(([k, m]) => [k, m.title, `${m.rows.length} kayıt`]), ...Object.entries(MONTHLY).map(([k, m]) => [k, m.title, `${m.rows().length} satır, ${YEAR} ocaktan aralığa`])]
  return `MANYEZİT VE REFRAKTER ÜRETİCİSİ ÖRNEĞİ (miktarlar uydurmadır)

  Bu sırayla çekin. Tür: SAP OData servisi, Adres:
${all.map(([k, t, n], i) => `    ${i + 1}. ${t.padEnd(13)} ${b}${SRV}${`${k}Set`.padEnd(12)}  ${n}`).join('\n')}

  7, 8 ve 9 için "Ne gelecek?" alanında "Tüketim, sayaç okuması ya da üretim miktarı" seçili olsun.
  SAP MII ile: Sunucu adresi ${b}, Parametreler RowCount=5000,
  Sorgu şablonu ${Object.keys(SETS).map(k => `Manyezit/${k}`).join(', ')}
`
}
module.exports = { odata, mii, list }
