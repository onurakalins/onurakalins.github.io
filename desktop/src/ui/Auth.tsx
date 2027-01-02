import { LangSwitch } from './Dil'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Copy, Leaf } from 'lucide-react'
import { native, refreshAuth, run, setAuth, toast, useStore, type AuthState, sealLog, type User } from '../store'
import { Button, Modal, Notes, Segmented, Text } from './kit'

/** Form gönderimi: çalışırken kilitler, hatayı formun üstünde gösterir. */
function useSubmit() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const submit = async (fn: () => Promise<unknown>) => { setBusy(true); setError(''); try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  return { busy, setError, submit, note: error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div> }
}
const same = (a: string, b: string) => { if (a !== b) throw new Error('İki şifre aynı değil.') }

function Screen({ title, text, children, onSubmit }: { title: string; text: string; children: ReactNode; onSubmit?: () => void }) {
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => { [...ref.current!.querySelectorAll('input')].find(i => !i.value)?.focus() }, [])
  return <div className="welcome"><div><span className="logo"><Leaf size={24} aria-hidden />Yaprak<LangSwitch /></span><h1>{title}</h1><p>{text}</p></div>
    <form ref={ref} onSubmit={e => { e.preventDefault(); onSubmit?.() }}>{children}</form></div>
}

export function CodeBox({ code }: { code: string }) {
  return <div className="code"><output>{code}</output><Button icon={<Copy size={16} />} onClick={() => void navigator.clipboard.writeText(code).then(() => toast('Kod kopyalandı'), () => toast('Kopyalanamadı, kodu elle yazın.', 'hata'))}>Kopyala</Button></div>
}

export function AuthScreen({ auth }: { auth: AuthState }) {
  const [forgot, setForgot] = useState(false), [join, setJoin] = useState(false)
  if (auth.error) return <Screen title="Giriş açılamadı." text="Hesap verilerinizin durumu bilinmediği için program açılmadı. Karbon verileriniz yerinde duruyor."><h2>Kullanıcı dosyası okunamadı</h2><Notes items={[{ level: 'hata', text: auth.error }]} /><p className="muted">Veri klasöründeki kullanicilar.json dosyasını sağlam bir yedekten geri koyup programı yeniden açın.</p></Screen>
  if (auth.code) return <Code auth={auth} code={auth.code} />
  if (auth.setup) return join ? <Connect back={() => setJoin(false)} /> : <Setup join={() => setJoin(true)} />
  if (auth.user) return <Forced />
  return forgot ? <Forgot mail={auth.mail} back={() => setForgot(false)} /> : <Login last={auth.last} forgot={() => setForgot(true)} />
}

/** Hesapları Supabase'de olan bir kuruluşun yeni bilgisayarı */
function Connect({ back }: { back: () => void }) {
  const { busy, submit, note } = useSubmit(), [url, setUrl] = useState('')
  return <Screen title="Var olan hesaplara bağlanın." text="Kuruluşunuzun hesapları Supabase'deyse bu bilgisayarda da aynı kullanıcı adı ve şifreyle girersiniz." onSubmit={() => submit(async () => { await native!.cloudConnect(url); await refreshAuth() })}>
    <h2>Supabase projesi</h2>{note}<Text label="Proje adresi" value={url} onChange={setUrl} placeholder="https://….supabase.co" hint="Yöneticiniz bu adresi Yönetim bölümündeki Hesapların yeri sayfasında görür." />
    <div className="actions"><button className="btn primary" disabled={busy || !url.trim()}>{busy ? 'Bağlanıyor' : 'Bağlan'}</button><Button onClick={back}>Geri</Button></div>
  </Screen>
}

function Setup({ join }: { join: () => void }) {
  const data = !!useStore(), { busy, submit, note } = useSubmit()
  const [name, setName] = useState(''), [username, setUser] = useState('admin'), [email, setEmail] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  return <Screen title="Önce yönetici hesabını açın." text={`Programa bundan sonra kullanıcı adı ve şifreyle girilir. Diğer kullanıcıları yönetici açar.${data ? ' Girdiğiniz veriler yerinde duruyor.' : ''}`}
    onSubmit={() => submit(async () => { same(p1, p2); const r = await native!.auth.setup({ name, username, email, password: p1 }); await refreshAuth(r.code) })}>
    <h2>Yönetici hesabı</h2>{note}
    <Text label="Ad soyad" value={name} onChange={setName} />
    <Text label="Kullanıcı adı" value={username} onChange={setUser} />
    <Text label="E-posta (isteğe bağlı)" value={email} onChange={setEmail} hint="Şifre yenileme kodu buraya gelir. Adresi girişten sonra doğrularsınız." />
    <Text label="Şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" />
    <Text label="Şifre (tekrar)" type="password" value={p2} onChange={setP2} />
    <button className="btn primary" disabled={busy || !username.trim() || !p1 || !p2}>Hesabı aç</button>
    <button type="button" className="linkish" onClick={join}>Hesaplarım Supabase'de</button>
  </Screen>
}

