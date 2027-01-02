// Bu dosya supabase/olustur.mjs ile üretilir, elle değiştirmeyin.
import { Buffer } from 'node:buffer'
// Hesap kuralları. Aynı kod bilgisayardaki dosyayla da Supabase'deki tablolarla da çalışır (supabase/olustur.mjs).
// Şifreler geri çevrilemeyen özet (scrypt) olarak saklanır.
import crypto from 'node:crypto'

const EMAIL = /^[^\s@<>()[\]"',;:\\]+@[^\s@<>()[\]"',;:\\]+\.[^\s@<>()[\]"',;:\\.]{2,}$/
const isEmail = t => typeof t === 'string' && t.length <= 254 && EMAIL.test(t)
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
/** izleyici verileri görür, rapor alır, kayıt değiştirmez */
const ROLES = ['yonetici', 'kullanici', 'izleyici']
const scrypt = (text, salt) => new Promise((ok, no) => crypto.scrypt(text.normalize('NFKC'), salt, 32, COST, (e, k) => e ? no(e) : ok(k)))
async function hash(text) { const salt = crypto.randomBytes(16); return `${salt.toString('base64')}:${(await scrypt(text, salt)).toString('base64')}` }
const DUMMY = `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`
async function verify(text, stored) { const [s, h] = (stored ?? DUMMY).split(':'), k = await scrypt(String(text), Buffer.from(s, 'base64')); return crypto.timingSafeEqual(k, Buffer.from(h, 'base64')) && !!stored }

/** Büyük harfle ya da Türkçe klavyeyle yazılan I ve İ aynı hesabı açsın. */
const norm = u => String(u ?? '').trim().replace(/[İIı]/g, 'i').toLowerCase()
const cleanEmail = e => { const t = norm(e); if (t && !isEmail(t)) throw new Error('Geçerli bir e-posta adresi yazın.'); return t }
const mask = e => e.replace(/^(.)[^@]*/, '$1***')
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 20 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')
const plainCode = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const checkUser = u => { if (!/^[a-z0-9._-]{3,32}$/.test(u)) throw new Error('Kullanıcı adı 3-32 karakter olmalı. Yalnızca harf, rakam, nokta, çizgi kullanın; Türkçe karakter ve boşluk kullanmayın.') }
const checkPass = (p, u) => { if (typeof p !== 'string' || p.length < 8) throw new Error('Şifre en az 8 karakter olmalı.'); if (p.length > 200) throw new Error('Şifre çok uzun.'); if (norm(p) === u) throw new Error('Şifre kullanıcı adıyla aynı olamaz.') }

/** Başka yerden taşınan hesaplar: beklenmeyen alan ya da biçim kabul edilmez. */
function checkImport(d) {
  const bad = () => { throw new Error('Taşınan hesap bilgisi geçersiz.') }, isHash = h => typeof h === 'string' && /^[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{43}=$/.test(h), when = t => t && !Number.isNaN(Date.parse(t)) ? new Date(t).toISOString() : null
  if (!Array.isArray(d?.users) || !d.users.length || d.users.length > 1000 || !isHash(d.recovery?.hash)) bad()
  const names = new Set(), mails = new Set()
  const users = d.users.map(u => {
    checkUser(u.username); const email = cleanEmail(u.email)
    if (names.has(u.username) || email && mails.has(email) || !isHash(u.hash) || !ROLES.includes(u.role)) bad()
    names.add(u.username); if (email) mails.add(email)
    return { username: u.username, name: String(u.name ?? '').slice(0, 120) || u.username, role: u.role, active: u.active === true, email, emailOk: !!email && u.emailOk === true, mustChange: u.mustChange === true, hash: u.hash, createdAt: when(u.createdAt) ?? new Date().toISOString(), lastLogin: when(u.lastLogin) }
  })
  if (!users.some(u => u.active && u.role === 'yonetici')) bad()
  return { users, recovery: { hash: d.recovery.hash }, twoStep: false, last: '' }
}
export { checkImport, hash, verify, norm, isEmail, cleanEmail, mask, newCode, plainCode, checkUser, checkPass, ROLES }
