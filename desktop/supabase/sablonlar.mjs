// Supabase Auth'un gönderdiği postalar, program temasıyla. Metni burada değiştirip `npm run supabase` çalıştırın; HTML dosyaları sablonlar/ klasörüne yazılır.
// Posta programları harici yazı tipi, resim ve <style> desteğinde farklı davranır; bu yüzden düzen tablo, stil satır içidir ve resim yoktur.
const C = { bg: '#eef4ef', card: '#ffffff', tint: '#e3efe6', ink: '#12291b', muted: '#4a6153', line: '#cddcd2', deep: '#12331d', pale: '#effae6', lime: '#bfe86a', brand: '#146c3a' }
const FONT = "'Source Sans 3','Segoe UI',Roboto,Helvetica,Arial,sans-serif", HEAD = "'Bricolage Grotesque','Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const p = (t, style = '') => `<p style="margin:0 0 16px;font:400 16px/1.5 ${FONT};color:${C.ink};${style}">${t}</p>`
const code = hint => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td align="center" bgcolor="${C.tint}" style="background:${C.tint};border-radius:12px;padding:22px 16px">
              <div style="font:700 36px/1.2 Consolas,Menlo,'Courier New',monospace;letter-spacing:8px;color:${C.deep};padding-left:8px">{{ .Token }}</div>
              <div style="font:400 14px/1.4 ${FONT};color:${C.muted};padding-top:8px">${hint}</div></td></tr></table>`
const button = text => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td bgcolor="${C.brand}" style="background:${C.brand};border-radius:10px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 22px;font:600 16px/1.2 ${FONT};color:#ffffff;text-decoration:none">${text}</a></td></tr></table>`
const LIFE = 'Kod 10 dakika geçerlidir.', SAFE = 'Bu isteği siz yapmadıysanız kodu kimseyle paylaşmayın ve yöneticinize haber verin.', ALERT = 'Bu değişikliği siz yapmadıysanız şifrenizi hemen yenileyin ve yöneticinize haber verin.'

const layout = ({ subject, title, pre, body, note }) => `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${pre}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.bg}" style="background:${C.bg}">
    <tr><td align="center" style="padding:32px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
        <tr><td bgcolor="${C.deep}" style="background:${C.deep};border-radius:16px 16px 0 0;padding:28px 32px 30px">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td width="18" height="18" bgcolor="${C.lime}" style="background:${C.lime};border-radius:0 100% 0 100%;font-size:0;line-height:0">&nbsp;</td>
            <td style="padding-left:10px;font:700 18px/1 ${HEAD};color:${C.pale}">Yaprak</td></tr></table>
          <h1 style="margin:26px 0 0;font:700 28px/1.15 ${HEAD};color:${C.pale}">${title}</h1>
        </td></tr>
        <tr><td bgcolor="${C.card}" style="background:${C.card};border-radius:0 0 16px 16px;padding:28px 32px 14px">
          ${body}
          ${p(note, `margin:0 0 16px;padding-top:16px;border-top:1px solid ${C.line};font-size:14px;color:${C.muted}`)}
        </td></tr>
        <tr><td align="center" style="padding:18px 24px;font:400 13px/1.5 ${FONT};color:${C.muted}">Bu postayı karbon ayak izi programınız Yaprak gönderdi. Yanıtlamanız gerekmez.</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`
const withCode = (file, subject, title, text, note = SAFE) => ({ file, subject, title, pre: `${text} ${LIFE}`, body: p(text) + '\n          ' + code(LIFE), note })
const notice = (name, subject, title, text, on = false) => ({ file: `${name}_notification.html`, notice: name, on, subject, title, pre: text, body: p(text), note: ALERT })

