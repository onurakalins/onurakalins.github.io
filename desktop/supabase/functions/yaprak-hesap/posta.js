// Bu dosya supabase/olustur.mjs ile üretilir, elle değiştirmeyin.
import { Buffer } from 'node:buffer'
// Doğrulama kodlarını kurumun kendi posta hesabıyla gönderir. Şifre işletim sisteminin korumasıyla ayrı saklanır.
import tls from 'node:tls'
import nodemailer from 'nodemailer'

const EMAIL = /^[^\s@<>()[\]"',;:\\]+@[^\s@<>()[\]"',;:\\]+\.[^\s@<>()[\]"',;:\\.]{2,}$/
const isEmail = t => typeof t === 'string' && t.length <= 254 && EMAIL.test(t)
/** Kurum içi posta sunucularının sertifikası çoğu zaman yalnızca Windows'un deposundadır. */
const authorities = () => { try { return [...tls.getCACertificates('default'), ...tls.getCACertificates('system')] } catch { return undefined } }

function explain(e, c) {
  const s = `${e?.code ?? ''} ${e?.message ?? e}`
  if (/EAUTH|\b53[045]\b/.test(s)) return /gmail/i.test(c.host) ? 'Gmail kullanıcı adını ya da şifreyi kabul etmedi. Asıl Gmail şifreniz yerine uygulama şifresi yazın.' : `Posta sunucusu kullanıcı adını ya da şifreyi kabul etmedi.${/office365|outlook/i.test(c.host) ? ' SMTP gönderimi kurumunuzda kapalı olabilir, bilgi işlem biriminize sorun.' : ''}`
  if (/certificate|CERT|self-signed|altnames/i.test(s)) return 'Posta sunucusunun güvenlik sertifikasına güvenilmiyor. Bilgi işlem biriminize danışın.'
  if (/EDNS|ENOTFOUND|EAI_AGAIN/.test(s)) return 'Posta sunucusu bulunamadı. İnternet bağlantınızı ve sunucu adını kontrol edin.'
  if (/EENVELOPE/.test(s)) return 'Posta sunucusu gönderen ya da alıcı adresini kabul etmedi.'
  if (/STARTTLS|wrong version number|ssl3|EPROTO|ETLS/i.test(s)) return 'Güvenli bağlantı kurulamadı. Bağlantı noktası ile güvenlik türü birbirine uymuyor olabilir.'
  if (/ECONNECTION|ETIMEDOUT|ESOCKET|ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH/.test(s)) return 'Posta sunucusuna ulaşılamadı. İnternet bağlantınızı, sunucu adını ve bağlantı noktasını kontrol edin.'
  return `Posta gönderilemedi: ${String(e?.message ?? e).split('\n')[0].slice(0, 160)}`
}

/** @param c {host, port, security: 'tls' | 'starttls' | 'yok', user, from}  @param password hesabın şifresi */
async function sendMail(c, password, { to, subject, text }) {
  const t = nodemailer.createTransport({
    host: c.host, port: c.port, secure: c.security === 'tls', requireTLS: c.security === 'starttls', ignoreTLS: c.security === 'yok',
    ...(c.user && { auth: { user: c.user, pass: password } }), tls: { ca: authorities(), minVersion: 'TLSv1.2' },
    connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 20000, disableFileAccess: true, disableUrlAccess: true,
  })
  try { await t.sendMail({ from: { name: 'Yaprak', address: c.from }, to: { name: '', address: to }, subject, text }) }
  catch (e) { throw new Error(explain(e, c)) } finally { t.close() }
}

/** Ayarları denetler ve düzeltir; hatalıysa nedenini söyler. */
function checkConfig(p) {
  const host = String(p.host ?? '').trim().toLowerCase(), port = Number(p.port), user = String(p.user ?? '').trim(), from = String(p.from ?? '').trim() || user
  if (!/^[a-z0-9.-]{1,253}$/.test(host)) throw new Error('Posta sunucusunun adını yazın, örneğin smtp.gmail.com.')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Bağlantı noktası 1 ile 65535 arasında olmalı.')
  if (!['tls', 'starttls', 'yok'].includes(p.security)) throw new Error('Güvenlik türü geçersiz.')
  if (!isEmail(from)) throw new Error('Gönderen adresi geçerli bir e-posta adresi olmalı.')
  return { host, port, security: p.security, user, from }
}
export { sendMail, checkConfig, isEmail }