function Code({ auth, code }: { auth: AuthState; code: string }) {
  const [ok, setOk] = useState(false)
  return <Screen title="Kurtarma kodunuzu saklayın." text="Yönetici şifresi unutulursa bu kodla yenilenir." onSubmit={() => setAuth({ ...auth, code: undefined })}>
    <h2>Kurtarma kodu</h2><CodeBox code={code} />
    <p className="muted">Kod yalnızca şimdi görünür. Yazdırın ya da şifre kasanıza koyun, bu bilgisayarda açık bir dosyada tutmayın.</p>
    <label className="check"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} />Kodu güvenli bir yere kaydettim</label>
    <button className="btn primary" disabled={!ok}>Programa gir</button>
  </Screen>
}

const CodeField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <Text label="E-postadaki kod" value={value} onChange={onChange} placeholder="6 hane" hint="Kod 10 dakika geçerlidir. Gelmezse gereksiz posta klasörüne bakın." />
/** Yeniden kod istemek için bekleme; ana süreç de bir dakikadan sık göndermez. */
function Resend({ send }: { send: () => Promise<unknown> }) {
  const [left, setLeft] = useState(60)
  useEffect(() => { if (!left) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t) }, [left])
  return <Button disabled={left > 0} onClick={() => run(send().then(() => { setLeft(60); toast('Yeni kod gönderildi') }))}>{left ? `Yeni kod (${left} sn)` : 'Yeni kod gönder'}</Button>
}

function Login({ last, forgot }: { last: string; forgot: () => void }) {
  const { busy, submit, note } = useSubmit(), [username, setUser] = useState(last), [password, setPass] = useState(''), [sentTo, setSent] = useState(''), [code, setCode] = useState('')
  if (sentTo) return <Screen key="kod" title="Kodu girin." text={`Doğrulama kodunu ${sentTo} adresine gönderdik.`} onSubmit={() => submit(async () => { await native!.auth.loginCode(code); await refreshAuth() })}>
    <h2>Doğrulama kodu</h2>{note}<CodeField value={code} onChange={setCode} />
    <div className="actions"><button className="btn primary" disabled={busy || !code.trim()}>Giriş yap</button><Resend send={() => native!.auth.login(username, password)} /></div>
    <button type="button" className="linkish" onClick={() => { setSent(''); setCode(''); setPass('') }}>Başka hesapla gir</button>
  </Screen>
  return <Screen key="sifre" title="Hoş geldiniz." text="Devam etmek için kullanıcı adınız ve şifrenizle girin."
    onSubmit={() => submit(async () => { try { const r = await native!.auth.login(username, password); if (r.sentTo) setSent(r.sentTo); else await refreshAuth() } catch (e) { setPass(''); throw e } })}>
    <h2>Giriş</h2>{note}
    <Text label="Kullanıcı adı ya da e-posta" value={username} onChange={setUser} />
    <Text label="Şifre" type="password" value={password} onChange={setPass} />
    <button className="btn primary" disabled={busy || !username.trim() || !password}>{busy ? 'Giriliyor' : 'Giriş yap'}</button>
    <button type="button" className="linkish" onClick={forgot}>Şifremi unuttum</button>
  </Screen>
}

