import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
// @ts-expect-error düz JavaScript modülü
import { hash } from '../electron/auth-core.cjs'
// @ts-expect-error düz JavaScript modülü
import { cleanUrl, createCloud } from '../electron/bulut.cjs'
// @ts-expect-error düz JavaScript modülü
import { createServer } from '../supabase/functions/yaprak-hesap/sunucu.js'
// @ts-expect-error düz JavaScript modülü
import { outputs } from '../supabase/olustur.mjs'

type Q = (t: string, p?: unknown[]) => Promise<any[]>
let db: { tx: (fn: (q: Q) => Promise<unknown>) => Promise<any>; end: () => Promise<unknown>; exec: (t: string) => Promise<unknown> }, now = 0, down = false
const box: { to: string; text: string; pass: string }[] = [], m = { fail: '' }, logs: unknown[] = []
const VAULT = `create schema vault; create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text); create view vault.decrypted_secrets as select id, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text, d text) returns uuid language sql as 'insert into vault.secrets (secret) values (s) returning id';`
const q = (t: string, p?: unknown[]) => db.tx(f => f(t, p)) as Promise<any[]>, code = () => box.at(-1)!.text.match(/\b\d{6}\b/)![0]
const setupCode = async () => { const c = (await q('select yaprak.kurulum_kodu() as k'))[0].k; await q("update yaprak.ayar set kurulum_bitis = $1::text::timestamptz", [new Date(now + 864e5).toISOString()]); return c }
let server: (r: Request) => Promise<Response>, pw: Record<string, string>
const pc = () => { let file: any = null, ended = 0; const c = createCloud({ url: () => 'http://127.0.0.1', read: () => file ?? {}, write: (x: any) => { file = structuredClone(x) }, now: () => now, onEnd: () => { ended++ }, fetch: async (u: string, o: any) => { if (down) throw new TypeError('fetch failed'); return server(new Request(u, { method: o.method, headers: o.headers, body: o.body })) } }); return Object.assign(c, { file: () => file, ended: () => ended }) }
const doc = async () => ({ users: [{ username: 'admin', name: 'Yönetici', role: 'yonetici', active: true, email: 'ben@ornek.com', emailOk: true, createdAt: '2026-12-01T08:00:00.000Z', hash: pw.admin }, { username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, createdAt: '2026-12-02T08:00:00.000Z', hash: pw.ayse }], recovery: { hash: pw.rec }, twoStep: true })
const moved = async () => { await pc().move('http://127.0.0.1', await setupCode(), await doc()); const a = pc(); await a.login('admin', 'cok-gizli-1'); return a }

beforeAll(async () => {
  if (process.env.PG_URL) { const { default: postgres } = await import('postgres'), sql = postgres(process.env.PG_URL, { prepare: false, max: 4, onnotice: () => {} }); db = { tx: fn => sql.begin(t => fn((a, b = []) => t.unsafe(a, b as any))) as any, end: () => sql.end(), exec: t => sql.unsafe(t) } }
  else { const p = new PGlite(); db = { tx: fn => p.transaction(t => fn(async (a, b) => (await t.query(a, b as any)).rows as any)) as any, end: () => p.close(), exec: t => p.exec(t) } }
  await db.exec(VAULT); for (const f of ['20261223110000_yaprak_hesaplar', '20261223130000_yaprak_kurtarma_oturumu', '20270101120000_yaprak_izleyici']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
  pw = { admin: await hash('cok-gizli-1'), ayse: await hash('ayse-sifre-1'), rec: await hash('AAAABBBBCCCCDDDDEEEE') }
}, 60000)
afterAll(() => db.end())
beforeEach(async () => { now = Date.parse('2026-12-23T12:00:00Z'); down = false; m.fail = ''; box.length = 0; logs.length = 0; await q('delete from yaprak.hesaplar'); await q('delete from yaprak.kodlar'); await q('delete from yaprak.gonderimler'); await q('delete from vault.secrets'); await q('update yaprak.ayar set posta = null, posta_sifre_id = null, kurulum_ozet = null, iki_adim = false, kurtarma_yanlis = 0, kurtarma_kilit = null'); server = createServer({ tx: db.tx, now: () => now, log: (...a: unknown[]) => logs.push(a), sendMail: async (_: unknown, pass: string, x: any) => { if (m.fail) throw new Error(m.fail); box.push({ ...x, pass }) } }) })
const raw = async (b: unknown) => (await server(new Request('http://x', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }))).json()
const gmail = { host: 'smtp.gmail.com', port: 465, security: 'tls', user: 'y@gmail.com', from: '', testTo: 'ben@ornek.com' }

