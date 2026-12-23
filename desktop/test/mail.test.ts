import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error düz JavaScript modülü
import { checkConfig, sendMail } from '../electron/mail.cjs'
// @ts-expect-error düz JavaScript modülü
import { smtpServer } from './smtp.mjs'

const conf = (port: number, security = 'yok') => checkConfig({ host: '127.0.0.1', port, security, user: 'yaprak@ornek.com', from: '' }), msg = { to: 'ayse@ornek.com', subject: 'Yaprak doğrulama kodu', text: 'Şifreniz için kod: 123456' }
describe('posta gönderimi', () => {
  it('postayı gönderir, yanlış şifreyi ve kapalı sunucuyu Türkçe açıklar', async () => {
    const s = await smtpServer({ pass: 'dogru' }); await sendMail(conf(s.port), 'dogru', msg); expect(s.mails[0]).toMatchObject({ to: 'ayse@ornek.com' }); expect(s.mails[0].text).toContain('Şifreniz için kod: 123456')
    await expect(sendMail(conf(s.port), 'yanlis', msg)).rejects.toThrow('kabul etmedi'); await expect(sendMail(conf(s.port, 'starttls'), 'dogru', msg)).rejects.toThrow('Güvenli bağlantı kurulamadı'); expect(s.mails).toHaveLength(1)
    s.close(); await expect(sendMail(conf(s.port), 'dogru', msg)).rejects.toThrow('ulaşılamadı')
  })
  it('güvenilmeyen sertifikaya şifre göndermez', async () => {
    const d = mkdtempSync(join(tmpdir(), 'yaprak-')); execSync('openssl req -x509 -newkey rsa:2048 -nodes -keyout k.pem -out c.pem -days 2 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1', { cwd: d, stdio: 'ignore' })
    const s = await smtpServer({ key: readFileSync(join(d, 'k.pem')), cert: readFileSync(join(d, 'c.pem')) }); await expect(sendMail(conf(s.port, 'tls'), 'dogru', msg)).rejects.toThrow('sertifikasına güvenilmiyor'); expect(s.mails).toHaveLength(0); s.close()
  })
  it('hatalı ayarı reddeder', () => { expect(() => checkConfig({ host: 'a b', port: 587, security: 'tls' })).toThrow('sunucusunun adını'); expect(() => checkConfig({ host: 'smtp.x.com', port: 0, security: 'tls' })).toThrow('Bağlantı noktası'); expect(() => checkConfig({ host: 'smtp.x.com', port: 465, security: 'tls', user: 'ayse' })).toThrow('Gönderen adresi') })
})
