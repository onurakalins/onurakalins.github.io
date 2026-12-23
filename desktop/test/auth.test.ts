import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error düz JavaScript modülü
import { createAuth } from '../electron/auth.cjs'

const fresh = () => { const file = join(mkdtempSync(join(tmpdir(), 'yaprak-')), 'kullanicilar.json'), t = { now: 1e12 }; return { file, t, open: () => createAuth({ file: () => file, write: writeFileSync, now: () => t.now }) } }
const boss = { username: 'admin', name: 'Yönetici', password: 'cok-gizli-1' }, worker = { username: 'ayse', name: 'Ayşe', role: 'kullanici', active: true, password: 'gecici-123', isNew: true }

describe('kullanıcı hesapları', () => {
  it('ilk açılışta yönetici oluşturulur, şifre dosyaya açık yazılmaz', async () => {
    const f = fresh(), a = f.open(); expect(a.state()).toMatchObject({ setup: true, user: null })
    const r = await a.setup(boss); expect(r.user.role).toBe('yonetici'); expect(r.code).toMatch(/^(\w{4}-){4}\w{4}$/)
    const text = readFileSync(f.file, 'utf8'); expect(text).not.toContain(boss.password); expect(text).not.toContain(r.code)
    await expect(a.setup(boss)).rejects.toThrow('zaten var')
    const b = f.open(); expect(b.state()).toMatchObject({ setup: false, user: null, last: 'admin' })
    await expect(b.login('admin', 'yanlis-sifre')).rejects.toThrow('yanlış'); expect((await b.login(' ADMİN ', boss.password)).username).toBe('admin')
  })
  it('yönetici kullanıcı açar, kullanıcı ilk girişte şifresini değiştirir ve yönetime giremez', async () => {
    const a = fresh().open(); await a.setup(boss); await a.save(worker); await expect(a.save(worker)).rejects.toThrow('zaten var')
    await expect(a.save({ ...worker, username: 'ali veli' })).rejects.toThrow('Kullanıcı adı'); await expect(a.save({ ...worker, username: 'ali', password: '123' })).rejects.toThrow('8 karakter')
    a.logout(); expect(() => a.list()).toThrow('yönetici')
    expect((await a.login('ayse', 'gecici-123')).mustChange).toBe(true); expect(() => a.list()).toThrow('yönetici'); await expect(a.save({ ...worker, username: 'x-yeni' })).rejects.toThrow('yönetici')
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
})
