import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { native, refreshAuth, run, toast, useAuth } from '../../store'
import { Button, Modal, Notes, Page, Panel, Text } from '../kit'

export function CloudPage() {
  const auth = useAuth()!, [saved, setSaved] = useState<string | null>(null), [url, setUrl] = useState(''), [code, setCode] = useState(''), [ask, setAsk] = useState<'' | 'tasi' | 'ayir'>(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { run(native!.cloudInfo().then(i => setSaved(i.url))) }, [])
  const act = async (fn: () => Promise<string>) => { setBusy(true); setError(''); try { const text = await fn(); setAsk(''); await refreshAuth(); toast(text) } catch (e) { setError((e as Error).message); setAsk('') } finally { setBusy(false) } }
  const close = () => setAsk('')
  return <Page title="Hesapların yeri" sub="Kullanıcı hesapları bu bilgisayarda ya da kendi Supabase projenizde durur. Karbon verisinin kopyası ayrıdır, Veritabanı sayfasından yönetilir.">
    {auth.cloud ? <Panel title="Hesaplar Supabase'de" sub="Aynı kullanıcı adı ve şifre bağlı bütün bilgisayarlarda geçerlidir." actions={<Button kind="danger" onClick={() => setAsk('ayir')}>Bağlantıyı kaldır</Button>}><div className="stack">
      {error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div>}
      <div className="code"><output>{saved}</output><Button icon={<Copy size={16} />} onClick={() => void navigator.clipboard.writeText(saved ?? '').then(() => toast('Adres kopyalandı'), () => toast('Kopyalanamadı, adresi elle yazın.', 'hata'))}>Kopyala</Button></div>
      <p className="muted">Başka bir bilgisayarda Yaprak'ı kurup ilk ekranda <b>Hesaplarım Supabase'de</b> seçeneğine basın ve bu adresi yazın.</p>
      <p className="muted">İnternet yokken, bu bilgisayarda son 14 günde girmiş kullanıcılar girebilir. Girişte kod sorma açıksa internet gerekir.</p></div></Panel>
      : <Panel title="Supabase'e taşı" sub="Hesaplar şu anda yalnızca bu bilgisayarda."><div className="stack">
        {error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div>}
        <div className="form"><Text label="Proje adresi" value={url} onChange={setUrl} placeholder="https://….supabase.co" /><Text label="Kurulum kodu" value={code} onChange={setCode} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" hint="24 saat geçerli, tek kullanımlık" /></div>
        <p className="muted">Kurulum kodunu almak için Supabase panelinde SQL Editor'ü açıp <code>select yaprak.kurulum_kodu();</code> komutunu çalıştırın.</p>
        <p className="muted">Kullanıcı adları, ad soyadlar, e-posta adresleri ve şifrelerin geri okunamayan özetleri gönderilir. Karbon verisi gönderilmez.</p>
        <div className="actions"><Button kind="primary" disabled={busy || !url.trim() || !code.trim()} onClick={() => setAsk('tasi')}>Hesapları taşı</Button></div></div></Panel>}
    {ask === 'tasi' && <Modal title="Hesapları Supabase'e taşı" onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="primary" disabled={busy} onClick={() => act(async () => `${await native!.cloudMove(url, code)} hesap taşındı. Aynı şifrenizle yeniden girin.`)}>{busy ? 'Taşınıyor' : 'Hesapları taşı'}</Button></>}><p>Taşıma bitince oturumunuz kapanır, aynı kullanıcı adı ve şifreyle yeniden girersiniz.{auth.mail && ' E-posta ayarı taşınmaz. Girince E-posta ayarları sayfasında hesabı yeniden tanıtın.'}</p></Modal>}
    {ask === 'ayir' && <Modal title="Supabase bağlantısını kaldır" onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="danger" disabled={busy} onClick={() => act(async () => { await native!.cloudDisconnect(); return 'Bağlantı kaldırıldı' })}>Bağlantıyı kaldır</Button></>}><p>Yalnızca bu bilgisayarın bağlantısı kalkar, Supabase'deki hesaplar silinmez. Hesaplar bu bilgisayardan taşındıysa o günkü şifreleriyle geri gelir. Taşınmadıysa yeni bir yönetici hesabı açarsınız.</p></Modal>}
  </Page>
}