describe('Supabase hesapları', () => {
  it('üretilen dosyalar güncel', () => { for (const [to, text] of outputs) expect(readFileSync(to, 'utf8').replace(/\r/g, '')).toBe(text.replace(/\r/g, '')) })
  it('proje adresini denetler', () => { expect(cleanUrl(' https://abc.supabase.co/rest/v1/ ')).toBe('https://abc.supabase.co'); for (const u of ['https://abc.supabase.co.kotu.com', 'http://abc.supabase.co', 'abc', 'https://supabase.co@kotu.com']) expect(() => cleanUrl(u)).toThrow('Proje adresini') })
  it('kurulum kodu olmadan kimse yönetici olamaz, kod bir kez geçer', async () => {
    const c = pc(); await expect(c.probe('http://127.0.0.1')).rejects.toThrow('henüz Yaprak hesabı yok'); await expect(c.move('http://127.0.0.1', '', await doc())).rejects.toThrow('Kurulum kodu')
    expect((await raw({ op: 'setup', args: [{ username: 'kotu', password: '12345678' }] })).error).toBe('Bilinmeyen işlem.')
    const k = await setupCode(); await expect(c.move('http://127.0.0.1', k, { ...(await doc()), users: [{ username: 'a b' }] })).rejects.toThrow(); await expect(c.move('http://127.0.0.1', 'AAAA' + k.slice(4), await doc())).rejects.toThrow('Kurulum kodu')
    now += 2 * 864e5; await expect(c.move('http://127.0.0.1', k, await doc())).rejects.toThrow('süresi'); now -= 2 * 864e5
    expect(await c.move('http://127.0.0.1', k.toLowerCase(), await doc())).toBe(2); await expect(c.move('http://127.0.0.1', k, await doc())).rejects.toThrow('zaten var'); await expect(q('select yaprak.kurulum_kodu()')).rejects.toThrow('zaten var'); await c.probe('http://127.0.0.1')
  })
  it('taşınan kullanıcı eski şifresiyle iki bilgisayardan girer; yetkisiz işlem sunucuda da reddedilir', async () => {
    const a = await moved(), b = pc(); expect(a.state()).toMatchObject({ cloud: true, twoStep: false, user: { username: 'admin', emailOk: true } }); await b.login('AYSE', 'ayse-sifre-1'); await expect(b.list()).rejects.toThrow('yönetici'); await expect(b.save({ username: 'kotu', role: 'yonetici', active: true, password: '12345678', isNew: true })).rejects.toThrow('yönetici'); await expect(b.mailGet()).rejects.toThrow('yönetici')
    await a.save({ username: 'mehmet', name: 'Mehmet', role: 'kullanici', active: true, password: 'gecici-123', isNew: true, email: '' }); const d = pc(); expect((await d.login('mehmet', 'gecici-123')).user.mustChange).toBe(true); expect(d.signedIn()).toBe(false); await d.password('gecici-123', 'benim-sifrem'); expect(d.signedIn()).toBe(true); expect((await a.list()).map((u: any) => u.username)).toEqual(['admin', 'ayse', 'mehmet'])
    for (const t of [undefined, 'uydurma', "' or 1=1 --"]) expect((await raw({ op: 'list', args: [], token: t })).error).toContain('yönetici')
    expect(JSON.stringify(await raw({ op: 'state' }))).not.toContain('admin')
  })
  it('izleyici yetkisi sunucuda açılır, girer, yönetim yapamaz; tanınmayan yetki reddedilir', async () => {
    const a = await moved(), b = pc(); await a.save({ username: 'denetci', name: 'Denetçi', role: 'izleyici', active: true, password: 'gecici-123', isNew: true, email: '' })
    expect((await b.login('denetci', 'gecici-123')).user).toMatchObject({ role: 'izleyici', mustChange: true }); await b.password('gecici-123', 'denetci-sifre-1'); expect(b.signedIn()).toBe(true); await expect(b.list()).rejects.toThrow('yönetici')
    await expect(a.save({ username: 'x-y', name: 'X', role: 'patron', active: true, password: 'gecici-123', isNew: true, email: '' })).rejects.toThrow('Yetki geçersiz')
  })
  it('kapatılan, silinen ya da şifresi sıfırlanan hesap diğer bilgisayarda düşer', async () => {
    const a = await moved(), b = pc(), ayse = { username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, password: '', isNew: false }; await b.login('ayse', 'ayse-sifre-1'); await b.refresh(); expect(b.ended()).toBe(0)
    await a.save({ ...ayse, password: 'yeni-gecici-1' }); await b.refresh(); expect(b.ended()).toBe(1); expect(b.signedIn()).toBe(false); await b.login('ayse', 'yeni-gecici-1'); await a.save({ ...ayse, active: false }); await b.refresh(); expect(b.ended()).toBe(2); await expect(b.login('ayse', 'yeni-gecici-1')).rejects.toThrow('kapatılmış'); await a.remove('ayse'); expect(await q('select * from yaprak.oturumlar')).toHaveLength(1)
  })
  it('oturum 12 saatte biter, çıkış anahtarı siler', async () => { const a = await moved(); now += 13 * 36e5; await expect(a.list()).rejects.toThrow('yönetici'); const b = pc(); await b.login('admin', 'cok-gizli-1'); expect(await q('select * from yaprak.oturumlar')).toHaveLength(1); b.logout(); await expect.poll(async () => (await q('select * from yaprak.oturumlar')).length).toBe(0) })
  it('yanlış denemeler bütün bilgisayarlarda birlikte sayılır', async () => { const a = await moved(); a.logout(); const r = await Promise.allSettled(Array.from({ length: 8 }, () => pc().login('admin', 'yanlis-sifre'))); expect(r.filter(x => x.status === 'rejected' && /Çok fazla/.test(String(x.reason)))).toHaveLength(3); await expect(pc().login('admin', 'cok-gizli-1')).rejects.toThrow('Çok fazla') })
  it('kod sorma açılınca doğrulanmamış açık oturum düşer, kullanıcı doğrulamadan giremez', async () => {
    const a = await moved(), b = pc(); await b.login('ayse', 'ayse-sifre-1'); expect(b.signedIn()).toBe(true); await a.mailSave({ ...gmail, password: 'x' }); await a.twoStep(true)
    await b.refresh(); expect(b.state().user).toBeNull(); expect(b.ended()).toBe(1); await b.login('ayse', 'ayse-sifre-1'); expect(b.state().user).toMatchObject({ mustVerify: true }); expect(b.signedIn()).toBe(false); await b.refresh(); expect(b.state().user).toMatchObject({ mustVerify: true }); expect(b.ended()).toBe(1)
    // Adresi doğrulanmamış yönetici posta çalışmazken kurtarma koduyla girer; sonraki istekte de içeridedir
    await a.save({ username: 'can', name: 'Can', role: 'yonetici', active: true, password: 'gecici-123', isNew: true, email: '' }); m.fail = 'Posta gitmedi.'; const c = pc(); await c.recover('aaaa-bbbb-cccc-dddd-eeee', 'can', 'kurtuldu-1'); expect(c.signedIn()).toBe(true); await c.refresh(); expect(await c.list()).toHaveLength(3); c.logout(); await c.login('can', 'kurtuldu-1'); expect(c.signedIn()).toBe(false); m.fail = ''
    await b.emailStart('ayse@ornek.com', 'ayse-sifre-1'); await b.emailDone(code()); expect(b.signedIn()).toBe(true); expect(b.file().offline).toEqual({})
  })
  it('posta ayarı sunucuda gizli durur; kodla giriş ve şifre yenileme çalışır', async () => {
    const a = await moved(); await expect(a.mailSave({ ...gmail, port: 587, security: 'starttls', password: 'x' })).rejects.toThrow('587'); m.fail = 'Gmail kabul etmedi.'; await expect(a.mailSave({ ...gmail, password: 'ab cd' })).rejects.toThrow('kabul etmedi'); expect(await a.mailGet()).toBeNull(); m.fail = ''
    await a.mailSave({ ...gmail, password: 'ab cd' }); expect(box.at(-1)!.pass).toBe('abcd'); await a.mailSave({ ...gmail, password: '' }); expect(box.at(-1)!.pass).toBe('abcd'); expect(await q('select * from vault.secrets')).toHaveLength(1); expect(JSON.stringify(await a.mailGet())).not.toContain('abcd'); expect(JSON.stringify(await q('select posta from yaprak.ayar'))).not.toContain('abcd'); expect(a.state().mail).toBe(true)
    await a.twoStep(true); expect(a.file().offline).toEqual({}); a.logout(); const b = pc(); expect(await b.login('ben@ornek.com', 'cok-gizli-1')).toEqual({ sentTo: 'b***@ornek.com' }); expect(b.signedIn()).toBe(false); await expect(b.list()).rejects.toThrow('yönetici'); await expect(b.loginCode('1')).rejects.toThrow('Kod yanlış'); await b.loginCode(code()); expect(b.signedIn()).toBe(true)
    now += 61000; const c = pc(); await c.forgot('admin'); await c.forgotCheck('admin', code()); expect(c.signedIn()).toBe(false); await c.forgotDone('admin', code(), 'yepyeni-1'); expect(c.signedIn()).toBe(true); await b.refresh(); expect(b.ended()).toBe(1)
    now += 61000; m.fail = 'Posta sunucusuna ulaşılamadı.'; await expect(pc().login('admin', 'yepyeni-1')).rejects.toThrow('ulaşılamadı'); expect(await q("select * from yaprak.kodlar where anahtar = 'giris:admin'")).toHaveLength(0)
    const d = pc(); expect((await d.recover('aaaa-bbbb-cccc-dddd-eeee', 'admin', 'kurtuldu-1')).code).toMatch(/^\w{4}-/); await d.mailClear(); expect(d.state()).toMatchObject({ mail: false, twoStep: false }); expect(await q('select * from vault.secrets')).toHaveLength(0)
  })
  it('internet yokken bu bilgisayarda girmiş kullanıcı 14 gün girebilir, yönetim yapamaz', async () => {
    const a = await moved(), b = pc(); a.logout(); down = true; await expect(b.login('admin', 'cok-gizli-1')).rejects.toThrow('ulaşılamadı'); await expect(a.login('admin', 'yanlis-1')).rejects.toThrow('yanlış'); expect((await a.login('ben@ornek.com', 'cok-gizli-1')).user.offline).toBe(true); expect(a.signedIn()).toBe(true); await expect(a.list()).rejects.toThrow('İnternetsiz'); await a.refresh(); expect(a.ended()).toBe(0)
    a.logout(); now += 15 * 864e5; await expect(a.login('admin', 'cok-gizli-1')).rejects.toThrow('14 günde'); expect(JSON.stringify(a.file())).not.toContain('cok-gizli-1')
  })
  it('sunucuda değişen şifre internetsiz girişten de düşer', async () => { const a = await moved(), b = pc(); await b.login('ayse', 'ayse-sifre-1'); b.logout(); await a.save({ username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, password: 'yeni-gecici-1', isNew: false }); await expect(b.login('ayse', 'ayse-sifre-1')).rejects.toThrow('yanlış'); down = true; await expect(b.login('ayse', 'ayse-sifre-1')).rejects.toThrow('ulaşılamadı') })
  it('bozuk istek ve sunucu hatası ayrıntı sızdırmaz', async () => {
    expect((await raw('{')).error).toContain('anlaşılamadı'); expect((await raw({ op: 'constructor' })).error).toContain('Bilinmeyen'); expect((await raw({ op: 'x'.repeat(600000) })).error).toContain('büyük'); expect((await raw({ op: 'save', args: [null] })).error).toContain('beklenmeyen'); server = createServer({ tx: async () => { throw new Error('password authentication failed for postgres') }, log: () => {} }); expect((await raw({ op: 'state' })).error).not.toContain('postgres')
  })
  it('anon ve authenticated rolleri tabloları göremez', async () => { for (const r of ['anon', 'authenticated']) { await q(`do $$ begin create role ${r}; exception when duplicate_object then null; end $$`); const [x] = await q(`select has_schema_privilege('${r}', 'yaprak', 'usage') u, has_function_privilege('${r}', 'yaprak.kurulum_kodu()', 'execute') f, has_table_privilege('${r}', 'yaprak.hesaplar', 'select') t`); expect(x).toEqual({ u: false, f: false, t: false }) } })
})
