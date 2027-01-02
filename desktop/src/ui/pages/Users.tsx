import { loc, shortDate } from '../../engine/bicim'
import { useEffect, useState } from 'react'
import { UserPlus } from 'lucide-react'
import { native, refreshAuth, run, toast, useAuth, type Account } from '../../store'
import { Button, Modal, Notes, Page, Panel, Select, Text } from '../kit'
import { CodeBox } from '../Auth'

type Draft = { username: string; name: string; role: Account['role']; active: boolean; password: string; email: string; isNew: boolean; me?: boolean }
const ROLE = { yonetici: 'Yönetici', kullanici: 'Kullanıcı', izleyici: 'İzleyici' } as const
const when = (t: string | null) => t ? new Date(t).toLocaleString(loc(), { dateStyle: shortDate(), timeStyle: 'short' }) : 'Henüz girmedi'

export function Users() {
  const cloud = useAuth()?.cloud
  const [list, setList] = useState<Account[]>([]), [d, setD] = useState<Draft | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [drop, setDrop] = useState(false), [ask, setAsk] = useState(false), [code, setCode] = useState('')
  useEffect(() => { run(native!.auth.list().then(setList)) }, [])
  const open = (x: Draft | null) => { setD(x); setError(''); setDrop(false) }
  const act = async (fn: () => Promise<Account[]>, text: string) => { setBusy(true); setError(''); try { setList(await fn()); await refreshAuth(); open(null); toast(text) } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  const save = () => { const { me: _, ...x } = d!; void act(() => native!.auth.save(x), x.isNew ? `${x.username} kullanıcısı açıldı` : 'Kullanıcı kaydedildi') }
  return <Page title="Kullanıcılar" sub="Programa giriş hesaplarını buradan yönetin. Bu sayfayı yalnızca yöneticiler görür." actions={<Button kind="primary" icon={<UserPlus size={16} />} onClick={() => open({ username: '', name: '', role: 'kullanici', active: true, password: '', email: '', isNew: true })}>Kullanıcı ekle</Button>}>
    <Panel title="Hesaplar" sub={cloud ? "Hesaplar Supabase'de. Bağlı bütün bilgisayarlarda geçerlidir." : 'Hesaplar bu bilgisayardaki programa aittir.'}><table><thead><tr><th>Kullanıcı adı</th><th>Ad soyad</th><th>E-posta</th><th>Yetki</th><th>Durum</th><th>Son giriş</th><th /></tr></thead><tbody>{list.map(u => <tr key={u.username}>
      <td><b>{u.username}</b>{u.me && ' (siz)'}</td><td>{u.name}</td><td>{u.email ? <>{u.email}{!u.emailOk && <small className="muted"> Doğrulanmadı</small>}</> : <span className="muted">Yok</span>}</td><td>{ROLE[u.role]}</td><td><span className={`state ${!u.active ? '' : u.mustChange ? 'uyari' : 'ok'}`}>{!u.active ? 'Kapalı' : u.mustChange ? 'Geçici şifre' : 'Açık'}</span></td><td>{when(u.lastLogin)}</td>
      <td className="r"><Button kind="ghost" aria-label={`${u.username} kullanıcısını düzenle`} onClick={() => open({ username: u.username, name: u.name, role: u.role, active: u.active, password: '', email: u.email, isNew: false, me: u.me })}>Düzenle</Button></td></tr>)}</tbody></table></Panel>
    <Panel title="Kurtarma kodu" sub="Yönetici şifresi unutulursa giriş ekranındaki Şifremi unuttum bölümünde kullanılır." actions={!code && <Button onClick={() => setAsk(true)}>Yeni kod oluştur</Button>}>
      {code ? <><CodeBox code={code} /><p className="muted">Kod bu sayfadan çıkınca bir daha görünmez. Eski kod artık geçmez.</p></> : <p className="muted">Kodu kaybettiyseniz yenisini oluşturun.</p>}</Panel>
    {ask && <Modal title="Yeni kurtarma kodu" onClose={() => setAsk(false)} footer={<><Button onClick={() => setAsk(false)}>Vazgeç</Button><Button kind="primary" onClick={() => run(native!.auth.newRecovery().then(c => { setCode(c); setAsk(false) }))}>Kodu oluştur</Button></>}><p>Eski kurtarma kodu geçersiz olur. Yeni kodu hemen kaydetmeniz gerekir.</p></Modal>}
    {d && <Modal title={d.isNew ? 'Kullanıcı ekle' : d.username} onClose={() => open(null)} footer={drop
      ? <><Button onClick={() => setDrop(false)}>Vazgeç</Button><Button kind="danger" disabled={busy} onClick={() => void act(() => native!.auth.remove(d.username), `${d.username} silindi`)}>Kullanıcıyı sil</Button></>
      : <>{!d.isNew && !d.me && <Button kind="danger" onClick={() => setDrop(true)}>Sil</Button>}<Button onClick={() => open(null)}>Vazgeç</Button><Button kind="primary" disabled={busy || !d.username.trim() || d.isNew && !d.password} onClick={save}>{d.isNew ? 'Kullanıcıyı aç' : 'Kaydet'}</Button></>}>
      {error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div>}
      {drop ? <p>{d.username} artık programa giremez. Girdiği karbon verileri silinmez.</p> : <div className="stack">
        <Text label="Kullanıcı adı" value={d.username} disabled={!d.isNew} onChange={username => setD({ ...d, username })} hint={d.isNew ? 'Türkçe karakter ve boşluk olmadan, örneğin ayse.yilmaz' : undefined} />
        <Text label="Ad soyad" value={d.name} onChange={name => setD({ ...d, name })} />
        {!d.me && <Text label="E-posta (isteğe bağlı)" value={d.email} onChange={email => setD({ ...d, email })} hint="Kullanıcı girişten sonra bu adresi kodla doğrular." />}
        <Select label="Yetki" value={d.role} onChange={r => setD({ ...d, role: r as Account['role'] })} options={[{ value: 'kullanici', label: 'Kullanıcı' }, { value: 'yonetici', label: 'Yönetici' }, { value: 'izleyici', label: 'İzleyici' }]} hint={d.role === 'yonetici' ? 'Bütün sayfaları kullanır, kullanıcı açar ve siler.' : d.role === 'izleyici' ? 'Verileri görür, rapor alır, hiçbir kaydı değiştiremez. Denetçi ve doğrulayıcı için uygundur.' : 'Yönetim dışındaki bütün sayfaları kullanır.'} />
        {!d.me && <Text label={d.isNew ? 'Geçici şifre' : 'Yeni geçici şifre'} value={d.password} onChange={password => setD({ ...d, password })} hint={d.isNew ? 'En az 8 karakter. Kullanıcı ilk girişte kendi şifresini belirler.' : 'Boş bırakırsanız şifre değişmez.'} />}
        {!d.isNew && !d.me && <label className="check"><input type="checkbox" checked={d.active} onChange={e => setD({ ...d, active: e.target.checked })} />Bu hesap programa girebilir</label>}
      </div>}</Modal>}
  </Page>
}
