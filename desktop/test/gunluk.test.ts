import { appendFileSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { demoState, emptyState } from '../src/data/demo'
import { diffState, replaced } from '../src/engine/gunluk'
import type { AppState } from '../src/engine/types'
// @ts-expect-error düz JavaScript modülü
import { createLog } from '../electron/gunluk.cjs'
// @ts-expect-error düz JavaScript modülü
import { createAuth } from '../electron/auth.cjs'
// @ts-expect-error düz JavaScript modülü
import { createAccountLog } from '../electron/hesap-gunlugu.cjs'

const s = demoState(), one = (b: AppState, why = {}) => { const r = diffState(s, b, why); expect(r).toHaveLength(1); return r[0] }
describe('değişikliklerin yazılması', () => {
  it('faaliyet kaydında adlar, birim, eski ve yeni değer yazılır', () => {
    const a = s.activities.find(x => x.factorId === 'el-dist' && x.siteId === 's-gebze' && x.period === '2026-03')!
    const r = one({ ...s, activities: s.activities.map(x => x === a ? { ...x, quantity: a.quantity + 0.5, siteId: 's-manisa' } : x) })
    expect(r).toMatchObject({ op: 'Değiştirme', kind: 'Faaliyet verisi' }); expect(r.rec).toMatch(/Manisa Boyahane, Mar 2026$/); expect(r.ch).toContainEqual(['Tesis', '1010 Gebze Ekstrüzyon', '1020 Manisa Boyahane'])
    const q = r.ch.find(c => c[0] === 'Miktar')!; expect(q[2]).toMatch(/,5 kWh$|,5 MWh$/); expect(q[1]).not.toBe(q[2])
    expect(one({ ...s, activities: s.activities.filter(x => x !== a) }).op).toBe('Silme'); expect(diffState(s, { ...s, activities: [...s.activities] })).toEqual([])
  })
  it('hesabı etkilemeyen değişiklik satır açmaz', () => {
    expect(diffState(s, { ...s, company: { ...s.company, year: 2025 }, connections: s.connections.map(c => ({ ...c, lastRun: 'x', lastStatus: 'y', log: [] })), flows: s.flows.map(f => ({ ...f, nodes: f.nodes.map(n => ({ ...n, x: n.x + 5 })) })) })).toEqual([])
  })
  it('alt kayıtlar, eşleme ve kütüphane faktörü okunur biçimde yazılır', () => {
    const r = one({ ...s, products: s.products.map((p, i) => i ? p : { ...p, production: { ...p.production, 2026: 6000 }, lines: [...p.lines.slice(1).map((l, k) => k ? l : { ...l, qty: 0.4 }), { id: 'yeni', stage: 'kullanim' as const, name: 'Bakım', qty: 2, factorId: 'm-board' }] }) })
    expect(r.ch).toContainEqual(['Üretim: 2026', '5.650', '6.000']); expect(r.ch).toContainEqual(['Kalem "Birincil alüminyum": Miktar', '0,31', '0,4'])
    expect(r.ch.find(c => c[0] === 'Kalem silindi')![1]).toMatch(/^İkincil alüminyum biyet \(.*Miktar: 0,74/); expect(r.ch.find(c => c[0] === 'Kalem eklendi')![2]).toMatch(/Kullanım/)
    expect(one({ ...s, materials: s.materials.map((m, i) => i ? m : { ...m, factorId: 'm-board' }) }, { src: 'Faktör eşleme' })).toMatchObject({ src: 'Faktör eşleme', kind: 'Malzeme', rec: '100101 İkincil alüminyum biyet', ch: [['Emisyon faktörü', expect.any(String), expect.any(String)]] })
    const f = one({ ...s, factorOverrides: { 'el-dist': { basis: { kind: 'direct', co2e: 0.5 } } } }); expect(f).toMatchObject({ op: 'Değiştirme', kind: 'Emisyon faktörü' }); expect(f.ch.find(c => c[0] === 'CO₂e')![2]).toBe('0,5')
    expect(one({ ...s, cbam: { ...s.cbam, goods: s.cbam.goods.map(g => ({ ...g, exportedT: 1 })) } })).toMatchObject({ kind: 'CBAM malı', rec: 'PRF-6063-T5 Alüminyum profil 6063', ch: [["AB'ye ihraç edilen, t", '2.100', '1']] })
  })
  it('adrese yazılmış parola ve anahtar geçmez', () => {
    const c = s.connections[0], put = (url: string, params: string) => ({ ...s, connections: [{ ...c, url, params }] })
    const a = put('https://ali:gizli1@sap/x?apikey=gizli2&sap-client=100', 'IllumLoginName=ali&IllumLoginPassword=gizli3'), t = JSON.stringify(diffState(s, a)); expect(t).not.toMatch(/gizli\d/); expect(t).toContain('sap-client=100')
    const b = diffState(a, put('https://ali:gizli1@sap/x?apikey=gizli2&sap-client=100', 'IllumLoginName=ali&IllumLoginPassword=gizli4')); expect(b[0].ch[0][2]).toContain('gizli değer değişti'); expect(JSON.stringify(b)).not.toMatch(/gizli4/)
    // MII parametreleri satır satır yazılır
    const m = JSON.stringify(diffState(s, put('http://mii', 'Param.1=1010\nIllumLoginPassword=gizli5\r\nRowCount=5000'))); expect(m).not.toMatch(/gizli5/); expect(m).toContain('RowCount=5000'); expect(m).toContain('Param.1=1010')
    expect(JSON.stringify(diffState(a, { ...a, connections: [] }))).not.toMatch(/gizli\d/)
  })
  it('toplu aktarım toplamlarıyla tek satır, geri alma ve bütün veri kendi adıyla yazılır', () => {
    const fresh = Array.from({ length: 5000 }, (_, i) => ({ ...s.activities[0], id: `z${i}`, factorId: i % 2 ? 'ng-m3' : 'el-dist', quantity: 0.1 })), big = { ...s, activities: [...s.activities, ...fresh], batches: [{ id: 'q', at: '', name: 'ocak.xlsx', source: 'excel' as const, target: 'faaliyet' as const, rows: 5000, skipped: 3 }, ...s.batches] }
    const t0 = performance.now(), r = diffState(s, big, { src: 'ocak.xlsx' }); expect(performance.now() - t0).toBeLessThan(400); expect(r).toHaveLength(2)
    expect(r.find(x => x.kind === 'Aktarım')).toMatchObject({ op: 'Excel aktarımı', rec: 'ocak.xlsx' }); expect(r.find(x => x.kind === 'Aktarım')!.ch).toContainEqual(['Aktarılan', '', '5.000'])
    expect(r.find(x => x.kind === 'Faaliyet verisi')).toMatchObject({ rec: '5.000 kayıt' }); expect(r.find(x => x.kind === 'Faaliyet verisi')!.ch[1][2]).toMatch(/^2\.500 kayıt, 250 /)
    expect(diffState(big, s, { op: 'Geri alma' }).map(x => x.op)).toEqual(['Geri alma', 'Geri alma'])
    expect(replaced(s, emptyState(), 'Veri silme', 'Tüm veriyi sil').ch).toContainEqual(['Ürün', '2 kayıt', '0 kayıt'])
  })
  it('bütün alanların Türkçe adı var', () => {
    const e = emptyState(), all = diffState({ ...e, sites: [] }, { ...s, packs: [{ id: 'p', name: 'P', source: 'S', year: 2026, version: '1', file: 'f', at: '' }], customFactors: [{ id: 'k', name: 'K', group: 'G', scope: 3, s3cat: 1, unit: 'kg', basis: { kind: 'fuel', ncv: 1, co2: 1, ch4: 1, n2o: 1, biogenic: true }, source: 'x', year: 2026, verification: 'paket', packId: 'p', code: '1', aliases: ['a'] }], connections: s.connections.map(c => ({ ...c, schedule: { every: 'gun' as const, at: '06:30', day: 1, months: 3, current: false, approve: false, since: '' }, mapping: { target: 'faaliyet' as const, fields: { quantity: 'Menge' }, values: { factor: { DGAZ: 'ng-m3' }, site: {}, product: {} }, fixed: {}, decimal: 'auto' as const } })) })
    const keys = new Set(all.flatMap(r => r.ch.map(c => c[0]))); expect([...keys].filter(k => /^[a-z][A-Za-z0-9]*$/.test(k))).toEqual([]); expect(keys).toContain('Faktör eşlemesi: DGAZ')
    expect(JSON.stringify(all)).not.toMatch(/undefined|\[object|NaN/)
  })
})

const ali = { username: 'ali', name: 'Ali Deneme' }, item = (rec: string, x = {}) => ({ t: new Date().toISOString(), op: 'Ekleme', kind: 'Tesis', rec, ch: [['Ad', '', rec]], ...x })
const fresh = () => { const d = mkdtempSync(join(tmpdir(), 'gunluk-')), path = (n: string) => join(d, n); return { path, file: path('gunluk.jsonl'), open: () => { const l = createLog({ path, write: writeFileSync }); l.start('1.0.0'); return l } } }
const filled = () => { const f = fresh(), l = f.open(); l.put({ done: [item('A'), item('B')], draft: [] }, ali); l.put({ done: [item('C'), item('D', { auto: true })], draft: [] }, ali); return { ...f, l, lines: () => readFileSync(f.file, 'utf8').trimEnd().split('\n'), put: (x: string[]) => writeFileSync(f.file, `${x.join('\n')}\n`) } }
describe('günlük dosyası', () => {
  it('sırayla yazar, yeniden açılınca sürer, sürüm değişikliğini ve otomatik işi ayırır', () => {
    const f = filled(); f.l.updating(ali)
    const l2 = createLog({ path: f.path, write: writeFileSync }); l2.start('1.1.0'); const r = l2.list()
    expect(r.problems).toEqual([]); expect(r.rows.map((x: { n: number; a: string; op: string }) => [x.n, x.a, x.op])).toEqual([[1, 'Program', 'Başlangıç'], [2, 'Ali Deneme', 'Ekleme'], [3, 'Ali Deneme', 'Ekleme'], [4, 'Ali Deneme', 'Ekleme'], [5, 'Program', 'Ekleme'], [6, 'Ali Deneme', 'Güncelleme']])
    expect(r.rows[5].ch).toEqual([['Sürüm', '1.0.0', '1.1.0']]); expect(r.seal).toBe(r.rows[5].h)
  })
  it('değiştirilen, silinen ve araya giren satırı bulur; sonraki kayıtlar bunu gizlemez', () => {
    const a = filled(), x = a.lines(); a.put(x.map((l, i) => i === 2 ? l.replaceAll('"B"', '"Z"') : l)); expect(a.l.list().problems).toEqual(['3. satır ya da hemen öncesi değiştirilmiş.'])
    a.put(x.filter((_, i) => i !== 2)); expect(a.l.list().problems[0]).toBe('3. satır silinmiş.'); a.put([x[0], x[2], x[1], x[3], x[4]]); expect(a.l.list().problems.length).toBeGreaterThan(0)
    a.put(x.slice(0, 3)); expect(a.l.list().problems).toEqual(['Sondaki 4 ile 5 arasındaki satırlar silinmiş.'])
    const again = a.open(); again.put({ done: [item('E')], draft: [] }, ali); expect(again.list().problems).toEqual(['4 ile 5 arasındaki satırlar silinmiş.'])
    rmSync(a.file); expect(a.open().list().problems).toHaveLength(1)
    const b = filled(); rmSync(b.path('gunluk-son.json')); expect(b.l.list().problems[0]).toMatch(/denetim dosyası/)
  })
  it('çökme: taslak kaybolmaz, yarım satır günlüğü bozmaz', () => {
    const f = filled(); f.l.put({ done: [], draft: [item('Taslak')] }, ali); appendFileSync(f.file, '{"n":6,"t":"20')
    const r = f.open().list(); expect(r.problems).toEqual([]); expect(r.rows.at(-1)).toMatchObject({ n: 6, rec: 'Taslak', a: 'Ali Deneme' }); expect(existsSync(f.path('gunluk-taslak.json'))).toBe(false)
    // Satır yazılıp denetim dosyası yazılamadan kapandıysa
    const old = readFileSync(f.path('gunluk-son.json'), 'utf8'); f.open().put({ done: [item('Son')], draft: [] }, ali); writeFileSync(f.path('gunluk-son.json'), old); const l = f.open(); expect(l.list().problems).toEqual([]); l.put({ done: [item('Yeni')], draft: [] }, ali); expect(l.list()).toMatchObject({ problems: [] }); expect(l.list().rows.at(-1).n).toBe(8)
  })
  it('gelecek tarih kabul edilmez, yazılamayan satır sırayı bozmaz', () => {
    const f = filled(); f.l.put({ done: [item('Yarın', { t: '2099-01-01T00:00:00Z' }), item('Tarihsiz', { t: 'x' })], draft: [] }, ali); expect(f.l.list().rows.slice(-2).every((r: { t: string }) => Date.parse(r.t) <= Date.now())).toBe(true)
    renameSync(f.file, `${f.file}.x`); expect(f.l.list().problems[0]).toMatch(/1 ile 7/)
  })
})

describe('hesap işlemleri', () => {
  it('giriş, çıkış ve kullanıcı işlemleri doğru kişiyle yazılır, şifre ve kod yazılmaz', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'hesap-')), 'k.json'), box: string[] = [], a = createAuth({ file: () => file, write: writeFileSync, mail: { ready: () => true, send: async (m: { text: string }) => { box.push(m.text) } } }), rows: [string, string, string, string][] = []
    const h = createAccountLog({ user: () => a.state().user, record: (w: { username: string }, op: string, _k: string, rec: string, ch: string[][]) => { rows.push([w.username, op, rec, ch.map(c => c.join('|')).join(';')]) } }), go = (n: string, ...x: unknown[]) => h.run(n, x, () => a[n](...x))
    const { code } = await go('setup', { username: 'admin', name: 'Yönetici', password: 'cok-gizli-1' }); await go('list')
    await go('save', { username: 'Ayse', name: 'Ayşe', role: 'kullanici', active: true, password: 'gecici-123', email: 'ayse@ornek.com', isNew: true }); await go('save', { username: 'ayse', name: 'Ayşe', role: 'yonetici', active: true, password: '', email: 'ayse@ornek.com', isNew: false })
    await go('save', { username: 'ayse', name: 'Ayşe', role: 'yonetici', active: true, password: '', email: 'ayse@ornek.com', isNew: false }); await go('logout'); await go('logout')
    await expect(go('login', 'cok-gizli-1', 'admin')).rejects.toThrow('yanlış'); await go('login', 'ayse', 'gecici-123'); await go('password', 'gecici-123', 'benim-sifrem'); await go('emailStart', 'ayse@ornek.com'); await go('emailDone', box[0].match(/\d{6}/)![0]); await go('twoStep', true); await go('logout')
    await go('login', 'ayse', 'benim-sifrem'); await go('loginCode', box[1].match(/\d{6}/)![0]); h.track('', 'Pencere kapatıldı', true); a.logout(); await go('recover', code, 'admin', 'yepyeni-sifre'); await go('list'); await go('remove', 'ayse')
    expect(rows).toEqual([['admin', 'Giriş', 'admin', 'Yöntem||İlk kurulum'], ['admin', 'Ekleme', 'admin', 'Yetki||Yönetici'], ['admin', 'Ekleme', 'ayse', 'Ad||Ayşe;Yetki||Kullanıcı;Durum||Açık;E-posta||a***@ornek.com;Şifre||Geçici şifre verildi'], ['admin', 'Değiştirme', 'ayse', 'Yetki|Kullanıcı|Yönetici'], ['admin', 'Çıkış', 'admin', ''],
      ['ayse', 'Giriş', 'ayse', 'Yöntem||Şifre'], ['ayse', 'Değiştirme', 'ayse', 'Şifre||Kendisi değiştirdi'], ['ayse', 'Değiştirme', 'ayse', 'E-posta|Doğrulanmamış|Doğrulandı'], ['ayse', 'Değiştirme', 'Girişte kod sorma', 'Durum|Kapalı|Açık'], ['ayse', 'Çıkış', 'ayse', ''],
      ['ayse', 'Giriş', 'ayse', 'Yöntem||Şifre ve e-posta kodu'], ['ayse', 'Çıkış', 'ayse', 'Neden||Pencere kapatıldı'], ['admin', 'Giriş', 'admin', 'Yöntem||Kurtarma kodu'], ['admin', 'Değiştirme', 'admin', 'Şifre||Kurtarma koduyla yenilendi'], ['admin', 'Silme', 'ayse', 'Ad|Ayşe|;Yetki|Yönetici|;Durum|Açık|;E-posta|a***@ornek.com|']])
    expect(JSON.stringify(rows)).not.toMatch(/gizli|gecici-123|sifrem|yepyeni/)
  })
})