/** Önce adres sorulur; kod gidince açılan pencerede kod ve yeni şifre birlikte girilir. */
function Forgot({ mail, back }: { mail: boolean; back: () => void }) {
  const { busy, submit, setError, note } = useSubmit(), [recovery, setRecovery] = useState(false), [sent, setSent] = useState(false), [email, setEmail] = useState('')
  if (recovery) return <Recovery back={() => setRecovery(false)} />
  return <Screen key="adres" title="Şifrenizi yenileyin." text="Hesabınızda kayıtlı e-posta adresini yazın, oraya 6 haneli bir kod gönderelim."
    onSubmit={() => submit(async () => {
      if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) throw new Error('Geçerli bir e-posta adresi yazın.')
      if (!mail) throw new Error('Kod gönderilemedi: programda kodları gönderecek posta hesabı tanımlı değil. Yönetici bunu E-posta ayarları sayfasındaki "Kod gönderimini ayarla" bağlantısından bir kez tanımlar.')
      await native!.auth.forgot(email); setSent(true)
    })}>
    <h2>Şifremi unuttum</h2>{note}<Text label="E-posta adresi" value={email} onChange={setEmail} />
    <div className="actions"><button className="btn primary" disabled={busy || !email.trim()}>{busy ? 'Gönderiliyor' : 'Kod gönder'}</button><Button onClick={back}>Girişe dön</Button></div>
    <button type="button" className="linkish" onClick={() => { setError(''); setRecovery(true) }}>E-postama ulaşamıyorum</button>
    {sent && <NewPassword email={email.trim()} onClose={() => setSent(false)} />}
  </Screen>
}
function NewPassword({ email, onClose }: { email: string; onClose: () => void }) {
  const { busy, submit, note } = useSubmit(), [code, setCode] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState(''), box = useRef<HTMLDivElement>(null), off = busy || !code.trim() || !p1 || !p2
  useEffect(() => { box.current!.querySelector('input')?.focus() }, [])
  // Kod önce denenir: yanlış kodda hesap hakkında başka bir bilgi görünmez
  const save = () => submit(async () => { same(p1, p2); await native!.auth.forgotCheck(email, code); await native!.auth.forgotDone(email, code, p1); await refreshAuth(); toast('Şifreniz yenilendi') })
  return <Modal title="Yeni şifre belirleyin" onClose={onClose} footer={<><Resend send={() => native!.auth.forgot(email)} /><span className="grow" /><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={off} onClick={save}>{busy ? 'Kaydediliyor' : 'Şifreyi kaydet'}</Button></>}>
    <div ref={box} className="stack" onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); if (!off) void save() } }}>{note}<p>{email} bir hesapta kayıtlıysa kod gönderildi. Kodu ve yeni şifrenizi yazın.</p>
      <CodeField value={code} onChange={setCode} /><Text label="Yeni şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" /><Text label="Yeni şifre (tekrar)" type="password" value={p2} onChange={setP2} /></div></Modal>
}
function Recovery({ back }: { back: () => void }) {
  const { busy, submit, note } = useSubmit(), [code, setCode] = useState(''), [username, setUser] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  return <Screen key="kurtarma" title="Kurtarma koduyla yenileyin." text="Kurtarma kodu, yönetici hesabı açılırken bir kez gösterilen koddur. E-postaya ulaşılamadığında kullanılır."
    onSubmit={() => submit(async () => { same(p1, p2); const r = await native!.auth.recover(code, username, p1); await refreshAuth(r.code) })}>
    <h2>Yönetici şifresini yenileme</h2>{note}
    <Text label="Kurtarma kodu" value={code} onChange={setCode} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" />
    <Text label="Yönetici kullanıcı adı" value={username} onChange={setUser} />
    <Text label="Yeni şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" /><Text label="Yeni şifre (tekrar)" type="password" value={p2} onChange={setP2} />
    <div className="actions"><button className="btn primary" disabled={busy || !code || !username || !p1 || !p2}>Şifreyi yenile</button><Button onClick={back}>Geri</Button></div>
    <p className="muted">Yönetici değilseniz yöneticiniz Kullanıcılar sayfasından size geçici şifre verebilir.</p>
  </Screen>
}

function usePassword(done: () => void) {
  const { busy, submit, note } = useSubmit(), [old, setOld] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  const send = () => submit(async () => { same(p1, p2); await native!.auth.password(old, p1); await refreshAuth(); toast('Şifreniz değişti'); done() })
  return { send, off: busy || !old || !p1 || !p2, fields: (label: string) => <>{note}<Text label={label} type="password" value={old} onChange={setOld} /><Text label="Yeni şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" /><Text label="Yeni şifre (tekrar)" type="password" value={p2} onChange={setP2} /></> }
}
function Forced() {
  const p = usePassword(() => {})
  return <Screen title="Kendi şifrenizi belirleyin." text="Yöneticinin verdiği şifre geçicidir. Yeni şifrenizi yalnızca siz bilirsiniz." onSubmit={p.send}>
    <h2>Yeni şifre</h2>{p.fields('Geçici şifre')}
    <div className="actions"><button className="btn primary" disabled={p.off}>Şifreyi kaydet</button><Button onClick={() => void signOut()}>Çıkış yap</Button></div>
  </Screen>
}

