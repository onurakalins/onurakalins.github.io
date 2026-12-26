// Sahte SAP sunucusu: Yaprak'ın sistem bağlantılarını SAP olmadan denemek için.
// Yalnızca bu bilgisayardan erişilir (127.0.0.1); "ag" yazılırsa aynı modeme bağlı cihazlar da erişir.
// Hiçbir yere veri göndermez, dosya yazmaz. Bütün veriler uydurmadır.
// Çalıştırma: deneme-sunucusu.cmd, ağ için deneme-sunucusu-ag.cmd ya da: node deneme-sunucusu.cjs [ag] [port]
const http = require('node:http')
const os = require('node:os')
const manyezit = require('./manyezit.cjs')
const ornek = require('./ornek.cjs')

const args = process.argv.slice(2), LAN = args.includes('ag'), HOST = LAN ? '0.0.0.0' : '127.0.0.1', port = args.find(a => /^\d+$/.test(a))
const PORTS = port ? [Number(port)] : [50000, 48500, 18500] // Windows 50000'i başka programa ayırmış olabilir
const PASSWORD = 'deneme'
const two = n => String(n).padStart(2, '0')
/** Bu bilgisayarın ağdaki adresleri; modemin verdiği 192.168 ile başlayan önce gelir. */
const lanHosts = () => Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => a.address).sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'))
/** Tüketimlerin yılı: ocaktan aralığa on iki ay */
const YEAR = 2026
const months = () => Array.from({ length: 12 }, (_, m) => ({ y: YEAR, m, key: `${YEAR}-${two(m + 1)}` }))

