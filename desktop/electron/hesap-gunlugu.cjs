// Hesap işlemlerini işlem günlüğüne çevirir. Şifre ve kodların kendisi yazılmaz, e-posta adresi kısaltılır.
const { norm } = require('./auth-core.cjs')

const ACCOUNT = 'Kullanıcı hesabı', SETTINGS = 'Hesap ayarları', KINDS = [ACCOUNT, SETTINGS]
const ROLE = { yonetici: 'Yönetici', kullanici: 'Kullanıcı', izleyici: 'İzleyici' }
const mask = e => String(e ?? '').replace(/^(.)[^@]*/, '$1***')
const fields = a => a ? { Ad: a.name, Yetki: ROLE[a.role], Durum: a.active ? 'Açık' : 'Kapalı', 'E-posta': a.email ?? '' } : {}
function diff(old, next) {
  const a = fields(old), b = fields(next)
  return ['Ad', 'Yetki', 'Durum', 'E-posta'].filter(k => (a[k] ?? '') !== (b[k] ?? '')).map(k => k === 'E-posta' ? [k, mask(a[k]), mask(b[k])] : [k, a[k] ?? '', b[k] ?? ''])
}

/** @param record(kim, işlem, tür, kayıt, değişiklikler)  @param user() açık oturumun kullanıcısı ya da null */
function createAccountLog({ record, user }) {
  let open = null, accounts = []
  const who = u => ({ username: u.username, name: u.name })
  /** Oturum nereden açılıp kapanırsa kapansın her işlemden sonra buradan anlaşılır. */
  function track(how, why, ended = false) {
    const u = ended ? null : user()
    if (open && open.username !== u?.username) { record(open, 'Çıkış', ACCOUNT, open.username, why ? [['Neden', '', why]] : []); open = null; accounts = [] }
    if (u && !open) { open = who(u); record(open, 'Giriş', ACCOUNT, u.username, [['Yöntem', '', u.offline ? 'Şifre, internetsiz' : how]]) }
  }
  const mine = (op, ch) => { const u = user(); if (u) record(who(u), op, ACCOUNT, u.username, ch) }
  const setting = (rec, ch) => { const u = user(); if (u) record(who(u), 'Değiştirme', SETTINGS, rec, ch) }
  const HOW = { login: 'Şifre', loginCode: 'Şifre ve e-posta kodu', setup: 'İlk kurulum', forgotDone: 'E-posta kodu', recover: 'Kurtarma kodu' }
  const after = {
    setup: () => mine('Ekleme', [['Yetki', '', 'Yönetici']]),
    list: (_, r) => { accounts = r },
    save([p], r) {
      const key = norm(p.username), old = accounts.find(a => a.username === key), next = r.find(a => a.username === key)
      const ch = [...diff(p.isNew ? null : old ?? next, next), ...(p.password ? [['Şifre', '', 'Geçici şifre verildi']] : [])]; accounts = r
      if (ch.length) record(who(user()), p.isNew ? 'Ekleme' : 'Değiştirme', ACCOUNT, key, ch)
    },
    remove([name], r) { const key = norm(name); record(who(user()), 'Silme', ACCOUNT, key, diff(accounts.find(a => a.username === key), null)); accounts = r },
    password: () => mine('Değiştirme', [['Şifre', '', 'Kendisi değiştirdi']]),
    forgotDone: () => mine('Değiştirme', [['Şifre', '', 'E-posta koduyla yenilendi']]),
    recover: () => mine('Değiştirme', [['Şifre', '', 'Kurtarma koduyla yenilendi']]),
    emailDone: (_, r, was) => mine('Değiştirme', [['E-posta', was?.email === r.email && !was.emailOk ? 'Doğrulanmamış' : mask(was?.email), was?.email === r.email ? 'Doğrulandı' : mask(r.email)]]),
    twoStep: ([on]) => setting('Girişte kod sorma', [['Durum', on ? 'Kapalı' : 'Açık', on ? 'Açık' : 'Kapalı']]),
    newRecovery: () => setting('Kurtarma kodu', [['Kod', '', 'Yenisi oluşturuldu']]),
  }
  return {
    track, setting,
    /** Bir hesap işlemini çalıştırır, başarılıysa günlüğe yazar. */
    async run(name, args, fn) {
      const was = user()
      try { const r = await fn(); track(HOW[name] ?? 'Şifre'); after[name]?.(args, r, was); return r }
      finally { track(HOW[name] ?? 'Şifre', name === 'logout' ? '' : 'Oturum sunucuda kapatıldı') }
    },
  }
}
module.exports = { createAccountLog, KINDS }
