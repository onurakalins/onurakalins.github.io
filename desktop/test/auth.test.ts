import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error düz JavaScript modülü
import { createAuth } from '../electron/auth.cjs'

const fresh = () => { const file = join(mkdtempSync(join(tmpdir(), 'yaprak-')), 'kullanicilar.json'), t = { now: 1e12 }, box: { to: string; text: string }[] = [], m = { ok: true, fail: '' }
  const mail = { ready: () => m.ok, send: async (x: { to: string; text: string }) => { if (m.fail) throw new Error(m.fail); box.push(x) } }
  return { file, t, box, m, code: () => box.at(-1)!.text.match(/\b\d{6}\b/)![0], open: () => createAuth({ file: () => file, write: writeFileSync, now: () => t.now, mail }) } }
const boss = { username: 'admin', name: 'Yönetici', password: 'cok-gizli-1' }, worker = { username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, password: 'gecici-123', isNew: true }

describe('kullanıcı hesapları', () => {
  it('ilk açılışta yönetici oluşturulur, şifre dosyaya açık yazılmaz', async () => {
    const f = fresh(), a = f.open(); expect(a.state()).toMatchObject({ setup: true, user: null })
    const r = await a.setup(boss); expect(r.user.role).toBe('yonetici'); expect(r.code).toMatch(/^(\w{4}-){4}\w{4}$/)
    const text = readFileSync(f.file, 'utf8'); expect(text).not.toContain(boss.password); expect(text).not.toContain(r.code)
    await expect(a.setup(boss)).rejects.toThrow('zaten var')
    const b = f.open(); expect(b.state()).toMatchObject({ setup: false, user: null, last: 'admin' })
    await expect(b.login('admin', 'yanlis-sifre')).rejects.toThrow('yanlış'); expect((await b.login(' ADMİN ', boss.password)).user!.username).toBe('admin')
  })
  it('yönetici kullanıcı açar, kullanıcı ilk girişte şifresini değiştirir ve yönetime giremez', async () => {
    const a = fresh().open(); await a.setup(boss); await a.save(worker); await expect(a.save(worker)).rejects.toThrow('zaten var')
    await expect(a.save({ ...worker, username: 'ali veli' })).rejects.toThrow('Kullanıcı adı'); await expect(a.save({ ...worker, username: 'ali', password: '123' })).rejects.toThrow('8 karakter')
    a.logout(); expect(() => a.list()).toThrow('yönetici')
    expect((await a.login('ayse', 'gecici-123')).user!.mustChange).toBe(true); expect(() => a.list()).toThrow('yönetici'); await expect(a.save({ ...worker, username: 'x-yeni' })).rejects.toThrow('yönetici')
    expect((await a.password('gecici-123', 'benim-sifrem')).mustChange).toBe(false); a.logout()
    await expect(a.login('ayse', 'gecici-123')).rejects.toThrow('yanlış'); await a.login('ayse', 'benim-sifrem')
  })
  it('son yönetici korunur, kapatılan hesap giremez', async () => {
    const a = fresh().open(); await a.setup(boss); await a.save(worker)
    await expect(a.save({ ...boss, role: 'kullanici', active: true, password: '' })).rejects.toThrow('Son yönetici'); await expect(a.remove('admin')).rejects.toThrow('Kendi')
    await a.save({ ...worker, active: false, password: '', isNew: false }); a.logout(); await expect(a.login('ayse', 'gecici-123')).rejects.toThrow('kapatılmış')
    await a.login('admin', boss.password); expect(await a.remove('ayse')).toHaveLength(1)
  })
  it('çok yanlış denemede bekletir, program yeniden açılsa da sürer', async () => {
    const f = fresh(), a = f.open(); await a.setup(boss); a.logout()
    const r = await Promise.allSettled(Array.from({ length: 8 }, () => a.login('admin', 'yanlis-sifre'))); expect(r.filter(x => x.status === 'rejected' && /Çok fazla/.test(String(x.reason)))).toHaveLength(3)
    await expect(f.open().login('admin', boss.password)).rejects.toThrow('Çok fazla'); f.t.now += 31000; await a.login('admin', boss.password)
  })
  it('kurtarma kodu yöneticiyi açar ve bir kez geçer', async () => {
    const a = fresh().open(), { code } = await a.setup(boss); a.logout()
    await expect(a.recover('AAAA-BBBB-CCCC-DDDD-EEEE', 'admin', 'yeni-sifre-1')).rejects.toThrow('yanlış')
    const r = await a.recover(code.toLowerCase(), 'admin', 'yeni-sifre-1'); expect(r.code).not.toBe(code); a.logout(); await a.login('admin', 'yeni-sifre-1')
    await expect(a.recover(code, 'admin', 'yeni-sifre-2')).rejects.toThrow('yanlış')
  })
  it('bozuk dosya ilk kurulum sayılmaz, yedekten okunur', async () => {
    const f = fresh(), a = f.open(); await a.setup(boss); writeFileSync(f.file, '{bozuk'); await f.open().login('admin', boss.password)
    writeFileSync(f.file, ''); writeFileSync(`${f.file}.yedek`, '[]'); expect(() => f.open().state()).toThrow('okunamadı'); await expect(f.open().setup(boss)).rejects.toThrow('okunamadı')
  })
  it('adres kodla doğrulanır, yeni adres şifre ister, eskisi doğrulanana kadar geçerlidir', async () => {
    const f = fresh(), a = f.open(); await a.setup({ ...boss, email: 'Ben@Ornek.com' }); expect(a.state().user).toMatchObject({ email: 'ben@ornek.com', emailOk: false })
    expect(await a.emailStart('ben@ornek.com')).toBe('b***@ornek.com'); await expect(a.emailDone('12')).rejects.toThrow('Kod yanlış'); await a.emailDone(f.code()); expect(a.state().user.emailOk).toBe(true)
    await expect(a.emailStart('yeni@ornek.com', 'yanlis')).rejects.toThrow('şifre yanlış'); await a.emailStart('yeni@ornek.com', boss.password); expect(a.state().user.email).toBe('ben@ornek.com'); await a.emailDone(f.code()); expect(a.state().user.email).toBe('yeni@ornek.com')
    await expect(a.save({ ...worker, email: 'yeni@ornek.com' })).rejects.toThrow('başka bir hesapta'); await expect(a.save({ ...worker, email: 'a@b.com\nBcc: x@y.com' })).rejects.toThrow('Geçerli')
  })
  it('şifre e-posta koduyla yenilenir; bilinmeyen ya da adressiz hesapta kod gitmez, kod adresi de doğrular', async () => {
    const f = fresh(), a = f.open(); await a.setup({ ...boss, email: 'ben@ornek.com' }); await a.save(worker); a.logout()
    await a.forgot(worker.username); await a.forgot('yok-boyle'); await a.forgot('kotu@ornek.com'); expect(f.box).toHaveLength(0); await expect(a.forgotDone('yok-boyle', '123456', 'yeni-sifre-1')).rejects.toThrow('Kod yanlış')
    await a.forgot('BEN@ornek.com'); const code = f.code(), bad = code === '000000' ? '000001' : '000000'; await expect(a.forgotCheck('ben@ornek.com', bad)).rejects.toThrow('Kod yanlış'); await expect(a.forgotCheck('yok@ornek.com', code)).rejects.toThrow('Kod yanlış'); await a.forgotCheck('ben@ornek.com', code); expect(a.state().user).toBeNull(); await expect(a.forgotDone('admin', code, '123')).rejects.toThrow('8 karakter'); expect(await a.forgotDone('ben@ornek.com', code, 'yeni-sifre-1')).toMatchObject({ username: 'admin', emailOk: true })
    a.logout(); await expect(a.forgotDone('admin', code, 'yeni-sifre-2')).rejects.toThrow('süresi'); await a.login('admin', 'yeni-sifre-1')
  })
  it('kod 10 dakikada ve beş yanlışta biter, art arda istek posta yağdırmaz', async () => {
    const f = fresh(), a = f.open(); await a.setup({ ...boss, email: 'ben@ornek.com' }); await a.emailStart('ben@ornek.com'); await a.emailDone(f.code()); a.logout(); f.box.length = 0
    await a.forgot('admin'); await a.forgot('admin'); expect(f.box).toHaveLength(1); f.t.now += 601000; await expect(a.forgotDone('admin', f.code(), 'yeni-sifre-1')).rejects.toThrow('süresi')
    await a.forgot('admin'); const bad = f.code() === '000000' ? '000001' : '000000'; for (let i = 0; i < 5; i++) await expect(i % 2 ? a.forgotCheck('admin', bad) : a.forgotDone('admin', bad, 'yeni-sifre-1')).rejects.toThrow('Kod yanlış'); await expect(a.forgotDone('admin', f.code(), 'yeni-sifre-1')).rejects.toThrow('çok kez')
    for (let i = 0; i < 3; i++) { f.t.now += 61000; await a.forgot('admin') } f.t.now += 61000; await expect(a.forgot('admin')).rejects.toThrow('çok fazla kod')
  })
  it('iki adımlı giriş kodsuz açılmaz, posta gitmezse kurtarma kodu çalışır', async () => {
    const f = fresh(), a = f.open(), { code } = await a.setup({ ...boss, email: 'ben@ornek.com' }); await expect(a.twoStep(true)).rejects.toThrow('doğrulayın'); await a.emailStart('ben@ornek.com'); await a.emailDone(f.code()); await a.twoStep(true); a.logout()
    expect(await a.login('admin', boss.password)).toEqual({ sentTo: 'b***@ornek.com' }); expect(a.state().user).toBeNull(); await expect(a.emailStart('x@y.com')).rejects.toThrow('giriş'); expect((await a.loginCode(f.code())).user!.username).toBe('admin')
    a.logout(); await expect(a.loginCode('123456')).rejects.toThrow('Önce'); f.t.now += 61000; f.m.fail = 'Posta sunucusuna ulaşılamadı.'; await expect(a.login('admin', boss.password)).rejects.toThrow('ulaşılamadı'); expect(a.state().user).toBeNull()
    await a.recover(code, 'admin', 'yeni-sifre-1'); expect(a.state().user.username).toBe('admin')
  })
  it('kod sorma açıkken adresini doğrulamayan kullanıcı giremez, kodu başka adrese yönlendiremez', async () => {
    const f = fresh(), a = f.open(), { code } = await a.setup({ ...boss, email: 'ben@ornek.com' }); await a.emailStart('ben@ornek.com'); await a.emailDone(f.code()); await a.save({ ...worker, email: 'ayse@ornek.com' }); await a.save({ ...worker, username: 'can', role: 'yonetici' }); await a.twoStep(true); a.logout()
    await a.login('ayse', 'gecici-123'); expect(a.state().user).toMatchObject({ mustChange: true, mustVerify: true }); expect(await a.password('gecici-123', 'benim-sifrem')).toMatchObject({ mustChange: false, mustVerify: true })
    f.box.length = 0; await expect(a.emailStart('kotu@ornek.com', 'benim-sifrem')).rejects.toThrow('kayıtlı adrese'); expect(f.box).toHaveLength(0); await expect(a.emailDone('123456')).rejects.toThrow('süresi'); expect(a.state().user.mustVerify).toBe(true)
    expect(await a.emailStart('ayse@ornek.com')).toBe('a***@ornek.com'); expect(await a.emailDone(f.code())).toMatchObject({ emailOk: true, mustVerify: false }); a.logout(); f.t.now += 61000; expect(await a.login('ayse', 'benim-sifrem')).toEqual({ sentTo: 'a***@ornek.com' }); a.logout()
    // Adresi olmayan yönetici de doğrulamadan yönetim işlemi yapamaz
    await a.login('can', 'gecici-123'); await a.password('gecici-123', 'can-sifresi'); expect(() => a.list()).toThrow('yönetici'); await expect(a.twoStep(false)).rejects.toThrow('yönetici'); await expect(a.emailStart('can@ornek.com', 'yanlis')).rejects.toThrow('şifre yanlış'); await a.emailStart('can@ornek.com', 'can-sifresi'); await a.emailDone(f.code()); expect(a.list()).toHaveLength(3); a.logout()
    f.m.fail = 'Posta sunucusuna ulaşılamadı.'; expect((await a.recover(code, 'admin', 'yeni-sifre-1')).user.mustVerify).toBe(false); await expect(a.save({ username: 'admin', name: '', role: 'yonetici', active: true, password: '', isNew: false, email: 'baska@ornek.com' })).rejects.toThrow('Kendi adresinizi'); await a.twoStep(false); a.logout(); expect((await a.login('can', 'can-sifresi')).user!.mustVerify).toBe(false)
  })
})