/** Girişten sonra, adresi henüz doğrulanmamış kullanıcıya bir kez sorulur. skip yoksa doğrulamadan geçilemez. */
export function VerifyScreen({ user, skip }: { user: User; skip?: () => void }) {
  const e = useEmail(user)
  return <Screen key={String(!!e.sentTo)} title="E-posta adresinizi doğrulayın." text={skip ? 'Şifrenizi unutursanız yenileme kodu bu adrese gider.' : 'Girişte kod sorma açık. Programa girmek için adresinizi bir kez doğrulayın, sonraki girişlerde kod bu adrese gider.'} onSubmit={e.send}>
    <h2>E-posta doğrulama</h2>{e.fields}
    <div className="actions"><button className="btn primary" disabled={e.off}>{e.label}</button>{skip ? <Button onClick={skip}>Şimdi değil</Button> : <Button onClick={() => void signOut()}>Çıkış yap</Button>}</div>
  </Screen>
}
function useEmail(user: User) {
  const { busy, submit, note } = useSubmit(), [email, setEmail] = useState(user.email), [pass, setPass] = useState(''), [sentTo, setSent] = useState(''), [code, setCode] = useState('')
  const fixed = !!user.mustVerify && !!user.email, other = email.trim().toLowerCase() !== user.email, start = () => native!.auth.emailStart(email, pass)
  const send = () => submit(async () => { if (!sentTo) return setSent(await start()); await native!.auth.emailDone(code); toast('E-posta adresiniz doğrulandı'); await refreshAuth() })
  return { sentTo, send, off: busy || (sentTo ? !code.trim() : !email.trim() || other && !pass || !other && user.emailOk), label: sentTo ? 'Doğrula' : busy ? 'Gönderiliyor' : 'Kod gönder',
    fields: <>{note}{sentTo ? <><p>Kodu {sentTo} adresine gönderdik.</p><CodeField value={code} onChange={setCode} /><div className="actions"><Resend send={start} />{!fixed && <Button onClick={() => { setSent(''); setCode('') }}>Adresi değiştir</Button>}</div></>
      : <><Text label="E-posta" value={email} onChange={setEmail} disabled={fixed} hint={fixed ? 'Bu adresi yöneticiniz kaydetti. Yanlışsa yöneticinize başvurun.' : user.emailOk && !other ? 'Bu adres doğrulandı.' : undefined} />{other && <Text label="Şu anki şifre" type="password" value={pass} onChange={setPass} hint="Adres değişikliği için gerekir" />}</>}</> }
}

export function AccountModal({ user, mail, onClose }: { user: User; mail: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'sifre' | 'eposta'>('sifre')
  return <Modal title="Hesabım" onClose={onClose}><div className="stack">
    <Segmented label="Bölüm" value={tab} onChange={setTab} options={[{ value: 'sifre', label: 'Şifre' }, { value: 'eposta', label: 'E-posta' }]} />
    {tab === 'sifre' ? <PasswordForm onDone={onClose} /> : mail ? <EmailForm key={user.email + user.emailOk} user={user} /> : <p className="muted">{user.role === 'yonetici' ? 'Adresinizi doğrulamak için önce Yönetim bölümündeki E-posta ayarları sayfasından kod gönderimini açın.' : 'E-posta gönderimi henüz ayarlanmamış. Yöneticinize başvurun.'}</p>}
  </div></Modal>
}
export function EmailForm({ user }: { user: User }) {
  const e = useEmail(user)
  return <form className="stack" onSubmit={x => { x.preventDefault(); if (!e.off) e.send() }}>{e.fields}<div><button className="btn primary" disabled={e.off}>{e.label}</button></div></form>
}
function PasswordForm({ onDone }: { onDone: () => void }) {
  const p = usePassword(onDone)
  return <form className="stack" onSubmit={e => { e.preventDefault(); if (!p.off) p.send() }}>{p.fields('Şu anki şifre')}<div><button className="btn primary" disabled={p.off}>Şifreyi kaydet</button></div></form>
}
export async function signOut() { await sealLog(); await native!.auth.logout(); await refreshAuth() }