const S4 = '/sap/opu/odata/sap/'
/** Ana veri örnekleri. Bütün adlar "Deneme" ile başlar, denemeden sonra kolayca bulunup silinir. */
const table = (columns, rows) => rows.map(r => Object.fromEntries(columns.map((c, i) => [c, r[i]])))
const MASTER = {
  Urun: { title: 'Ürünler', mii: 'Urunler', rows: table(['Matnr', 'Maktx', 'Meins', 'Ntgew', 'Gewei', 'Stawn'], [
    ['DNM-2001', 'Deneme alüminyum profil 6063', 'TO', '1000', 'KG', '76042910'],
    ['DNM-2002', 'Deneme boyalı profil 6060', 'TO', '1000', 'KG', '76042910'],
    ['DNM-2003', 'Deneme pencere kasası', 'ST', '12.5', 'KG', '76101000'],
    ['DNM-2004', 'Deneme kapı kanadı', 'ST', '18.75', 'KG', '76101000'],
    ['DNM-2005', 'Deneme cephe paneli', 'ST', '9.4', 'KG', '76109090'],
    ['DNM-2006', 'Deneme güneş paneli çerçevesi', 'ST', '2.7', 'KG', '76109090'],
    ['DNM-2007', 'Deneme soğutucu gövde', 'ST', '0.85', 'KG', '76169990'],
    ['DNM-2008', 'Deneme alüminyum boru 40 mm', 'KG', '1', 'KG', '76082089'],
    ['DNM-2009', 'Deneme merdiven basamağı', 'ST', '1.35', 'KG', '76169990'],
    ['DNM-2010', 'Deneme korkuluk profili', 'ST', '4.2', 'KG', '76109090'],
  ]) },
  Malzeme: { title: 'Malzemeler', mii: 'Malzemeler', rows: table(['Matnr', 'Maktx', 'Meins'], [
    ['DNM-1001', 'Deneme alüminyum biyet', 'TO'],
    ['DNM-1002', 'Deneme karton kutu', 'KG'],
    ['DNM-1003', 'Deneme toz boya', 'KG'],
    ['DNM-1004', 'Deneme birincil alüminyum külçe', 'TO'],
    ['DNM-1005', 'Deneme silisyum', 'KG'],
    ['DNM-1006', 'Deneme magnezyum', 'KG'],
    ['DNM-1007', 'Deneme sodyum hidroksit', 'KG'],
    ['DNM-1008', 'Deneme streç film', 'KG'],
    ['DNM-1009', 'Deneme ahşap palet', 'ST'],
    ['DNM-1010', 'Deneme hidrolik yağ', 'L'],
  ]) },
  Sayac: { title: 'Sayaçlar', mii: 'Sayaclar', rows: table(['Tag', 'Name', 'Enerji', 'Unit'], [
    ['DENEME_GAZ_01', 'Deneme biyet fırını gaz', 'Doğal gaz', 'M3'],
    ['DENEME_GAZ_02', 'Deneme yaşlandırma fırını gaz', 'Doğal gaz', 'M3'],
    ['DENEME_GAZ_03', 'Deneme boya fırını gaz', 'Doğal gaz', 'M3'],
    ['DENEME_ELK_01', 'Deneme pres elektrik', 'Elektrik', 'MWH'],
    ['DENEME_ELK_02', 'Deneme boyahane elektrik', 'Elektrik', 'MWH'],
    ['DENEME_ELK_03', 'Deneme kompresör elektrik', 'Elektrik', 'KWH'],
    ['DENEME_ELK_04', 'Deneme aydınlatma elektrik', 'Elektrik', 'KWH'],
    ['DENEME_HAVA_01', 'Deneme basınçlı hava', 'Basınçlı hava', 'M3'],
    ['DENEME_SU_01', 'Deneme soğutma suyu', 'Su', 'M3'],
    ['DENEME_BUHAR_01', 'Deneme buhar', 'Buhar', 'GJ'],
  ]) },
  Ekipman: { title: 'Ekipman', mii: 'Ekipman', rows: table(['Arbpl', 'Ktext', 'Tur'], [
    ['DNM-FRN-01', 'Deneme biyet fırını', 'Üretim adımı'],
    ['DNM-PRS-01', 'Deneme ekstrüzyon presi', 'Üretim adımı'],
    ['DNM-YSL-01', 'Deneme yaşlandırma fırını', 'Üretim adımı'],
    ['DNM-KSM-01', 'Deneme kesim hattı', 'Üretim adımı'],
    ['DNM-BOY-01', 'Deneme toz boya hattı', 'Üretim adımı'],
    ['DNM-PKT-01', 'Deneme paketleme hattı', 'Üretim adımı'],
    ['DNM-KMP-01', 'Deneme kompresör', 'Altyapı'],
    ['DNM-KZN-01', 'Deneme buhar kazanı', 'Altyapı'],
    ['DNM-SGT-01', 'Deneme soğutma kulesi', 'Altyapı'],
    ['DNM-TRF-01', 'Deneme trafo', 'Altyapı'],
  ]) },
  Tedarikci: { title: 'Tedarikçiler', mii: 'Tedarikciler', rows: table(['Lifnr', 'Name1', 'Land1', 'Email'], [
    ['DNM-300', 'Deneme Dökümhane A.Ş.', 'Türkiye', 'dokumhane@ornek.invalid'],
    ['DNM-301', 'Deneme Ambalaj Ltd.', 'Türkiye', 'ambalaj@ornek.invalid'],
    ['DNM-302', 'Deneme İzabe A.Ş.', 'Türkiye', 'izabe@ornek.invalid'],
    ['DNM-303', 'Deneme Boya Kimya A.Ş.', 'Türkiye', 'boya@ornek.invalid'],
    ['DNM-304', 'Deneme Metals GmbH', 'Almanya', 'metals@ornek.invalid'],
    ['DNM-305', 'Deneme Alloys Srl', 'İtalya', 'alloys@ornek.invalid'],
    ['DNM-306', 'Deneme Palet Ltd.', 'Türkiye', 'palet@ornek.invalid'],
    ['DNM-307', 'Deneme Nakliyat A.Ş.', 'Türkiye', 'nakliyat@ornek.invalid'],
    ['DNM-308', 'Deneme Enerji A.Ş.', 'Türkiye', 'enerji@ornek.invalid'],
    ['DNM-309', 'Deneme Yağ ve Gres Ltd.', 'Türkiye', 'yag@ornek.invalid'],
  ]) },
  Nakliyeci: { title: 'Nakliyeciler', mii: 'Nakliyeciler', rows: table(['Tdlnr', 'Name1', 'Land1', 'Email'], Array.from({ length: 10 }, (_, i) => [`DNM-${400 + i}`, `Deneme Lojistik ${i + 1}`, 'Türkiye', `lojistik${i + 1}@ornek.invalid`])) },
  Guzergah: { title: 'Güzergâhlar', mii: 'Guzergahlar', rows: table(['Route', 'Cikis', 'Varis', 'Yol', 'Distz'], [
    ['DNM001', 'Gebze', 'Ankara', 'Kara yolu', 410], ['DNM002', 'Gebze', 'İzmir', 'Kara yolu', 440], ['DNM003', 'Gebze', 'Bursa', 'Kara yolu', 110], ['DNM004', 'Gebze', 'Münih', 'Kara yolu', 1900], ['DNM005', 'Gebze', 'Hamburg', 'Deniz yolu', 6400],
    ['DNM006', 'Konya', 'Gebze', 'Kara yolu', 600], ['DNM007', 'İskenderun', 'Gebze', 'Demir yolu', 1150], ['DNM008', 'Mersin', 'Gebze', 'Kara yolu', 900], ['DNM009', 'Cenova', 'Gebze', 'Deniz yolu', 2700], ['DNM010', 'Düsseldorf', 'Gebze', 'Hava yolu', 2100],
  ]) },
}

