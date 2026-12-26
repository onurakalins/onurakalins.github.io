// Örnek Alüminyum A.Ş.: programın "Örnek şirketle deneyin" seçeneğinin verisi. Kayıtlar ornek.json dosyasındadır, hepsi uydurmadır.
// Dosyadaki on iki aylık diziler burada SAP'den gelir gibi satırlara açılır.
const data = require('./ornek.json')

const spread = (list, row) => Array.from({ length: 12 }, (_, m) => `${data.yil}-${String(m + 1).padStart(2, '0')}`).flatMap((Donem, m) => list.filter(x => x.Aylar[m]).map(x => row(x, Donem, x.Aylar[m])))
const SETS = {
  ...Object.fromEntries(Object.entries(data.ana).map(([k, rows]) => [k, () => rows])),
  Tuketim: () => spread(data.tuketim, (x, Donem, Miktar) => ({ Donem, Tesis: x.Tesis, Kaynak: x.Kaynak, Lifnr: x.Lifnr ?? '', Miktar, Birim: x.Birim, BelgeNo: `${x.Tesis}-${Donem}-${x.Belge}` })),
  Okuma: () => spread(data.okuma, (x, Donem, Deger) => ({ Donem, Tag: x.Tag, Deger })),
  Uretim: () => spread(data.uretim, (x, Donem, Miktar) => ({ Donem, Urun: x.Urun, Miktar, Birim: x.Birim })),
}
const TITLES = { Tesis: 'Tesisler', Tedarikci: 'Tedarikçiler', Malzeme: 'Malzemeler', Urun: 'Ürünler', Sayac: 'Sayaçlar', Ekipman: 'Ekipman', Tuketim: 'Tüketim', Okuma: 'Sayaç okuması', Uretim: 'Üretim' }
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