/** file: Supabase'in şablon adı  subject: konu  on: güvenlik bildirimi açık gelsin mi */
export const templates = [
  withCode('recovery.html', 'Yaprak şifre yenileme kodu', 'Şifrenizi yenileyin.', 'Yeni şifrenizi belirlemek için bu kodu programa yazın.'),
  withCode('magic_link.html', 'Yaprak doğrulama kodu', 'Doğrulama kodunuz.', 'Programa girmek ya da e-posta adresinizi doğrulamak için bu kodu yazın.'),
  withCode('email_change.html', 'Yaprak yeni e-posta adresi', 'Yeni adresinizi doğrulayın.', 'Hesabınızın e-posta adresi {{ .NewEmail }} olarak değişecek. Kodu programa yeni adrese gelen postadan yazın.', 'Bu isteği siz yapmadıysanız hiçbir şey yazmayın ve yöneticinize haber verin. Adres kod yazılmadan değişmez.'),
  withCode('reauthentication.html', 'Yaprak güvenlik kodu', 'Siz olduğunuzu doğrulayın.', 'İşlemi tamamlamak için bu kodu programa yazın.'),
  { file: 'confirmation.html', subject: 'Yaprak hesabınızı doğrulayın', title: 'Hesabınızı doğrulayın.', pre: 'E-posta adresinizi doğrulayın.', body: p('E-posta adresinizi doğrulamak için düğmeye basın ya da kodu programa yazın.') + button('Adresimi doğrula') + code(LIFE), note: SAFE },
  { file: 'invite.html', subject: 'Yaprak daveti', title: 'Yaprak’a davet edildiniz.', pre: 'Kuruluşunuz sizi Yaprak’a davet etti.', body: p('Kuruluşunuz karbon ayak izi programı Yaprak için size hesap açtı. Daveti kabul etmek için düğmeye basın.') + button('Daveti kabul et'), note: 'Bu daveti beklemiyorsanız postayı silebilirsiniz.' },
  notice('password_changed', 'Yaprak şifreniz değişti', 'Şifreniz değişti.', '{{ .Email }} hesabının Yaprak şifresi az önce değişti.', true),
  notice('email_changed', 'Yaprak e-posta adresiniz değişti', 'E-posta adresiniz değişti.', 'Hesabınızın adresi {{ .OldEmail }} yerine {{ .Email }} oldu.', true),
  notice('phone_changed', 'Yaprak telefon numaranız değişti', 'Telefon numaranız değişti.', 'Hesabınızın telefon numarası {{ .OldPhone }} yerine {{ .Phone }} oldu.'),
  notice('identity_linked', 'Yaprak hesabınıza giriş yöntemi eklendi', 'Yeni giriş yöntemi.', '{{ .Email }} hesabına {{ .Provider }} ile giriş eklendi.'),
  notice('identity_unlinked', 'Yaprak hesabınızdan giriş yöntemi kaldırıldı', 'Giriş yöntemi kaldırıldı.', '{{ .Email }} hesabından {{ .Provider }} ile giriş kaldırıldı.'),
  notice('mfa_factor_enrolled', 'Yaprak hesabınıza doğrulama yöntemi eklendi', 'Yeni doğrulama yöntemi.', 'Hesabınıza {{ .FactorType }} doğrulama yöntemi eklendi.'),
  notice('mfa_factor_unenrolled', 'Yaprak hesabınızdan doğrulama yöntemi kaldırıldı', 'Doğrulama yöntemi kaldırıldı.', 'Hesabınızdan {{ .FactorType }} doğrulama yöntemi kaldırıldı.'),
].map(t => ({ ...t, html: layout(t) }))

/** Supabase Management API'nin beklediği ayar: PATCH /v1/projects/<proje>/config/auth */
export const authConfig = () => ({
  mailer_otp_exp: 600, mailer_otp_length: 6, disable_signup: true, mailer_autoconfirm: false, mailer_secure_email_change_enabled: true,
  ...Object.fromEntries(templates.flatMap(t => { const k = t.file.replace('.html', ''); return [[`mailer_subjects_${k}`, t.subject], [`mailer_templates_${k}_content`, t.html], ...(t.notice ? [[`mailer_notifications_${t.notice}_enabled`, t.on]] : [])] })),
})