const HOWTO = 'Yaprak\'ta Sistem bağlantıları > Bağlantı ekle ekranında önce "Ne gelecek?" alanını seçin.\nKayıt yolu boş, kimlik doğrulama Yok olsun.'
const aluminium = b => `10'AR KAYITLIK DENEME VERİSİ

ANA VERİ (her biri 10 kayıt). OData ve MII aynı kayıtları getirir, biri yeter.

  Tür: SAP OData servisi, Adres:
${Object.entries(MASTER).map(([k, m]) => `    ${m.title.padEnd(13)} ${b}${S4}ZANAVERI_SRV/${k}Set`).join('\n')}

  Tür: SAP MII, Sunucu adresi: ${b}
  Sorgu şablonu:
${Object.values(MASTER).map(m => `    ${m.title.padEnd(13)} AnaVeri/${m.mii}`).join('\n')}

AYLIK VERİ (${YEAR} ocaktan aralığa 12 ay)
"Ne gelecek?" alanında "Tüketim, sayaç okuması ya da üretim miktarı" seçili olsun.

  Tür: SAP OData servisi, Adres:
${Object.values(MONTHLY).map(x => `    ${x.title.padEnd(13)} ${b}${S4}${x.odata}`).join('\n')}

  S/4HANA standart teslimat servisi ("Ne gelecek?" alanında Sevkiyatlar seçili olsun, önce güzergâhları çekin):
    Giden         ${b}${S4}API_OUTBOUND_DELIVERY_SRV/A_OutbDeliveryHeader
    Gelen         ${b}${S4}API_INBOUND_DELIVERY_SRV/A_InbDeliveryHeader
    1010 kodlu tesisiniz yoksa eşlemede Tesis sütununu boş bırakıp tesisinizi seçin.

  Tür: SAP MII, Sunucu adresi: ${b}
  Parametreler: RowCount=5000
  Sorgu şablonu:
${Object.values(MONTHLY).map(x => `    ${x.title.padEnd(13)} ${x.mii}`).join('\n')}
`

