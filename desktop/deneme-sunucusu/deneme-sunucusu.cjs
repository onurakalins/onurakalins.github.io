// Sahte SAP sunucusu: Yaprak'ın sistem bağlantılarını SAP olmadan denemek için.
// Yalnızca bu bilgisayardan erişilir (127.0.0.1); "ag" yazılırsa aynı modeme bağlı cihazlar da erişir.
// Hiçbir yere veri göndermez, dosya yazmaz. Bütün veriler uydurmadır.
// Çalıştırma: deneme-sunucusu.cmd, ağ için deneme-sunucusu-ag.cmd ya da: node deneme-sunucusu.cjs [ag] [port]
const http = require('node:http')
const os = require('node:os')

const args = process.argv.slice(2), LAN = args.includes('ag'), HOST = LAN ? '0.0.0.0' : '127.0.0.1', port = args.find(a => /^\d+$/.test(a))
const PORTS = port ? [Number(port)] : [50000, 48500, 18500] // Windows 50000'i başka programa ayırmış olabilir
const PASSWORD = 'deneme'
const two = n => String(n).padStart(2, '0')
/** Bu bilgisayarın ağdaki adresleri; modemin verdiği 192.168 ile başlayan önce gelir. */
const lanHosts = () => Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => a.address).sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'))
/** Bitmiş son üç ay, eskiden yeniye. */
const months = () => [3, 2, 1].map(k => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); return `${d.getFullYear()}-${two(d.getMonth() + 1)}` })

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
}

const HOWTO = 'Yaprak\'ta Sistem bağlantıları > Bağlantı ekle ekranında önce "Ne gelecek?" alanını seçin.\nKayıt yolu boş, kimlik doğrulama Yok olsun.'
const list = b => `ANA VERİ (her biri 10 kayıt). OData ve MII aynı kayıtları getirir, biri yeter.

  Tür: SAP OData servisi, Adres:
${Object.entries(MASTER).map(([k, m]) => `    ${m.title.padEnd(13)} ${b}${S4}ZANAVERI_SRV/${k}Set`).join('\n')}

  Tür: SAP MII, Sunucu adresi: ${b}
  Sorgu şablonu:
${Object.values(MASTER).map(m => `    ${m.title.padEnd(13)} AnaVeri/${m.mii}`).join('\n')}

TÜKETİM VE SAYAÇ OKUMASI

  Tür: SAP OData servisi, Adres:
    Tüketim       ${b}${S4}ZENERJI_SRV/TuketimSet

  Tür: SAP MII, Sunucu adresi: ${b}
  Sorgu şablonu:
    Okumalar      Enerji/Sorgu/SayacAylik
`

const consumption = () => months().flatMap((m, i) => [
  { Donem: m, Kaynak: 'LPG', Miktar: 100 + i * 10, Birim: 'kg', Tesis: 'Gebze Ekstrüzyon', BelgeNo: `DENEME-${m}-1` },
  { Donem: m, Kaynak: 'Benzin', Miktar: 200 + i * 20, Birim: 'L', Tesis: 'Manisa Boyahane', BelgeNo: `DENEME-${m}-2` },
])
const readings = () => months().flatMap((m, i) => [[m, 'DENEME_GAZ_01', 5000 + i * 100], [m, 'DENEME_ELK_01', 80 + i]]).map(([m, TAG, VALUE]) => ({ DATETIME: `${m}-01T00:00:00`, TAG, VALUE }))

const esc = v => String(v).replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)
/** MII yanıtı: her kayıt bir Row, sütun adları SAP tablolarındaki gibi büyük harf */
const rowset = rows => ({ type: 'text/xml', rows: rows.length, body: `<?xml version="1.0" encoding="UTF-8"?><Rowsets><Rowset>${rows.map(r => `<Row>${Object.entries(r).map(([k, v]) => `<${k.toUpperCase()}>${esc(v)}</${k.toUpperCase()}>`).join('')}</Row>`).join('')}</Rowset></Rowsets>` })
/** S/4HANA'nın standart malzeme servisindeki yazım: ağırlık hep üç ondalıklı */
const s4 = (r, type) => ({ Product: r.Matnr, ProductType: type, BaseUnit: r.Meins, NetWeight: Number(r.Ntgew ?? 0).toFixed(3), WeightUnit: r.Gewei ?? '', to_Description: { results: [{ Language: 'TR', ProductDescription: r.Maktx }] } })

function answer(url) {
  const p = url.pathname, json = d => ({ type: 'application/json', body: JSON.stringify({ d }), rows: d.results.length }), all = rows => json({ __count: String(rows.length), results: rows })
  if (p === '/XMII/Illuminator') {
    const q = (url.searchParams.get('QueryTemplate') ?? '').split('/').at(-1).toLowerCase()
    return rowset(Object.values(MASTER).find(m => m.mii.toLowerCase() === q)?.rows ?? readings())
  }
  const own = Object.keys(MASTER).find(k => p.endsWith(`/ZANAVERI_SRV/${k}Set`))
  if (own) return all(MASTER[own].rows)
  if (p.endsWith('/A_Product')) { // iki sayfa: programın sayfaları birleştirdiği görülsün
    const rows = (url.searchParams.get('$filter') ?? '').includes("'FERT'") ? MASTER.Urun.rows.map(r => s4(r, 'FERT')) : MASTER.Malzeme.rows.map(r => s4(r, 'ROH'))
    const second = url.searchParams.has('$skiptoken'), next = new URL(url); next.searchParams.set('$skiptoken', '6')
    return json({ __count: String(rows.length), results: second ? rows.slice(6) : rows.slice(0, 6), ...(!second && { __next: next.href }) })
  }
  if (p.endsWith('/A_Supplier')) return all(MASTER.Tedarikci.rows.map(r => ({ Supplier: r.Lifnr, SupplierName: r.Name1 })))
  // Adres yolsuz yazılsa da tüketim gelsin
  if (p.endsWith('/TuketimSet') || (p === '/' && url.searchParams.has('$format'))) return json({ results: consumption() })
  return null
}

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
  if (url.pathname === '/') return send(200, 'text/plain', `Deneme sunucusu çalışıyor. ${HOWTO}\n\n${list(base)}`, 'tarayıcıdan bakıldı')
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

${list(b)}
Gelen istekler burada görünür:
`)
})
server.listen(PORTS[0], HOST)

// Pencere kapatılınca sunucu arkada kalmasın
const parent = process.ppid
setInterval(() => { try { process.kill(parent, 0) } catch (e) { if (e.code === 'ESRCH') process.exit(0) } }, 2000).unref()
