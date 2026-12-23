import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Copy, Leaf } from 'lucide-react'
import { native, setAuth, toast, useStore, type AuthState } from '../store'
import { Button, Modal, Notes, Text } from './kit'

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
  return <div className="welcome"><div><span className="logo"><Leaf size={24} aria-hidden />Yaprak</span><h1>{title}</h1><p>{text}</p></div>
    <form ref={ref} onSubmit={e => { e.preventDefault(); onSubmit?.() }}>{children}</form></div>
}

export function CodeBox({ code }: { code: string }) {
  return <div className="code"><output>{code}</output><Button icon={<Copy size={16} />} onClick={() => void navigator.clipboard.writeText(code).then(() => toast('Kod kopyalandı'), () => toast('Kopyalanamadı, kodu elle yazın.', 'hata'))}>Kopyala</Button></div>
}

export function AuthScreen({ auth }: { auth: AuthState }) {
  const [forgot, setForgot] = useState(false)
  if (auth.error) return <Screen title="Giriş açılamadı." text="Hesap verilerinizin durumu bilinmediği için program açılmadı. Karbon verileriniz yerinde duruyor."><h2>Kullanıcı dosyası okunamadı</h2><Notes items={[{ level: 'hata', text: auth.error }]} /><p className="muted">Veri klasöründeki kullanicilar.json dosyasını sağlam bir yedekten geri koyup programı yeniden açın.</p></Screen>
  if (auth.code) return <Code auth={auth} code={auth.code} />
  if (auth.setup) return <Setup />
  if (auth.user) return <Forced />
  return forgot ? <Recover back={() => setForgot(false)} /> : <Login last={auth.last} forgot={() => setForgot(true)} />
}

function Setup() {
  const data = !!useStore(), { busy, submit, note } = useSubmit()
  const [name, setName] = useState(''), [username, setUser] = useState('admin'), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  return <Screen title="Önce yönetici hesabını açın." text={`Programa bundan sonra kullanıcı adı ve şifreyle girilir. Diğer kullanıcıları yönetici açar.${data ? ' Girdiğiniz veriler yerinde duruyor.' : ''}`}
    onSubmit={() => submit(async () => { same(p1, p2); const r = await native!.auth.setup({ name, username, password: p1 }); setAuth({ setup: false, last: r.user.username, user: r.user, code: r.code }) })}>
    <h2>Yönetici hesabı</h2>{note}
    <Text label="Ad soyad" value={name} onChange={setName} />
    <Text label="Kullanıcı adı" value={username} onChange={setUser} />
    <Text label="Şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" />
    <Text label="Şifre (tekrar)" type="password" value={p2} onChange={setP2} />
    <button className="btn primary" disabled={busy || !username.trim() || !p1 || !p2}>Hesabı aç</button>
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

function Login({ last, forgot }: { last: string; forgot: () => void }) {
  const { busy, submit, note } = useSubmit(), [username, setUser] = useState(last), [password, setPass] = useState('')
  return <Screen title="Hoş geldiniz." text="Devam etmek için kullanıcı adınız ve şifrenizle girin."
    onSubmit={() => submit(async () => { try { const user = await native!.auth.login(username, password); setAuth({ setup: false, last: user.username, user }) } catch (e) { setPass(''); throw e } })}>
    <h2>Giriş</h2>{note}
    <Text label="Kullanıcı adı" value={username} onChange={setUser} />
    <Text label="Şifre" type="password" value={password} onChange={setPass} />
    <button className="btn primary" disabled={busy || !username.trim() || !password}>{busy ? 'Giriliyor' : 'Giriş yap'}</button>
    <button type="button" className="linkish" onClick={forgot}>Şifremi unuttum</button>
  </Screen>
}

function Recover({ back }: { back: () => void }) {
  const { busy, submit, note } = useSubmit(), [code, setCode] = useState(''), [username, setUser] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  return <Screen title="Şifrenizi yenileyin." text="Yönetici değilseniz yöneticinizden yeni bir geçici şifre isteyin. Yöneticiyseniz kurtarma kodunu kullanın."
    onSubmit={() => submit(async () => { same(p1, p2); const r = await native!.auth.recover(code, username, p1); setAuth({ setup: false, last: r.user.username, user: r.user, code: r.code }) })}>
    <h2>Yönetici şifresini yenileme</h2>{note}
    <Text label="Kurtarma kodu" value={code} onChange={setCode} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" />
    <Text label="Yönetici kullanıcı adı" value={username} onChange={setUser} />
    <Text label="Yeni şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" />
    <Text label="Yeni şifre (tekrar)" type="password" value={p2} onChange={setP2} />
    <div className="actions"><button className="btn primary" disabled={busy || !code || !username || !p1 || !p2}>Şifreyi yenile</button><Button onClick={back}>Girişe dön</Button></div>
  </Screen>
}

function usePassword(done: () => void) {
  const { busy, submit, note } = useSubmit(), [old, setOld] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  const send = () => submit(async () => { same(p1, p2); const user = await native!.auth.password(old, p1); setAuth({ setup: false, last: user.username, user }); toast('Şifreniz değişti'); done() })
  return { send, off: busy || !old || !p1 || !p2, fields: (label: string) => <>{note}<Text label={label} type="password" value={old} onChange={setOld} /><Text label="Yeni şifre" type="password" value={p1} onChange={setP1} hint="En az 8 karakter" /><Text label="Yeni şifre (tekrar)" type="password" value={p2} onChange={setP2} /></> }
}
function Forced() {
  const p = usePassword(() => {})
  return <Screen title="Kendi şifrenizi belirleyin." text="Yöneticinin verdiği şifre geçicidir. Yeni şifrenizi yalnızca siz bilirsiniz." onSubmit={p.send}>
    <h2>Yeni şifre</h2>{p.fields('Geçici şifre')}
    <div className="actions"><button className="btn primary" disabled={p.off}>Şifreyi kaydet</button><Button onClick={() => void signOut()}>Çıkış yap</Button></div>
  </Screen>
}
export function PasswordModal({ onClose }: { onClose: () => void }) {
  const p = usePassword(onClose)
  return <Modal title="Şifre değiştir" onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={p.off} onClick={p.send}>Şifreyi kaydet</Button></>}>
    <form className="stack" onSubmit={e => { e.preventDefault(); if (!p.off) p.send() }}>{p.fields('Şu anki şifre')}<button hidden /></form></Modal>
}
export async function signOut() { await native!.auth.logout(); setAuth(await native!.auth.state()) }
