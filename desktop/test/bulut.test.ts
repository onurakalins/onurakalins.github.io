import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AUTH_SCHEMA, fakeAuth } from './sahte-auth'
// @ts-expect-error düz JavaScript modülü
import { hash } from '../electron/auth-core.cjs'
// @ts-expect-error düz JavaScript modülü
import { cleanUrl, createCloud } from '../electron/bulut.cjs'
// @ts-expect-error düz JavaScript modülü
import { createServer } from '../supabase/functions/yaprak-hesap/sunucu.js'
// @ts-expect-error düz JavaScript modülü
import { outputs } from '../supabase/olustur.mjs'
// @ts-expect-error düz JavaScript modülü
import { authConfig, templates } from '../supabase/sablonlar.mjs'

type Q = (t: string, p?: unknown[]) => Promise<any[]>
// PG_URL ve AUTH_URL verilirse gerçek Supabase Auth ile çalışır (README)
const REAL = process.env.AUTH_URL, START = REAL ? Date.now() : Date.parse('2026-12-23T12:00:00Z')
let db: { q: Q; tx: (fn: (q: Q) => Promise<unknown>) => Promise<any>; end: () => Promise<unknown>; exec: (t: string) => Promise<unknown> }, now = 0, down = false, auth: { fetch: typeof fetch; sessions: () => Promise<number> }
const box: { to: string; text: string }[] = [], m = { fail: '' }, logs: unknown[] = []
const q: Q = (t, p) => db.q(t, p)
const mails = () => REAL ? readFileSync(process.env.AUTH_MAILS!, 'utf8').trim().split('\n').map(x => JSON.parse(x) as string).map(x => ({ to: /^To: (.*)$/m.exec(x)![1].trim(), text: x.replace(/=\r\n/g, '').split('\r\n\r\n').slice(1).join('').replace(/<style.*?<\/style>|#[0-9a-f]{6}/gs, '') })) : box
const code = (to: string) => { const t = mails().filter(x => x.to === to).at(-1)!.text; return /(?:>|kod )(\d{6})(?:<|$)/.exec(t)![1] }
const setupCode = async () => { const c = (await q('select yaprak.kurulum_kodu() as k'))[0].k; await q('update yaprak.ayar set kurulum_bitis = $1::text::timestamptz', [new Date(now + 864e5).toISOString()]); return c }
let server: (r: Request) => Promise<Response>, pw: Record<string, string>
const pc = () => { let file: any = null, ended = 0; const c = createCloud({ url: () => 'http://127.0.0.1', read: () => file ?? {}, write: (x: any) => { file = structuredClone(x) }, now: () => now, onEnd: () => { ended++ }, fetch: async (u: string, o: any) => { if (down) throw new TypeError('fetch failed'); return server(new Request(u, { method: o.method, headers: o.headers, body: o.body })) } }); return Object.assign(c, { file: () => file, ended: () => ended }) }
const doc = async () => ({ users: [{ username: 'admin', name: 'Yönetici', role: 'yonetici', active: true, email: 'ben@ornek.com', emailOk: true, createdAt: '2026-12-01T08:00:00.000Z', hash: pw.admin }, { username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, createdAt: '2026-12-02T08:00:00.000Z', hash: pw.ayse }], recovery: { hash: pw.rec }, twoStep: true })
const moved = async () => { await pc().move('http://127.0.0.1', await setupCode(), await doc()); const a = pc(); await a.login('admin', 'cok-gizli-1'); return a }
/** Saati ilerletir; gerçek Auth kendi saatini kullandığı için orada beklenir */
const tick = async () => { if (REAL) { await new Promise(r => setTimeout(r, 1100)); now = Date.now() } else now += 2000 }
const make = () => createServer({ q, tx: (fn: any) => db.tx(fn), url: REAL ?? 'http://auth', anon: process.env.AUTH_ANON ?? 'anon', service: process.env.AUTH_SERVICE ?? 'service', now: () => now, log: (...x: unknown[]) => logs.push(x),
  fetch: async (u: string, o: any) => m.fail && /\/(otp|recover)$/.test(u) ? new Response(JSON.stringify({ error_code: 'unexpected_failure', msg: m.fail }), { status: 500 }) : auth.fetch(u, o) })

beforeAll(async () => {
  if (process.env.PG_URL) { const { default: postgres } = await import('postgres'), sql = postgres(process.env.PG_URL, { prepare: false, max: 3, onnotice: () => {} }); db = { q: (a, b = []) => sql.unsafe(a, b as any) as any, tx: fn => sql.begin(t => fn((a, b = []) => t.unsafe(a, b as any) as any)) as any, end: () => sql.end(), exec: t => sql.unsafe(t) }; await db.exec('drop schema if exists yaprak cascade') }
  else { const p = new PGlite(); db = { q: async (a, b) => (await p.query(a, b as any)).rows as any, tx: fn => p.transaction(async t => { const x: Q = async (a, b) => (await t.query(a, b as any)).rows as any; open = x; try { return await fn(x) } finally { open = null } }) as any, end: () => p.close(), exec: t => p.exec(t) } }
  if (!REAL) await db.exec(AUTH_SCHEMA)
  await db.exec("do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$")
  for (const f of ['20261223110000_yaprak_hesaplar', '20261223130000_yaprak_kurtarma_oturumu', '20270101120000_yaprak_izleyici', '20270102090000_yaprak_supabase_auth']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
  pw = { admin: await hash('cok-gizli-1'), ayse: await hash('ayse-sifre-1'), rec: await hash('AAAABBBBCCCCDDDDEEEE') }
}, 60000)
afterAll(() => db.end())
beforeEach(async () => {
  now = START; down = false; m.fail = ''; box.length = 0; logs.length = 0; await q('delete from auth.users'); await q('delete from yaprak.hesaplar'); await q('update yaprak.ayar set kurulum_ozet = null, iki_adim = false, iki_adim_zaman = null, kurtarma_yanlis = 0, kurtarma_kilit = null')
  auth = REAL ? { fetch, sessions: async () => (await q('select count(*)::int as n from auth.sessions'))[0].n } : fakeAuth({ q: (a, b) => inTx(a, b), now: () => now, mail: x => { box.push(x) } }); server = make()
})
// PGlite tek bağlantılıdır: işlem açıkken gelen Auth sorgusu aynı işlemden geçmeli, yoksa birbirini bekler
let open: Q | null = null
const inTx: Q = (a, b) => (open ?? q)(a, b)
const raw = async (b: unknown) => (await server(new Request('http://x', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }))).json()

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
    const a = await moved(), b = pc(); expect(a.state()).toMatchObject({ cloud: true, twoStep: false, mail: true, user: { username: 'admin', emailOk: true } }); await b.login('AYSE', 'ayse-sifre-1'); await expect(b.list()).rejects.toThrow('yönetici'); await expect(b.save({ username: 'kotu', role: 'yonetici', active: true, password: '12345678', isNew: true })).rejects.toThrow('yönetici')
    await a.save({ username: 'mehmet', name: 'Mehmet', role: 'kullanici', active: true, password: 'gecici-123', isNew: true, email: '' }); const d = pc(); expect((await d.login('mehmet', 'gecici-123')).user).toMatchObject({ mustChange: true, email: '' }); expect(d.signedIn()).toBe(false); await expect(d.password('yanlis-sifre', 'benim-sifrem')).rejects.toThrow('Şu anki şifre'); await d.password('gecici-123', 'benim-sifrem'); expect(d.signedIn()).toBe(true); expect((await a.list()).map((u: any) => u.username)).toEqual(['admin', 'ayse', 'mehmet'])
    for (const t of [undefined, 'uydurma', "' or 1=1 --", 'y.e30', `y.${Buffer.from('{"a":"x.e30.y"}').toString('base64url')}`]) expect((await raw({ op: 'list', args: [], token: t })).error).toContain('yönetici')
    expect(JSON.stringify(await raw({ op: 'state' }))).not.toContain('admin')
  })
  it('eski tablodaki hesaplar ilk istekte Auth\'a geçer, şifre ilk doğru girişte yazılır', async () => {
    await q("insert into yaprak.hesaplar (kullanici_adi, ad, yetki, eposta, sifre_ozet) values ('admin', 'Y', 'yonetici', 'ben@ornek.com', $1), ('ayse', 'A', 'kullanici', null, $2)", [pw.admin, pw.ayse]); await q("update yaprak.hesaplar set etkin = false where kullanici_adi = 'ayse'")
    const r = await Promise.all([pc().probe('http://127.0.0.1'), pc().probe('http://127.0.0.1')]); expect(r).toHaveLength(2); expect(await q('select * from yaprak.hesaplar')).toHaveLength(0); expect(await q('select * from auth.users')).toHaveLength(2)
    const a = pc(); await expect(a.login('admin', 'yanlis-sifre')).rejects.toThrow('yanlış'); await a.login('ben@ornek.com', 'cok-gizli-1'); expect((await q("select eski_ozet from yaprak.profiller where kullanici_adi = 'admin'"))[0].eski_ozet).toBeNull(); a.logout(); await a.login('admin', 'cok-gizli-1'); expect(a.signedIn()).toBe(true); expect(await a.list()).toMatchObject([{ emailOk: false }, { active: false, email: '' }])
    await expect(pc().login('ayse', 'ayse-sifre-1')).rejects.toThrow('kapatılmış')
  })
  it('izleyici yetkisi sunucuda açılır, girer, yönetim yapamaz; tanınmayan yetki reddedilir', async () => {
    const a = await moved(), b = pc(); await a.save({ username: 'denetci', name: 'Denetçi', role: 'izleyici', active: true, password: 'gecici-123', isNew: true, email: '' })
    expect((await b.login('denetci', 'gecici-123')).user).toMatchObject({ role: 'izleyici', mustChange: true }); await b.password('gecici-123', 'denetci-sifre-1'); expect(b.signedIn()).toBe(true); await expect(b.list()).rejects.toThrow('yönetici')
    await expect(a.save({ username: 'x-y', name: 'X', role: 'patron', active: true, password: 'gecici-123', isNew: true, email: '' })).rejects.toThrow('Yetki geçersiz')
  })
  it('yönetici hesapları düzenler; son yönetici, kendi hesabı ve aynı adres korunur', async () => {
    const a = await moved(), ben = { username: 'admin', name: 'Yönetici', role: 'yonetici', active: true, password: '', isNew: false }, ayse = { username: 'ayse', name: 'Ayşe K', role: 'kullanici', active: true, password: '', isNew: false }
    await expect(a.save({ ...ben, role: 'kullanici' })).rejects.toThrow('Son yönetici'); await expect(a.save({ ...ben, email: 'baska@ornek.com' })).rejects.toThrow('E-posta bölümünden'); await expect(a.remove('admin')).rejects.toThrow('Kendi'); await expect(a.save({ ...ayse, email: 'BEN@ornek.com' })).rejects.toThrow('başka bir hesapta')
    expect((await a.save({ ...ayse, role: 'yonetici', email: 'Ayse@Ornek.com' }))[1]).toMatchObject({ name: 'Ayşe K', role: 'yonetici', email: 'ayse@ornek.com', emailOk: false }); expect((await a.save({ ...ayse, email: '' }))[1].email).toBe(''); await pc().login('ayse', 'ayse-sifre-1'); await expect(a.save({ ...ayse, isNew: true, password: 'gecici-123' })).rejects.toThrow('zaten var'); await expect(a.save({ ...ayse, password: 'ş'.repeat(40) })).rejects.toThrow('çok uzun')
  })
  it('kapatılan, silinen ya da şifresi sıfırlanan hesap diğer bilgisayarda düşer', async () => {
    const a = await moved(), b = pc(), ayse = { username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, password: '', isNew: false }; await b.login('ayse', 'ayse-sifre-1'); await b.refresh(); expect(b.ended()).toBe(0)
    await a.save({ ...ayse, password: 'yeni-gecici-1' }); await b.refresh(); expect(b.ended()).toBe(1); expect(b.signedIn()).toBe(false); await b.login('ayse', 'yeni-gecici-1'); await a.save({ ...ayse, active: false }); await b.refresh(); expect(b.ended()).toBe(2); await expect(b.login('ayse', 'yeni-gecici-1')).rejects.toThrow('kapatılmış'); await a.remove('ayse'); expect(await q('select * from auth.users')).toHaveLength(1); expect(await auth.sessions()).toBe(1)
  })
  it('oturum kendiliğinden yenilenir, 12 saatte biter, çıkış onu siler', async () => { const a = await moved(); now += 2 * 36e5; expect(await a.list()).toHaveLength(2); now += 11 * 36e5; await expect(a.list()).rejects.toThrow('yönetici'); now = START; expect(await auth.sessions()).toBe(0); const b = pc(); await b.login('admin', 'cok-gizli-1'); expect(await auth.sessions()).toBe(1); b.logout(); await expect.poll(auth.sessions).toBe(0) })
  it('yanlış denemeler bütün bilgisayarlarda birlikte sayılır', async () => { const a = await moved(); a.logout(); const r = await Promise.allSettled(Array.from({ length: 8 }, () => pc().login('admin', 'yanlis-sifre'))); expect(r.filter(x => x.status === 'rejected' && /Çok fazla/.test(String(x.reason)))).toHaveLength(3); await expect(pc().login('admin', 'cok-gizli-1')).rejects.toThrow('Çok fazla'); now += 31000; await pc().login('admin', 'cok-gizli-1') })
  it('kod sorma açılınca doğrulanmamış açık oturum düşer, kullanıcı doğrulamadan giremez', async () => {
    const a = await moved(), b = pc(); await b.login('ayse', 'ayse-sifre-1'); expect(b.signedIn()).toBe(true); await tick(); await a.twoStep(true); await a.refresh(); expect(a.signedIn()).toBe(true)
    await b.refresh(); expect(b.state().user).toBeNull(); expect(b.ended()).toBe(1); await tick(); await b.login('ayse', 'ayse-sifre-1'); expect(b.state().user).toMatchObject({ mustVerify: true }); expect(b.signedIn()).toBe(false); await b.refresh(); expect(b.state().user).toMatchObject({ mustVerify: true }); expect(b.ended()).toBe(1)
    // Adresi doğrulanmamış yönetici posta çalışmazken kurtarma koduyla girer; sonraki istekte de içeridedir
    await a.save({ username: 'can', name: 'Can', role: 'yonetici', active: true, password: 'gecici-123', isNew: true, email: '' }); const c = pc(); await expect(c.recover('yanlis', 'can', 'kurtuldu-1')).rejects.toThrow('Kurtarma kodu'); expect((await c.recover('aaaa-bbbb-cccc-dddd-eeee', 'can', 'kurtuldu-1')).code).toMatch(/^\w{4}-/); expect(c.signedIn()).toBe(true); await c.refresh(); expect(await c.list()).toHaveLength(3); c.logout(); await c.login('can', 'kurtuldu-1'); expect(c.signedIn()).toBe(false); await expect(c.recover('aaaa-bbbb-cccc-dddd-eeee', 'can', 'kurtuldu-2')).rejects.toThrow('Kurtarma kodu')
    await expect(b.emailStart('ayse@ornek.com', 'yanlis-sifre')).rejects.toThrow('Şu anki şifre'); expect(await b.emailStart('ayse@ornek.com', 'ayse-sifre-1')).toBe('a***@ornek.com'); await expect(b.emailDone('12')).rejects.toThrow('Kod yanlış'); await b.emailDone(code('ayse@ornek.com')); expect(b.signedIn()).toBe(true); expect(b.file().offline).toEqual({})
  })
  it('girişte kod sorulur; kod şifre olmadan ya da beş yanlıştan sonra geçmez', async () => {
    const a = await moved(); await tick(); await a.twoStep(true); expect(a.file().offline).toEqual({}); a.logout(); await tick(); const b = pc(); expect(await b.login('ben@ornek.com', 'cok-gizli-1')).toEqual({ sentTo: 'b***@ornek.com' }); expect(b.signedIn()).toBe(false); await expect(b.list()).rejects.toThrow('yönetici'); await expect(pc().loginCode(code('ben@ornek.com'))).rejects.toThrow('Önce kullanıcı'); await expect(b.loginCode('1')).rejects.toThrow('Kod yanlış'); await b.loginCode(code('ben@ornek.com')); expect(b.signedIn()).toBe(true); await b.refresh(); expect(b.signedIn()).toBe(true); expect(await b.list()).toHaveLength(2)
    now += 61000; const c = pc(); await c.login('admin', 'cok-gizli-1'); for (let i = 0; i < 5; i++) await expect(c.loginCode('1')).rejects.toThrow('Kod yanlış'); await expect(c.loginCode(code('ben@ornek.com'))).rejects.toThrow('çok kez')
    now += 61000; m.fail = 'Error sending magic link email'; await expect(c.login('admin', 'cok-gizli-1')).rejects.toThrow('SMTP')
  })
  it('unutulan şifre postadaki kodla yenilenir, diğer oturumlar düşer', async () => {
    const b = await moved(), c = pc(); await c.forgot('yok@ornek.com'); await c.forgot('ayse'); expect(c.state().user).toBeNull(); await expect(c.forgotCheck('yok@ornek.com', '123456')).rejects.toThrow('Kod yanlış')
    await c.forgot('ben@ornek.com'); const k = code('ben@ornek.com'); await expect(c.forgotCheck('ben@ornek.com', k === '000000' ? '111111' : '000000')).rejects.toThrow('Kod yanlış'); await c.forgotCheck('ben@ornek.com', k); expect(c.signedIn()).toBe(false); await expect(c.list()).rejects.toThrow('yönetici'); await expect(c.forgotDone('ben@ornek.com', k, 'kisa')).rejects.toThrow('8 karakter')
    // Yeni şifre beğenilmezse aynı pencerede yeniden denenir; kod ikinci kez harcanmaz
    await c.forgotCheck('ben@ornek.com', k); await c.forgotDone('ben@ornek.com', k, 'yepyeni-1'); expect(c.signedIn()).toBe(true); expect(await c.list()).toHaveLength(2); await b.refresh(); expect(b.ended()).toBe(1); await expect(pc().login('admin', 'cok-gizli-1')).rejects.toThrow('yanlış'); await pc().login('admin', 'yepyeni-1')
    await expect(pc().forgotDone('ben@ornek.com', k, 'baska-sifre-1')).rejects.toThrow('Kod yanlış'); now += 61000; m.fail = 'Error sending recovery email'; await expect(pc().forgot('admin')).rejects.toThrow('SMTP')
  })
  it('Auth\'tan önceki şifresini unutan kullanıcı da kodla yeniler', async () => { await pc().move('http://127.0.0.1', await setupCode(), await doc()); const c = pc(); await c.forgot('admin'); await c.forgotCheck('admin', code('ben@ornek.com')); await c.forgotDone('admin', code('ben@ornek.com'), 'yepyeni-1'); c.logout(); await expect(c.login('admin', 'cok-gizli-1')).rejects.toThrow('yanlış'); await c.login('admin', 'yepyeni-1'); expect(c.signedIn()).toBe(true) })
  it('doğrulanmış adres, yeni adrese gelen kodla değişir; kod yazılmadan eskisi geçerlidir', async () => {
    const a = await moved(); await a.emailStart('yeni@ornek.com', 'cok-gizli-1'); expect(a.state().user.email).toBe('ben@ornek.com'); expect((await a.list())[0].email).toBe('ben@ornek.com'); expect(await a.emailDone(code('yeni@ornek.com'))).toMatchObject({ email: 'yeni@ornek.com', emailOk: true }); expect((await a.list())[0].email).toBe('yeni@ornek.com'); await pc().login('yeni@ornek.com', 'cok-gizli-1'); await expect(pc().login('ben@ornek.com', 'cok-gizli-1')).rejects.toThrow('yanlış')
  })
  it('yanlış yazılmış, doğrulanmamış adres posta hesabı olmadan da şifreyle düzelir', async () => {
    const d = await doc(); d.users[0].emailOk = false; await pc().move('http://127.0.0.1', await setupCode(), d); const a = pc(); await a.login('admin', 'cok-gizli-1'); m.fail = 'Error sending magic link email'
    await expect(a.emailStart('dogru@ornek.com', 'yanlis-sifre')).rejects.toThrow('Şu anki şifre'); expect((await a.list())[0].email).toBe('ben@ornek.com'); await expect(a.emailStart('dogru@ornek.com', 'cok-gizli-1')).rejects.toThrow('kaydedildi, ama doğrulama kodu gönderilemedi'); expect(a.state().user).toMatchObject({ email: 'dogru@ornek.com', emailOk: false }); expect((await a.list())[0].email).toBe('dogru@ornek.com')
    await expect(pc().login('ben@ornek.com', 'cok-gizli-1')).rejects.toThrow('yanlış'); await pc().login('dogru@ornek.com', 'cok-gizli-1'); m.fail = ''; await a.emailStart('dogru@ornek.com', ''); expect(await a.emailDone(code('dogru@ornek.com'))).toMatchObject({ emailOk: true })
  })
  it('internet yokken bu bilgisayarda girmiş kullanıcı 14 gün girebilir, yönetim yapamaz', async () => {
    const a = await moved(), b = pc(); a.logout(); down = true; await expect(b.login('admin', 'cok-gizli-1')).rejects.toThrow('ulaşılamadı'); await expect(a.login('admin', 'yanlis-1')).rejects.toThrow('yanlış'); expect((await a.login('ben@ornek.com', 'cok-gizli-1')).user.offline).toBe(true); expect(a.signedIn()).toBe(true); await expect(a.list()).rejects.toThrow('İnternetsiz'); await a.refresh(); expect(a.ended()).toBe(0)
    a.logout(); now += 15 * 864e5; await expect(a.login('admin', 'cok-gizli-1')).rejects.toThrow('14 günde'); expect(JSON.stringify(a.file())).not.toContain('cok-gizli-1')
  })
  it('sunucuda değişen şifre internetsiz girişten de düşer', async () => { const a = await moved(), b = pc(); await b.login('ayse', 'ayse-sifre-1'); b.logout(); await a.save({ username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, password: 'yeni-gecici-1', isNew: false }); await expect(b.login('ayse', 'ayse-sifre-1')).rejects.toThrow('yanlış'); down = true; await expect(b.login('ayse', 'ayse-sifre-1')).rejects.toThrow('ulaşılamadı') })
  it('bozuk istek ve sunucu hatası ayrıntı sızdırmaz', async () => {
    expect((await raw('{')).error).toContain('anlaşılamadı'); expect((await raw({ op: 'constructor' })).error).toContain('Bilinmeyen'); expect((await raw({ op: 'x'.repeat(600000) })).error).toContain('büyük'); const r = await raw({ op: 'login', args: [{}, null] }); expect(r.error).toContain('yanlış'); expect(JSON.stringify(r)).not.toMatch(/service|anon/)
    server = createServer({ q: async () => { throw new Error('password authentication failed for postgres') }, log: () => {} }); expect((await raw({ op: 'state' })).error).toContain('beklenmeyen')
  })
  it('anon ve authenticated rolleri tabloları göremez', async () => { for (const r of ['anon', 'authenticated']) { const [x] = await q(`select has_schema_privilege('${r}', 'yaprak', 'usage') u, has_function_privilege('${r}', 'yaprak.kurulum_kodu()', 'execute') f, has_table_privilege('${r}', 'yaprak.profiller', 'select') t`); expect(x).toEqual({ u: false, f: false, t: false }) } })
  it('posta şablonları eksiksiz; kod postalarında bağlantı, hiçbirinde resim ve dış kaynak yok', () => {
    expect(templates).toHaveLength(13); const c = authConfig() as Record<string, unknown>; expect(c).toMatchObject({ disable_signup: true, mailer_otp_length: 6, mailer_notifications_password_changed_enabled: true }); expect(c.mailer_templates_recovery_content).toContain('{{ .Token }}')
    for (const t of templates) { expect(t.html).not.toMatch(/<img|<script|src=|undefined/); expect(t.html.match(/\{\{[^}]*\}\}/g) ?? []).toSatisfy((v: string[]) => v.every(x => /^\{\{ \.\w+ \}\}$/.test(x))); if (!/confirmation|invite/.test(t.file)) expect(t.html).not.toContain('href=') }
  })
})