/** Aydan aya değişen miktar. Kış ısıtması, yaz soğutması ve ağustos bakım duruşu görünür; aynı ay her çekmede aynı değeri verir. */
const WINTER = [1.25, 1.2, 1.08, .95, .86, .8, .78, .62, .88, .98, 1.1, 1.22], SUMMER = [.95, .94, .97, .98, 1.02, 1.08, 1.12, .8, 1.04, 1, .98, .96], WORK = [.98, .96, 1.04, 1, 1.03, 1.02, 1.05, .7, 1.06, 1.07, 1.03, .95]
const monthly = (base, season, { y, m }, k = 0) => { const wave = 1 + ((y * 7 + m * 5 + k * 3) % 9 - 4) / 100; return Math.round(base * season[m] * wave * 10) / 10 }
const METERS = [['DENEME_GAZ_01', 52000, WORK], ['DENEME_GAZ_02', 18000, WORK], ['DENEME_GAZ_03', 26000, WINTER], ['DENEME_ELK_01', 410, WORK], ['DENEME_ELK_02', 165, WORK], ['DENEME_ELK_03', 72000, SUMMER], ['DENEME_ELK_04', 24000, WINTER], ['DENEME_HAVA_01', 310000, WORK], ['DENEME_SU_01', 2900, SUMMER], ['DENEME_BUHAR_01', 640, WINTER]]
const reads = d => METERS.map(([tag, base, season], k) => [tag, monthly(base, season, d, k)])
const readings = () => months().flatMap(d => reads(d).map(([Tag, Deger]) => ({ Donem: d.key, Tag, Deger })))
/** Fatura, sayaçların toplamından biraz fazladır: aradaki fark ölçülmeyen tüketimdir. */
const consumption = () => months().flatMap(d => {
  const all = reads(d), bill = (kind, extra) => Math.round(all.filter(([t]) => t.includes(kind)).reduce((s, [t, v]) => s + (MASTER.Sayac.rows.find(r => r.Tag === t).Unit === 'KWH' ? v / 1000 : v), 0) * extra * 10) / 10
  return [['Doğal gaz', bill('_GAZ_', 1.03), 'm3', 'GAZ'], ['Elektrik', bill('_ELK_', 1.05), 'MWh', 'ELK'], ['Satın alınan buhar', bill('_BUHAR_', 1.02), 'GJ', 'BHR'], ['Şebeke suyu', bill('_SU_', 1.15), 'm3', 'SU'],
    ['Motorin', monthly(1850, WORK, d, 2), 'L', 'MTR'], ['Benzin', monthly(620, WORK, d, 5), 'L', 'BNZ'], ['LPG', monthly(430, WORK, d, 7), 'kg', 'LPG']]
    .map(([Kaynak, Miktar, Birim, no]) => ({ Donem: d.key, Kaynak, Miktar, Birim, BelgeNo: `DENEME-${d.key}-${no}` }))
})
const OUTPUT = [420, 180, 2600, 1100, 1900, 5200, 8400, 36000, 3100, 2700]
const production = () => months().flatMap(d => MASTER.Urun.rows.map((r, k) => ({ Donem: d.key, Urun: r.Matnr, Miktar: Math.round(monthly(OUTPUT[k], WORK, d, k)), Birim: r.Meins })))
/** Aylık veri setleri: OData adı ve MII sorgu şablonu */
const MONTHLY = {
  Tuketim: { title: 'Tüketim', odata: 'ZENERJI_SRV/TuketimSet', mii: 'Enerji/Sorgu/TuketimAylik', rows: consumption },
  Okuma: { title: 'Sayaç okuması', odata: 'ZENERJI_SRV/OkumaSet', mii: 'Enerji/Sorgu/SayacAylik', rows: readings },
  Uretim: { title: 'Üretim', odata: 'ZENERJI_SRV/UretimSet', mii: 'Uretim/Sorgu/UretimAylik', rows: production },
}

