// Örnek Alüminyum A.Ş.: programın "Örnek şirketle deneyin" seçeneğinin verisi. Kayıtlar ornek.json dosyasındadır, hepsi uydurmadır.
// Dosyadaki on iki aylık diziler burada SAP'den gelir gibi satırlara açılır.
const data = require('./ornek.json')

const spread = (list, row) => Array.from({ length: 12 }, (_, m) => `${data.yil}-${String(m + 1).padStart(2, '0')}`).flatMap((Donem, m) => list.filter(x => x.Aylar[m]).map(x => row(x, Donem, x.Aylar[m])))
/** Ayın alımı ya da üretimi yüklere bölünür, her yük bir sevkiyattır */
const turns = {}
const loads = () => { for (const k of Object.keys(data.plaka)) turns[k] = 0; return data.sevkiyat.flatMap(x => { let k = 0; return (data.tuketim.find(t => t.Kaynak === x.Matnr) ?? data.uretim.find(u => u.Urun === x.Matnr)).Aylar.flatMap((total, m) => { const n = Math.ceil(total / x.Yuk), mm = String(m + 1).padStart(2, '0'); return Array.from({ length: n }, (_, i) => {
  // Yükler güzergâhlara sırayla dağılır, küçük kalan profil yükü uçakla gider
  const Brgew = Math.round(Math.min(x.Yuk, total - i * x.Yuk) * 1000) / 1000, Route = x.Acil && Brgew < 10 ? x.Acil : x.Sira[k++ % x.Sira.length], h = data.hat[Route], list = data.plaka[Route], Plaka = list ? list[turns[Route]++ % list.length] : '', no = `${x.No}${mm}${String(i + 1).padStart(3, '0')}`
  return { Tknum: no, Wadat: `${data.yil}${mm}${String(1 + Math.floor(i * 28 / n)).padStart(2, '0')}`, Werks: '1010', Yon: x.Yon, Firma: x.Firma ?? h.Firma, Matnr: x.Matnr, Brgew, Gewei: x.Birim ?? 'TO', Route, Vsart: h.Vsart, Tdlnr: m + 1 >= data.nakliyecisiz[Plaka] ? '' : h.Tdlnr, Inco1: h.Inco1, Plaka, SeferNo: Plaka && `S-${no}` } }) }) }).sort((a, b) => a.Wadat.localeCompare(b.Wadat) || a.Tknum.localeCompare(b.Tknum)) }
const SETS = {
  ...Object.fromEntries(Object.entries(data.ana).map(([k, rows]) => [k, () => rows])),
  Tuketim: () => spread(data.tuketim, (x, Donem, Miktar) => ({ Donem, Tesis: x.Tesis, Kaynak: x.Kaynak, Lifnr: x.Lifnr ?? '', Miktar, Birim: x.Birim, BelgeNo: `${x.Tesis}-${Donem}-${x.Belge}` })),
  Okuma: () => spread(data.okuma, (x, Donem, Deger) => ({ Donem, Tag: x.Tag, Deger })),
  Uretim: () => spread(data.uretim, (x, Donem, Miktar) => ({ Donem, Urun: x.Urun, Miktar, Birim: x.Birim })),
  Sevkiyat: loads,
  AracYakit: () => Array.from({ length: 12 }, (_, m) => m).flatMap(m => data.yakit.filter(x => x.Litre[m]).map(x => ({ Plaka: x.Plaka, Donem: `${data.yil}-${String(m + 1).padStart(2, '0')}`, YakitTuru: 'Motorin', Litre: x.Litre[m], Km: x.Km[m] }))),
}
const TITLES = { Tesis: 'Tesisler', Tedarikci: 'Tedarikçiler', Malzeme: 'Malzemeler', Urun: 'Ürünler', Sayac: 'Sayaçlar', Ekipman: 'Ekipman', Nakliyeci: 'Nakliyeciler', Guzergah: 'Güzergâhlar', Tuketim: 'Tüketim', Okuma: 'Sayaç okuması', Uretim: 'Üretim', Sevkiyat: 'Sevkiyatlar', Arac: 'Araçlar', AracYakit: 'Araç yakıtı' }
const SRV = '/sap/opu/odata/sap/ZORNEK_SRV/'
const odata = path => { const i = path.indexOf(SRV), k = i < 0 ? '' : path.slice(i + SRV.length).replace(/Set$/, ''); return Object.hasOwn(SETS, k) ? SETS[k]() : null }
const mii = template => { const [dir, k] = template.split('/').slice(-2); return dir === 'Ornek' && Object.hasOwn(SETS, k) ? SETS[k]() : null }
const list = b => `ÖRNEK ALÜMİNYUM A.Ş. (miktarlar uydurmadır)

  Programdaki örnek şirket bu veriyi kendi içindeki sunucudan çeker. Elle denemek isterseniz bu sırayla çekin.
  Tür: SAP OData servisi, Adres:
${Object.entries(SETS).map(([k, f], i) => `    ${i + 1}. ${TITLES[k].padEnd(13)} ${b}${SRV}${`${k}Set`.padEnd(12)}  ${f().length} kayıt`).join('\n')}

  SAP MII ile: Sunucu adresi ${b}, Parametreler RowCount=5000,
  Sorgu şablonu ${Object.keys(SETS).map(k => `Ornek/${k}`).join(', ')}
`
module.exports = { odata, mii, list }
