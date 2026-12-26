// Örnek şirketin veri sunucusu. Deneme sunucusunun aynısı, ayrı bir pencere açmadan programın içinde çalışır.
// Yalnızca bu bilgisayardan erişilir ve uydurma veri verir; örnek şirket açıkken başlar.
const http = require('node:http')
const { answer } = require('../deneme-sunucusu/deneme-sunucusu.cjs')

const PORTS = [47830, 48830, 18830, 0]
let running = null
/** Çalışan sunucunun adresi; bir kez başlar */
const startSample = () => running ??= new Promise((done, fail) => {
  let i = 0
  const server = http.createServer((req, res) => {
    let a = null; try { a = req.method === 'GET' ? answer(new URL(req.url, `http://127.0.0.1:${server.address().port}`)) : null } catch { /* bozuk adres */ }
    res.writeHead(a ? 200 : 404, { 'Content-Type': `${a?.type ?? 'text/plain'}; charset=utf-8` }); res.end(a?.body ?? 'Adres bulunamadı')
  })
  server.on('error', e => { if (['EADDRINUSE', 'EACCES'].includes(e.code) && ++i < PORTS.length) server.listen(PORTS[i], '127.0.0.1'); else { running = null; fail(e) } })
  server.on('listening', () => { server.unref(); done(`http://127.0.0.1:${server.address().port}`) })
  server.listen(PORTS[0], '127.0.0.1')
})
module.exports = { startSample }