/** S/4HANA'nın standart teslimat servisi: kalemler teslimatın içinde, tarih ve ondalık SAP yazımında */
const deliveries = inbound => months().flatMap(d => Array.from({ length: 10 }, (_, i) => {
  const kg = k => (900 + (d.m * 137 + i * 421 + k * 263) % 9000).toFixed(3), items = [0, 1].map(k => ({ DeliveryDocumentItem: `${k + 1}0`, Plant: '1010', Material: inbound ? `DNM-${1001 + (i + k) % 10}` : `DNM-${2001 + (i + k) % 10}`, ItemGrossWeight: kg(k), ItemWeightUnit: 'KG' }))
  return { __metadata: { type: 'Delivery' }, DeliveryDocument: `${inbound ? 18 : 80}${two(d.m + 1)}${two(i + 1)}00`, ActualGoodsMovementDate: `/Date(${Date.UTC(d.y, d.m, 1 + i * 2)})/`, ActualDeliveryRoute: `DNM${String((inbound ? 6 : 1) + i % 5).padStart(3, '0')}`, IncotermsClassification: i % 3 ? 'DAP' : 'FCA', ShippingType: '',
    ...(inbound ? { Supplier: `DNM-30${i % 10}` } : { ShipToParty: `17100${two(i)}`, ReceivingPlant: '' }), to_DeliveryDocumentItem: { results: items } }
}))
const between = (rows, filter) => { const [from, to] = ['ge', 'le'].map(op => filter.match(new RegExp(`${op} datetime'([^']+)'`))?.[1]).map(t => t && Date.parse(`${t}Z`)), at = r => +r.ActualGoodsMovementDate.match(/\d+/)[0]; return rows.filter(r => !(from > at(r)) && !(to < at(r))) }

const esc = v => String(v).replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)
/** MII yanıtı: her kayıt bir Row, sütun adları SAP tablolarındaki gibi büyük harf */
const rowset = rows => ({ type: 'text/xml', rows: rows.length, body: `<?xml version="1.0" encoding="UTF-8"?><Rowsets><Rowset>${rows.map(r => `<Row>${Object.entries(r).map(([k, v]) => `<${k.toUpperCase()}>${esc(v)}</${k.toUpperCase()}>`).join('')}</Row>`).join('')}</Rowset></Rowsets>` })
/** S/4HANA'nın standart malzeme servisindeki yazım: ağırlık hep üç ondalıklı */
const s4 = (r, type) => ({ Product: r.Matnr, ProductType: type, BaseUnit: r.Meins, NetWeight: Number(r.Ntgew ?? 0).toFixed(3), WeightUnit: r.Gewei ?? '', to_Description: { results: [{ Language: 'TR', ProductDescription: r.Maktx }] } })

function answer(url) {
  const p = url.pathname, json = d => ({ type: 'application/json', body: JSON.stringify({ d }), rows: d.results.length }), all = rows => json({ __count: String(rows.length), results: rows })
  if (p === '/XMII/Illuminator') {
    const template = url.searchParams.get('QueryTemplate') ?? '', other = ornek.mii(template) ?? manyezit.mii(template); if (other) return rowset(other)
    const q = (url.searchParams.get('QueryTemplate') ?? '').split('/').at(-1).toLowerCase()
    return rowset(Object.values(MASTER).find(m => m.mii.toLowerCase() === q)?.rows ?? (Object.values(MONTHLY).find(x => x.mii.toLowerCase().endsWith(`/${q}`)) ?? MONTHLY.Okuma).rows())
  }
  const other = ornek.odata(p) ?? manyezit.odata(p); if (other) return all(other)
  const own = Object.keys(MASTER).find(k => p.endsWith(`/ZANAVERI_SRV/${k}Set`))
  if (own) return all(MASTER[own].rows)
  if (p.endsWith('/A_Product')) { // iki sayfa: programın sayfaları birleştirdiği görülsün
    const rows = (url.searchParams.get('$filter') ?? '').includes("'FERT'") ? MASTER.Urun.rows.map(r => s4(r, 'FERT')) : MASTER.Malzeme.rows.map(r => s4(r, 'ROH'))
    const second = url.searchParams.has('$skiptoken'), next = new URL(url); next.searchParams.set('$skiptoken', '6')
    return json({ __count: String(rows.length), results: second ? rows.slice(6) : rows.slice(0, 6), ...(!second && { __next: next.href }) })
  }
  if (/\/A_(Outb|Inb)DeliveryHeader$/.test(p)) {
    const rows = between(deliveries(p.includes('Inb')), url.searchParams.get('$filter') ?? ''), skip = Number(url.searchParams.get('$skiptoken') ?? 0), next = new URL(url); next.searchParams.set('$skiptoken', String(skip + 50))
    return json({ __count: String(rows.length), results: rows.slice(skip, skip + 50), ...(skip + 50 < rows.length && { __next: next.href }) })
  }
  if (p.endsWith('/A_Supplier')) return all(MASTER.Tedarikci.rows.map(r => ({ Supplier: r.Lifnr, SupplierName: r.Name1 })))
  // Adres yolsuz yazılsa da tüketim gelsin
  const set = Object.values(MONTHLY).find(x => p.endsWith(x.odata)) ?? (p === '/' && url.searchParams.has('$format') ? MONTHLY.Tuketim : null)
  if (set) return all(set.rows())
  return null
}

