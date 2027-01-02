import { useEffect, useState } from 'react'
import { ExternalLink, Send } from 'lucide-react'
import { native, refreshAuth, run, toast, useAuth, type Account, type MailConfig } from '../../store'
import { Button, Modal, Notes, Num, Page, Panel, Select, Text } from '../kit'
import { EmailForm } from '../Auth'

type Kind = 'gmail' | 'm365' | 'diger'
const PRESET: Record<Kind, { label: string; hint: string } & Pick<MailConfig, 'host' | 'port' | 'security'>> = {
  gmail: { label: 'Gmail', host: 'smtp.gmail.com', port: 465, security: 'tls', hint: 'Google hesabınızda iki adımlı doğrulamayı açın, sonra Yaprak için bir uygulama şifresi oluşturup buraya yazın. Asıl Gmail şifreniz çalışmaz.' },
  m365: { label: 'Microsoft 365', host: 'smtp.office365.com', port: 587, security: 'starttls', hint: 'Bu hesap için SMTP gönderiminin açık olması gerekir. Kurumlar bunu çoğu zaman kapalı tutar, bilgi işlem biriminize sorun.' },
  diger: { label: 'Şirket ya da başka sunucu', host: '', port: 587, security: 'starttls', hint: 'Sunucu adı, bağlantı noktası ve güvenlik türünü bilgi işlem biriminizden alın.' },
}
const kindOf = (h: string): Kind => (Object.keys(PRESET) as Kind[]).find(k => PRESET[k].host === h) ?? 'diger'

export function MailPage() {
  const [sender, setSender] = useState(false)
  const Sending = useAuth()?.cloud ? CloudSender : Sender
  return sender ? <Sending onBack={() => setSender(false)} /> : <Addresses onSender={() => setSender(true)} />
}

/** Hangi kullanıcının hangi adrese bağlı olduğu. Gönderim açıkken yönetici kendi adresini şifre ve kodla değiştirir. */
function Addresses({ onSender }: { onSender: () => void }) {
  const auth = useAuth()!, me = auth.user!
  const [list, setList] = useState<Account[]>([]), [text, setText] = useState<Record<string, string>>({}), [bad, setBad] = useState<{ user: string; text: string } | null>(null), [busy, setBusy] = useState(false), [own, setOwn] = useState(false)
  const read = () => run(native!.auth.list().then(setList))
  useEffect(() => { read(); setOwn(false) }, [me.email, me.emailOk])
  const save = async (u: Account) => {
    setBusy(true); setBad(null)
    try {
      const email = (text[u.username] ?? u.email).trim().toLowerCase()
      setList(await native!.auth.save({ username: u.username, name: u.name, role: u.role, active: u.active, password: '', isNew: false, email }))
      setText(({ [u.username]: _, ...rest }) => rest); await refreshAuth(); toast(email ? `${u.username} kullanıcısı ${email} adresine bağlandı` : `${u.username} kullanıcısının adresi kaldırıldı`)
    } catch (e) { setBad({ user: u.username, text: (e as Error).message }) } finally { setBusy(false) }
  }
  return <Page title="E-posta ayarları" sub="Her kullanıcı adını bir e-posta adresine bağlayın. Kullanıcı programa bu adresle de girebilir, şifre yenileme kodu da bu adrese gider.">
    <Panel title="Kullanıcıların e-posta adresleri" sub="Bir adres yalnızca bir kullanıcıya bağlanır. Yeni kullanıcı, Kullanıcılar sayfasından açılır."><table className="adresler"><thead><tr><th>Kullanıcı adı</th><th>Ad soyad</th><th>E-posta adresi</th><th>Durum</th><th /></tr></thead><tbody>{list.map(u => {
      const v = text[u.username] ?? u.email, code = u.me && auth.mail, err = bad?.user === u.username ? bad.text : ''
      return <tr key={u.username}><td><b>{u.username}</b>{u.me && ' (siz)'}</td><td>{u.name}</td>
        <td>{code ? u.email || <span className="muted">Yok</span> : <form id={`adres-${u.username}`} onSubmit={e => { e.preventDefault(); if (!busy && v.trim() !== u.email) void save(u) }}><input type="text" inputMode="email" autoComplete="off" spellCheck={false} aria-label={`${u.username} e-posta adresi`} aria-invalid={!!err} placeholder="ad.soyad@sirketiniz.com" value={v} onChange={e => { setText({ ...text, [u.username]: e.target.value }); setBad(null) }} />{err && <small className="miss" role="alert">{err}</small>}</form>}</td>
        <td>{u.email ? <span className={`state ${u.emailOk ? 'ok' : 'uyari'}`}>{u.emailOk ? 'Doğrulandı' : 'Doğrulanmadı'}</span> : <span className="muted">Adres yok</span>}</td>
        <td className="r">{code ? <Button onClick={() => setOwn(true)}>{u.email && !u.emailOk ? 'Doğrula' : 'Değiştir'}</Button> : <Button disabled={busy || v.trim() === u.email} aria-label={`${u.username} adresini kaydet`} onClick={() => void save(u)}>Kaydet</Button>}</td></tr>
    })}</tbody></table></Panel>
    <p className="muted">{auth.cloud ? 'Kodları Supabase Auth gönderir.' : auth.mail ? 'Kod gönderimi açık.' : 'Kod gönderimi kapalı: adresler kaydedilir, ama doğrulama ve şifre yenileme kodu gitmez.'} <button type="button" className="linkish" onClick={onSender}>Kod gönderimini ayarla</button></p>
    {own && <Modal title="E-posta adresiniz" onClose={() => setOwn(false)} footer={<Button onClick={() => setOwn(false)}>Kapat</Button>}><EmailForm key={me.email + me.emailOk} user={me} /></Modal>}
  </Page>
}

