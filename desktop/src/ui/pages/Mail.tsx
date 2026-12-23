import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { native, refreshAuth, run, toast, useAuth, type MailConfig } from '../../store'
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
  const auth = useAuth()!, me = auth.user!
  const [c, setC] = useState<MailConfig>({ ...PRESET.gmail, user: '', from: '' }), [kind, setKind] = useState<Kind>('gmail'), [saved, setSaved] = useState<MailConfig & { hasPassword: boolean } | null>(null), [password, setPass] = useState(''), [testTo, setTest] = useState(me.email), [busy, setBusy] = useState(false), [error, setError] = useState(''), [off, setOff] = useState(false)
  const read = async () => { const s = await native!.mailGet(); setSaved(s); if (s) { const { hasPassword: _, ...x } = s; setC(x); setKind(kindOf(s.host)) } }
  useEffect(() => { run(read()) }, [])
  const pick = (k: Kind) => { const { host, port, security } = PRESET[k]; setKind(k); setC({ ...c, host, ...(auth.cloud ? { port: 465, security: 'tls' as const } : { port, security }) }) }
  const save = async () => {
    setBusy(true); setError('')
    try {
      const { host, port, security, user, from } = c, r = await native!.mailSave({ host, port, security, user, from, password, testTo })
      setPass(''); await read(); await refreshAuth(); toast(`Deneme postası ${testTo} adresine gönderildi, ayar kaydedildi`)
      if (!r.persisted) toast('Bu bilgisayarda parola koruması yok. Şifre program kapanınca silinir.', 'hata')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const same = saved && saved.host === c.host && saved.user === c.user && saved.security === c.security
  return <Page title="E-posta ayarları" sub={`Doğrulama kodları burada tanıttığınız posta hesabından gönderilir.${auth.cloud ? " Ayar ve şifresi Supabase'de şifreli saklanır." : ""}`}>
    <Panel title="Gönderen hesap" sub={auth.mail ? `Etkin: ${saved?.from ?? ''}` : 'Henüz ayarlanmadı'} actions={saved && <Button kind="danger" onClick={() => setOff(true)}>Gönderimi kapat</Button>}><div className="stack">
      {error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div>}
      <div className="form"><Select label="Hesap türü" value={kind} onChange={v => pick(v as Kind)} options={Object.entries(PRESET).filter(([k]) => !auth.cloud || k !== 'm365').map(([value, p]) => ({ value, label: p.label }))} />
        <p className="muted">{PRESET[kind].hint}{auth.cloud && kind === 'diger' && ' Hesaplar Supabase\'de olduğu için sunucu 465 numaralı bağlantı noktasını desteklemeli.'} {kind === 'gmail' && <a className="linkish" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Google uygulama şifreleri</a>}</p>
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
    {auth.mail && !me.emailOk && <Panel title="Kendi adresinizi doğrulayın" sub="Şifrenizi unutursanız kod bu adrese gelir."><EmailForm key={me.email} user={me} /></Panel>}
    {auth.mail && <Panel title="Girişte kod sorma"><div className="stack"><label className="check"><input type="checkbox" checked={auth.twoStep} disabled={!me.emailOk && !auth.twoStep} onChange={e => run(native!.auth.twoStep(e.target.checked).then(() => refreshAuth()))} />Her girişte şifreden sonra e-posta kodu iste</label>
      <p className="muted">Adresini doğrulamamış kullanıcı ilk girişte doğrulamadan programa giremez. Adresi yoksa o ekranda kendisi yazar. İnternet kesilirse kod gönderilemez, o zaman yönetici yalnızca kurtarma koduyla girebilir.{!me.emailOk && ' Açmak için önce kendi adresinizi doğrulayın.'}</p></div></Panel>}
    {off && <Modal title="E-posta gönderimini kapat" onClose={() => setOff(false)} footer={<><Button onClick={() => setOff(false)}>Vazgeç</Button><Button kind="danger" onClick={() => run(native!.mailClear().then(async () => { setOff(false); setSaved(null); setC({ ...PRESET.gmail, user: '', from: '' }); setKind('gmail'); await refreshAuth(); toast('E-posta gönderimi kapatıldı') }))}>Gönderimi kapat</Button></>}><p>Hesap bilgileri ve şifresi silinir. Şifre yenileme kodu gönderilemez, girişte kod sorma da kapanır.</p></Modal>}
  </Page>
}