function main() {
  const server = http.createServer((req, res) => {
    // Başka cihaz bu bilgisayara hangi adresle ulaştıysa yanıttaki adresler de o olsun
    const asked = LAN && /^[\w.-]+(:\d+)?$/.test(req.headers.host ?? '') ? req.headers.host : `127.0.0.1:${server.address().port}`
    const base = `http://${asked}`, url = new URL(req.url, base), now = new Date()
    const send = (code, type, body, note) => {
      res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8` }); res.end(body)
      console.log(`${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}  ${code}  ${note}  ${url.searchParams.get('QueryTemplate') ?? url.pathname}${LAN ? `  ${req.socket.remoteAddress}` : ''}`)
    }
    const [kind, value = ''] = (req.headers.authorization ?? '').split(' ')
    if (kind === 'Basic' && Buffer.from(value, 'base64').toString('utf8').split(':').slice(1).join(':') !== PASSWORD) return send(401, 'text/plain', 'Parola yanlış', 'parola yanlış')
    const a = answer(url)
    if (a) return send(200, a.type, a.body, `${a.rows} kayıt gönderildi`)
    if (url.pathname === '/') return send(200, 'text/plain', `Deneme sunucusu çalışıyor. ${HOWTO}\n\n${ornek.list(base)}\n\n${manyezit.list(base)}\n\n${aluminium(base)}`, 'tarayıcıdan bakıldı')
    send(404, 'text/plain', 'Adres bulunamadı', 'böyle bir adres yok')
  })

  let i = 0
  server.on('error', e => {
    if (['EADDRINUSE', 'EACCES'].includes(e.code) && ++i < PORTS.length) return server.listen(PORTS[i], HOST)
    console.error(`Sunucu açılamadı: ${e.message}`); process.exit(1)
  })
  server.on('listening', () => {
    const at = h => `http://${h}:${server.address().port}`, hosts = LAN ? lanHosts() : [], b = at(hosts[0] ?? '127.0.0.1')
    const reach = !LAN ? 'Yalnızca bu bilgisayardan erişilir. Ağa açmak için bu pencereyi kapatıp\ndeneme-sunucusu-ag.cmd dosyasını açın.'
      : hosts.length ? `PORT AÇIK, AYNI MODEME BAĞLI CİHAZLAR ERİŞEBİLİR. Önce o cihazın tarayıcısında deneyin:\n${hosts.map(h => `  ${at(h)}`).join('\n')}\nWindows güvenlik duvarı sorarsa özel ağlar için izin verin.`
        : 'DİKKAT: Ağ bağlantısı bulunamadı, yalnızca bu bilgisayardan erişilir.'
    console.log(`
DENEME SUNUCUSU ÇALIŞIYOR. Bu pencere açık kaldıkça çalışır.
${i ? `\nDİKKAT: ${PORTS[0]} portu kullanılamadı, adres değişti.\n` : ''}
${reach}

${HOWTO}
Adresleri kopyalamak için tarayıcıda açın: ${b}

${ornek.list(b)}
Manyezit ve 10'ar kayıtlık ana veri örneklerinin adresleri de çalışıyor, tarayıcıdaki sayfanın altında yazar.

Gelen istekler burada görünür:
`)
  })
  server.listen(PORTS[0], HOST)

  // Pencere kapatılınca sunucu arkada kalmasın
  const parent = process.ppid
  setInterval(() => { try { process.kill(parent, 0) } catch (e) { if (e.code === 'ESRCH') process.exit(0) } }, 2000).unref()
}

module.exports = { answer }
if (require.main === module) main()
