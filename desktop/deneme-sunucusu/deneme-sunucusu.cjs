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
/** [Yaprak'taki "Ne gelecek?", tür, adres] */
const list = b => [
  ['Malzemeler', 'SAP OData servisi', `${b}${S4}API_PRODUCT_SRV/A_Product`],
  ['Tedarikçiler', 'SAP OData servisi', `${b}${S4}API_BUSINESS_PARTNER/A_Supplier`],
  ['Tüketim, sayaç okuması ya da üretim miktarı', 'SAP OData servisi', `${b}${S4}ZENERJI_SRV/TuketimSet`],
  ['Tüketim, sayaç okuması ya da üretim miktarı', 'SAP MII, sorgu şablonu: Enerji/Sorgu/SayacAylik', b],
].map(([what, type, url]) => `  Ne gelecek?   ${what}\n  Tür           ${type}\n  Adres         ${url}\n`).join('\n')

const consumption = () => months().flatMap((m, i) => [
  { Donem: m, Kaynak: 'LPG', Miktar: 100 + i * 10, Birim: 'kg', Tesis: 'Gebze Ekstrüzyon', BelgeNo: `DENEME-${m}-1` },
  { Donem: m, Kaynak: 'Benzin', Miktar: 200 + i * 20, Birim: 'L', Tesis: 'Manisa Boyahane', BelgeNo: `DENEME-${m}-2` },
])
const readings = () => months().flatMap((m, i) => [[m, 'DENEME_GAZ_01', 5000 + i * 100], [m, 'DENEME_ELK_01', 80 + i]])
const PRODUCTS = [['DNM-1001', 'Deneme alüminyum biyet', 'TO'], ['DNM-1002', 'Deneme karton kutu', 'KG'], ['DNM-1003', 'Deneme toz boya', 'KG']]
const product = ([Product, tr, BaseUnit]) => ({ Product, BaseUnit, to_Description: { results: [{ Language: 'TR', ProductDescription: tr }] } })

function answer(url, base) {
  const p = url.pathname
  const json = d => ({ type: 'application/json', body: JSON.stringify({ d }), rows: d.results.length })
  if (p === '/XMII/Illuminator') {
    const r = readings()
    return { type: 'text/xml', rows: r.length, body: `<?xml version="1.0" encoding="UTF-8"?><Rowsets><Rowset>${r.map(([m, t, v]) => `<Row><DATETIME>${m}-01T00:00:00</DATETIME><TAG>${t}</TAG><VALUE>${v}</VALUE></Row>`).join('')}</Rowset></Rowsets>` }
  }
  if (p.endsWith('/A_Product')) { // iki sayfa: programın sayfaları birleştirdiği görülsün
    const second = url.searchParams.has('$skiptoken')
    return json({ __count: String(PRODUCTS.length), results: (second ? PRODUCTS.slice(2) : PRODUCTS.slice(0, 2)).map(product), ...(!second && { __next: `${base}${p}?$skiptoken=2` }) })
  }
  if (p.endsWith('/A_Supplier')) return json({ __count: '2', results: [{ Supplier: 'DNM-300', SupplierName: 'Deneme Dökümhane A.Ş.' }, { Supplier: 'DNM-301', SupplierName: 'Deneme Ambalaj Ltd.' }] })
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
    console.log(`${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}  ${code}  ${note}  ${url.pathname}${LAN ? `  ${req.socket.remoteAddress}` : ''}`)
  }
  const [kind, value = ''] = (req.headers.authorization ?? '').split(' ')
  if (kind === 'Basic' && Buffer.from(value, 'base64').toString('utf8').split(':').slice(1).join(':') !== PASSWORD) return send(401, 'text/plain', 'Parola yanlış', 'parola yanlış')
  const a = answer(url, base)
  if (a) return send(200, a.type, a.body, `${a.rows} kayıt gönderildi`)
  if (url.pathname === '/') return send(200, 'text/plain', `Deneme sunucusu çalışıyor. Yaprak'ta Sistem bağlantıları > Bağlantı ekle ekranına şunlardan birini girin.\nKayıt yolu boş, kimlik doğrulama Yok olsun.\n\n${list(base)}`, 'tarayıcıdan bakıldı')
  send(404, 'text/plain', 'Adres bulunamadı', 'böyle bir adres yok')
})

let i = 0
server.on('error', e => {
  if (['EADDRINUSE', 'EACCES'].includes(e.code) && ++i < PORTS.length) return server.listen(PORTS[i], HOST)
  console.error(`Sunucu açılamadı: ${e.message}`); process.exit(1)
})
server.on('listening', () => {
  const at = h => `http://${h}:${server.address().port}`, hosts = LAN ? lanHosts() : [], b = at(hosts[0] ?? '127.0.0.1')
  console.log(`
DENEME SUNUCUSU ÇALIŞIYOR. Bu pencere açık kaldıkça çalışır.
${i ? `\nDİKKAT: ${PORTS[0]} portu kullanılamadı, adres değişti.\n` : ''}${!LAN ? '' : hosts.length ? `
AYNI MODEME BAĞLI CİHAZLAR ERİŞEBİLİR. Önce o cihazın tarayıcısında deneyin:
${hosts.map(h => `  ${at(h)}`).join('\n')}
Windows güvenlik duvarı sorarsa özel ağlar için izin verin.
` : '\nDİKKAT: Ağ bağlantısı bulunamadı, yalnızca bu bilgisayardan erişilir.\n'}
Yaprak'ta Sistem bağlantıları > Bağlantı ekle ekranına şunlardan birini girin.
Kayıt yolu boş, kimlik doğrulama Yok olsun.

${list(b)}
Gelen istekler burada görünür:
`)
})
server.listen(PORTS[0], HOST)

// Pencere kapatılınca sunucu arkada kalmasın
const parent = process.ppid
setInterval(() => { try { process.kill(parent, 0) } catch (e) { if (e.code === 'ESRCH') process.exit(0) } }, 2000).unref()
