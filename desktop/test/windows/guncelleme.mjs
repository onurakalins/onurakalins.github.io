// Yalnızca GitHub Actions'ın Windows makinesinde çalışır: eski sürümü kurar, düğmeyle yeni sürüme geçer, verinin kaldığını denetler.
import { smtpServer } from '../smtp.mjs'
import assert from 'node:assert'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { _electron } from 'playwright'

const [oldV, newV] = process.argv.slice(2), dir = path.join(process.env.LOCALAPPDATA, 'Programs'), data = path.join(process.env.APPDATA, 'Yaprak'), shots = 'ekranlar'
const wait = ms => new Promise(r => setTimeout(r, ms)), ok = t => console.log('✓', t)
const until = async (what, fn, s = 90) => { for (let i = 0; i < s * 2; i++) { const v = await fn(); if (v) return v; await wait(500) } throw new Error('Süre doldu: ' + what) }
const ps = c => execFileSync('powershell', ['-NoProfile', '-Command', c + '; exit 0'], { encoding: 'utf8' }).trim()
const running = () => Number(ps("@(Get-Process Yaprak -ErrorAction SilentlyContinue).Count")), kill = () => ps('Get-Process Yaprak -ErrorAction SilentlyContinue | Stop-Process -Force')
fs.mkdirSync(shots, { recursive: true })