function Sender({ onBack }: { onBack: () => void }) {
  const auth = useAuth()!, me = auth.user!
  const [c, setC] = useState<MailConfig>({ ...PRESET.gmail, user: '', from: '' }), [kind, setKind] = useState<Kind>('gmail'), [saved, setSaved] = useState<MailConfig & { hasPassword: boolean } | null>(null), [password, setPass] = useState(''), [testTo, setTest] = useState(me.email), [busy, setBusy] = useState(false), [error, setError] = useState(''), [off, setOff] = useState(false)
  const read = async () => { const s = await native!.mailGet(); setSaved(s); if (s) { const { hasPassword: _, ...x } = s; setC(x); setKind(kindOf(s.host)) } }
  useEffect(() => { run(read()) }, [])
  const pick = (k: Kind) => { const { host, port, security } = PRESET[k]; setKind(k); setC({ ...c, host, port, security }) }
  const save = async () => {
    setBusy(true); setError('')
    try {
      const { host, port, security, user, from } = c, r = await native!.mailSave({ host, port, security, user, from, password, testTo })
      setPass(''); await read(); await refreshAuth(); toast(`Deneme postası ${testTo} adresine gönderildi, ayar kaydedildi`)
      if (!r.persisted) toast('Bu bilgisayarda parola koruması yok. Şifre program kapanınca silinir.', 'hata')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const same = saved && saved.host === c.host && saved.user === c.user && saved.security === c.security
  return <Page title="Kod gönderimi" actions={<Button onClick={onBack}>E-posta adreslerine dön</Button>} sub="Doğrulama kodları burada tanıttığınız posta hesabından gönderilir.">
    <Panel title="Gönderen hesap" sub={auth.mail ? `Etkin: ${saved?.from ?? ''}` : 'Henüz ayarlanmadı'} actions={saved && <Button kind="danger" onClick={() => setOff(true)}>Gönderimi kapat</Button>}><div className="stack">
      {error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div>}
      <div className="form"><Select label="Hesap türü" value={kind} onChange={v => pick(v as Kind)} options={Object.entries(PRESET).map(([value, p]) => ({ value, label: p.label }))} />
        <p className="muted">{PRESET[kind].hint} {kind === 'gmail' && <a className="linkish" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Google uygulama şifreleri</a>}</p>
        {kind === 'diger' && <><Text label="Sunucu adı" value={c.host} onChange={host => setC({ ...c, host })} placeholder="smtp.sirketiniz.com" /><Num year label="Bağlantı noktası" value={c.port} onChange={v => setC({ ...c, port: v ?? 0 })} />
          <Select label="Güvenlik" value={c.security} onChange={v => setC({ ...c, security: v as MailConfig['security'] })} options={[{ value: 'starttls', label: 'STARTTLS (genelde 587)' }, { value: 'tls', label: 'TLS (genelde 465)' }, { value: 'yok', label: 'Şifreleme yok' }]} hint={c.security === 'yok' ? 'Şifre ve kodlar ağda açık gider. Yalnızca kurum içi sunucuda kullanın.' : undefined} />
          <Text label="Gönderen adresi" value={c.from} onChange={from => setC({ ...c, from })} hint="Boş bırakırsanız hesap adresi kullanılır" /></>}
        <Text label={kind === 'diger' ? 'Hesap (sunucu istemiyorsa boş bırakın)' : 'E-posta hesabı'} value={c.user} onChange={user => setC({ ...c, user, from: kind === 'diger' ? c.from : user })} />
        <Text label={kind === 'gmail' ? 'Uygulama şifresi' : 'Şifre'} type="password" value={password} onChange={setPass} hint={same && saved.hasPassword ? 'Kayıtlı şifre kullanılır, değiştirmek için yenisini yazın.' : undefined} />
        <Text label="Deneme postasının gideceği adres" value={testTo} onChange={setTest} />
      </div>
      <div className="actions"><Button kind="primary" icon={<Send size={16} />} disabled={busy || !testTo.trim() || !c.host} onClick={save}>{busy ? 'Gönderiliyor' : 'Deneme postası gönder ve kaydet'}</Button></div>
      <p className="muted">Ayar, deneme postası gönderilebilirse kaydedilir. Postalarda yalnızca kullanıcının adı ve kod bulunur, karbon verisi gönderilmez.</p>
    </div></Panel>
    {auth.mail && <Codes />}
    {off && <Modal title="E-posta gönderimini kapat" onClose={() => setOff(false)} footer={<><Button onClick={() => setOff(false)}>Vazgeç</Button><Button kind="danger" onClick={() => run(native!.mailClear().then(async () => { setOff(false); setSaved(null); setC({ ...PRESET.gmail, user: '', from: '' }); setKind('gmail'); await refreshAuth(); toast('E-posta gönderimi kapatıldı') }))}>Gönderimi kapat</Button></>}><p>Hesap bilgileri ve şifresi silinir. Şifre yenileme kodu gönderilemez, girişte kod sorma da kapanır.</p></Modal>}
  </Page>
}

/** Kendi adresini doğrulama ve girişte kod sorma; posta hesabı nerede olursa olsun aynıdır. */
function Codes() {
  const auth = useAuth()!, me = auth.user!
  return <>{!me.emailOk && <Panel title="Kendi adresinizi doğrulayın" sub="Şifrenizi unutursanız kod bu adrese gelir."><EmailForm key={me.email} user={me} /></Panel>}
    <Panel title="Girişte kod sorma"><div className="stack"><label className="check"><input type="checkbox" checked={auth.twoStep} disabled={!me.emailOk && !auth.twoStep} onChange={e => run(native!.auth.twoStep(e.target.checked).then(() => refreshAuth()))} />Her girişte şifreden sonra e-posta kodu iste</label>
      <p className="muted">Adresini doğrulamamış kullanıcı ilk girişte doğrulamadan programa giremez. Adresi yoksa o ekranda kendisi yazar. İnternet kesilirse kod gönderilemez, o zaman yönetici yalnızca kurtarma koduyla girebilir.{!me.emailOk && ' Açmak için önce kendi adresinizi doğrulayın.'}</p></div></Panel></>
}

/** Hesaplar Supabase'deyse postayı Supabase Auth gönderir; posta hesabı programa değil Supabase paneline yazılır. */
function CloudSender({ onBack }: { onBack: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => { run(native!.cloudInfo().then(i => setUrl(i.url ?? ''))) }, [])
  const ref = /^https:\/\/([a-z0-9-]+)\.supabase\.co$/.exec(url)?.[1], go = (page: string, text: string) => <a className="btn" href={`https://supabase.com/dashboard/project/${ref ?? '_'}/auth/${page}`} target="_blank" rel="noreferrer"><ExternalLink size={16} />{text}</a>
  return <Page title="Kod gönderimi" actions={<Button onClick={onBack}>E-posta adreslerine dön</Button>} sub="Hesaplarınız Supabase'de olduğu için doğrulama ve şifre yenileme postalarını Supabase Auth gönderir.">
    <Panel title="Posta hesabı" sub="Supabase panelinde bir kez tanımlanır. Şifre programdan geçmez."><div className="stack">
      <p>SMTP sayfasını açın, Enable custom SMTP seçeneğini işaretleyin ve aşağıdaki değerleri yazın. Kodlar bu hesap tanımlanmadan gitmez.</p>
      <table><thead><tr><th>Supabase'deki alan</th><th>Gmail için değer</th></tr></thead><tbody>{[['Sender email', 'Gmail adresiniz'], ['Sender name', 'Yaprak'], ['Host', 'smtp.gmail.com'], ['Port number', '465'], ['Username', 'Gmail adresiniz'], ['Password', 'Google uygulama şifresi (asıl şifreniz çalışmaz)']].map(([k, v]) => <tr key={k}><td><b>{k}</b></td><td>{v}</td></tr>)}</tbody></table>
      <div className="actions">{go('smtp', 'SMTP sayfasını aç')}{go('templates', 'Posta şablonlarını aç')}<a className="linkish" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Google uygulama şifreleri</a></div>
      <p className="muted">Kaydettikten sonra kendi adresinize kod isteyerek deneyin. Postalarda yalnızca kod bulunur, karbon verisi gönderilmez.</p></div></Panel>
    <Codes />
  </Page>
}