execFileSync(path.resolve(`release/Yaprak-Kurulum-${oldV}.exe`), ['/S'])
const exe = await until('kurulum', () => fs.readdirSync(dir).map(d => path.join(dir, d, 'Yaprak.exe')).find(f => fs.existsSync(f)))
const version = () => { if (!fs.existsSync(exe)) return ''; try { return ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`) } catch { return '' } }
await until('dosyalar', () => version().startsWith(oldV) && fs.existsSync(path.join(path.dirname(exe), 'Uninstall Yaprak.exe'))); await wait(2000); kill()
ok(`${oldV} kuruldu: ${exe}`)

// Yayımlanmamış sürümü yerel adresten sun
let hits = [], broken = true
const feed = http.createServer((q, r) => {
  const f = path.join('release-yeni', path.basename(decodeURIComponent(q.url.split('?')[0]))); hits.push(q.url)
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end() }
  if (broken && f.endsWith('.exe')) return r.end('bozuk dosya')
  const size = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '')
  const a = m ? +m[1] : 0, b = m?.[2] ? +m[2] : size - 1
  r.writeHead(m ? 206 : 200, { 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', ...(m && { 'Content-Range': `bytes ${a}-${b}/${size}` }) }); fs.createReadStream(f, { start: a, end: b }).pipe(r)
}).listen(48800, '127.0.0.1')
const yml = path.join(path.dirname(exe), 'resources', 'app-update.yml'), real = fs.readFileSync(yml, 'utf8')
assert.match(real, /provider: github/)

const open = async () => { const app = await _electron.launch({ executablePath: exe }), p = await app.firstWindow(); p.setDefaultTimeout(15000); return { app, p } }
const settings = p => p.click('nav button[title="Kuruluş ayarları"]'), page = p => p.click('nav button[title="Güncelleme"]'), btn = (p, name) => p.getByRole('button', { name })
const login = async (p, user, pass) => { await p.getByLabel('Kullanıcı adı ya da e-posta').fill(user); await p.getByLabel('Şifre', { exact: true }).fill(pass); await btn(p, 'Giriş yap').click() }
const enter = async p => { await login(p, 'admin', 'deneme-sifre-1'); await p.waitForSelector('nav') }
let { app, p } = await open()
await p.waitForSelector('text=Yönetici hesabı'); await p.getByLabel('Şifre', { exact: true }).fill('deneme-sifre-1'); await p.getByLabel('Şifre (tekrar)').fill('deneme-sifre-1'); await btn(p, 'Hesabı aç').click()
await p.getByLabel('Kodu güvenli').check(); await btn(p, 'Programa gir').click()
// Kurulu programın içindeki örnek SAP sunucusu: ana veri ve on iki ay gerçekten çekilir
await btn(p, 'Örnek şirketi adım adım deneyin').click(); await btn(p, 'Ana verileri çek').click(); await p.locator('.steps > li.done').first().waitFor(); await btn(p, '12 ayı çek').click(); await p.getByText('SAP aylık tüketim: 217 yeni kayıt').waitFor(); await p.getByText('SAP sevkiyatlar: 605 yeni sevkiyat').waitFor(); await p.screenshot({ path: `${shots}/0-ornek.png` }); ok('örnek şirketin verisi programın içindeki sunucudan çekildi')
await page(p); await p.waitForSelector(`text=Yüklü sürüm ${oldV}`); await p.screenshot({ path: `${shots}/1-ayarlar.png` })
await p.waitForSelector('.panel >> text=/Yayımlanmış bir sürüm bulunamadı|Program güncel|sürümü hazır/'); console.log('GitHub yanıtı:', (await p.locator('.panel').first().innerText()).replace(/\s+/g, ' '))
await app.close(); kill()

fs.writeFileSync(yml, 'provider: generic\nurl: http://127.0.0.1:48800\nupdaterCacheDirName: yaprak-updater\n')
;({ app, p } = await open()); await enter(p); await settings(p); await p.getByLabel('Ad', { exact: true }).fill('Güncelleme Deneme A.Ş.'); await page(p)
await p.waitForSelector(`text=${newV} sürümü hazır`); await p.screenshot({ path: `${shots}/2-hazir.png` }); ok('yeni sürüm bulundu')
await p.getByRole('button', { name: 'Güncelle', exact: true }).click(); await p.waitForSelector('.panel >> text=/bozuk geldi/'); assert.ok(version().startsWith(oldV)); await p.screenshot({ path: `${shots}/3-bozuk.png` }); ok('bozuk indirme kurulmadı')
broken = false; const gone = new Promise(r => app.process().once('exit', r))
await p.getByRole('button', { name: 'Güncelle', exact: true }).click(); await Promise.race([gone, wait(90000).then(() => { throw new Error('Program kapanmadı') })]); ok('program kapandı')
await until('yeni sürüm', () => version().startsWith(newV)); await until('yeniden açılma', () => running() > 0); ok(`${newV} kuruldu ve kendiliğinden açıldı`)
await wait(4000); kill(); await wait(1000)
assert.match(fs.readFileSync(yml, 'utf8'), /provider: github/)
assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'yedek', `surum-${oldV}.json`), 'utf8')).company.name, 'Güncelleme Deneme A.Ş.'); ok('güncelleme öncesi yedek alındı')
;({ app, p } = await open()); await enter(p); await page(p); await p.waitForSelector(`text=Yüklü sürüm ${newV}`); await settings(p); assert.equal(await p.getByLabel('Ad', { exact: true }).inputValue(), 'Güncelleme Deneme A.Ş.'); await p.screenshot({ path: `${shots}/4-yeni.png` }); ok('son değişiklik ve veriler duruyor')
await p.click('nav button[title="Kullanıcılar"]'); await btn(p, 'Kullanıcı ekle').click(); await p.getByLabel('Kullanıcı adı').fill('ayse'); await p.getByLabel('Geçici şifre').fill('gecici-123'); await btn(p, 'Kullanıcıyı aç').click(); await p.waitForSelector('td >> text=Geçici şifre'); await p.screenshot({ path: `${shots}/5-kullanici.png` })
await btn(p, 'Çıkış yap').click(); await login(p, 'ayse', 'gecici-123'); await p.waitForSelector('h2 >> text=Yeni şifre'); await btn(p, 'Çıkış yap').click(); await enter(p); ok('hesap güncellemeden sonra duruyor, yeni kullanıcı girebiliyor')
await p.click('nav button[title="İşlem günlüğü"]'); await p.waitForSelector('text=Eksik ya da değiştirilmiş satır yok'); const upd = await p.locator('.log tr', { hasText: 'Güncelleme' }).filter({ hasText: newV }).first().innerText(); assert.ok(upd.includes(oldV) && upd.includes('admin'), upd); await p.screenshot({ path: `${shots}/4-gunluk.png` }); assert.ok(await p.locator('.log tr', { hasText: 'ayse' }).filter({ hasText: 'Çıkış' }).count()); ok('güncelleme ve hesap işlemleri günlükte, günlük eksiksiz')

// E-posta doğrulama: yerel posta sunucusu, dışarı bir şey gitmez
const smtp = await smtpServer({ pass: 'posta-sifre' }), field = (l, v) => p.getByLabel(l, { exact: true }).fill(v)
await p.click('nav button[title="E-posta ayarları"]'); await btn(p, 'Kod gönderimini ayarla').click(); await p.getByLabel('Hesap türü').selectOption('diger'); await field('Sunucu adı', '127.0.0.1'); await field('Bağlantı noktası', String(smtp.port)); await p.getByLabel('Güvenlik').selectOption('yok')
await field('Gönderen adresi', 'yaprak@ornek.com'); await field('Hesap (sunucu istemiyorsa boş bırakın)', 'yaprak'); await field('Şifre', 'posta-sifre'); await field('Deneme postasının gideceği adres', 'ben@ornek.com'); await btn(p, 'Deneme postası gönder ve kaydet').click()
await p.waitForSelector('h2 >> text=Kendi adresinizi'); await field('E-posta', 'ben@ornek.com'); await field('Şu anki şifre', 'deneme-sifre-1'); await btn(p, 'Kod gönder').click(); await p.getByLabel('E-postadaki kod').waitFor(); await field('E-postadaki kod', smtp.code()); await p.getByRole('button', { name: 'Doğrula', exact: true }).click(); await p.getByLabel('Her girişte').check(); await p.screenshot({ path: `${shots}/6-eposta.png` })
assert.ok(!fs.readFileSync(path.join(data, 'gizli.json'), 'utf8').includes('posta-sifre')); await app.close(); kill(); await wait(1000)
;({ app, p } = await open()); await login(p, 'ben@ornek.com', 'deneme-sifre-1'); await p.getByLabel('E-postadaki kod').waitFor(); await field('E-postadaki kod', smtp.code()); await p.getByRole('button', { name: 'Giriş yap', exact: true }).click(); await p.waitForSelector('nav'); smtp.close(); ok('e-posta kodu, yeniden açılınca iki adımlı giriş ve şifreli saklanan posta şifresi çalıştı')

// Deneme sunucusu, Yaprak.exe'nin yanından
for (const f of fs.readdirSync('deneme-sunucusu')) fs.copyFileSync(path.join('deneme-sunucusu', f), path.join(path.dirname(exe), f))
let log = ''; const srv = spawn('cmd', ['/c', path.join(path.dirname(exe), 'deneme-sunucusu.cmd')], { env: { ...process.env, PATH: `${process.env.SystemRoot}\\System32` } }); srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d)
const url = await until('deneme sunucusu', async () => { for (const n of [50000, 48500, 18500]) { try { if ((await (await fetch(`http://127.0.0.1:${n}/`)).text()).includes('Deneme sunucusu')) return `http://127.0.0.1:${n}` } catch { /* henüz açılmadı */ } } }, 30).catch(e => { console.log(log); throw e })
await p.click('nav button[title="Sistem bağlantıları"]'); await btn(p, 'Bağlantı ekle').click(); await p.getByLabel('Ad', { exact: true }).fill('test'); await p.getByLabel('Tür', { exact: true }).selectOption('odata'); await p.getByLabel('Adres', { exact: true }).fill(url); await p.getByLabel('Kimlik doğrulama').selectOption('none'); await btn(p, 'Kaydet').click()
await p.locator('tr', { hasText: 'test' }).getByText('Veriyi çek').click(); await p.getByLabel('Tesis, tüm satırlar için').selectOption({ index: 1 }); await p.getByRole('button', { name: /^\d+ kaydı aktar$/ }).waitFor(); await p.screenshot({ path: `${shots}/5-baglanti.png` }); ok(`deneme sunucusu (${url}) ve veri çekme çalıştı`)
await app.close(); kill(); srv.kill(); feed.close(); process.exit(0)
