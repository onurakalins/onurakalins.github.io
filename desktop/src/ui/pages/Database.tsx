import { useEffect, useState } from 'react'
import { ExternalLink, Link2, RefreshCw } from 'lucide-react'
import { isBlank } from '../../data/ornek'
import { TABLES, toTables, type TableName } from '../../engine/veritabani'
import { writeCopy } from '../../kopya'
import { loadData, native, nf, run, toast, useApp, useDataCopy, useFactors } from '../../store'
import { Button, Modal, Notes, Page, Panel } from '../kit'
import { ConnectModal } from './WebForms'

const NAMES = Object.keys(TABLES) as TableName[]
export function DatabasePage() {
  const s = useApp(), factors = useFactors(), info = useDataCopy(), [busy, setBusy] = useState(false), [ask, setAsk] = useState<'bagla' | 'ac' | 'sil' | null>(null), blank = isBlank(s)
  useEffect(() => { run(loadData()) }, [])
  const act = (fn: () => Promise<unknown>) => { setBusy(true); run(fn().finally(async () => { setBusy(false); await loadData() })) }
  const sub = 'Bu programdaki verinin Supabase projenizdeki okunabilir kopyası. SQL, Excel ya da Power BI ile oradan rapor alabilirsiniz.'
  if (!native) return <Page title="Veritabanı" sub={sub}><Panel><p>Supabase bağlantısı masaüstü sürümünde çalışır.</p></Panel></Page>
  if (!info) return <Page title="Veritabanı" sub={sub}><></></Page>
  const ref = info.url?.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/)?.[1], here = toTables(s, factors)
  const open = () => act(async () => { setAsk(null); await native!.dataTurn(true); if (blank) toast('Yazma açıldı, veri girince tablolar dolar'); else { await writeCopy(true); toast('Veri Supabase tablolarına yazıldı') } })
  return <Page title="Veritabanı" sub={sub} actions={ref && info.stored ? <a className="btn" href={`https://supabase.com/dashboard/project/${ref}/editor`} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Tabloları Supabase'de aç</a> : undefined}>
    <Panel title={info.on ? "Supabase'e yazma açık" : "Supabase'e yazma kapalı"} sub={info.url ? `Bağlı proje: ${info.url.replace(/^https?:\/\//, '')}` : 'Supabase projesi bağlı değil'} actions={!info.url ? <Button kind="primary" icon={<Link2 size={16} />} onClick={() => setAsk('bagla')}>Supabase'i bağla</Button>
      : info.on ? <><Button disabled={busy} onClick={() => act(() => native!.dataTurn(false))}>Yazmayı durdur</Button><Button kind="primary" icon={<RefreshCw size={16} className={busy ? 'spin' : ''} />} disabled={busy || blank} onClick={() => act(async () => { await writeCopy(true); toast('Tablolar güncel') })}>{busy ? 'Yazılıyor' : 'Şimdi yaz'}</Button></>
        : <Button kind="primary" disabled={busy} onClick={() => setAsk('ac')}>Yazmayı aç</Button>}>
      <p>{info.on ? 'Program açıkken yaptığınız her değişiklik yaklaşık 15 saniye sonra tablolara yazılır.' : 'Siz açmadan hiçbir karbon verisi gönderilmez.'}{info.at && ` Son yazma: ${new Date(info.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}.`}</p>
      <Notes items={[...(info.error ? [{ level: 'hata' as const, text: `Son yazma yapılamadı: ${info.error}` }] : []), ...(blank && info.stored ? [{ level: 'bilgi' as const, text: "Program boş olduğu için Supabase'deki son kopya olduğu gibi duruyor." }] : [])]} />
    </Panel>
    <Panel title="Tablolar" sub={'Supabase panelinde Table Editor altında, "public" şemasında bu adlarla görünür'}>
      <div className="scroll"><table><thead><tr><th>İçerik</th><th>Tablo adı</th><th className="r">Programda</th><th className="r">Supabase'de</th></tr></thead><tbody>{NAMES.map(t => <tr key={t}><td>{TABLES[t]}</td><td><code>{t}</code></td><td className="r">{nf(blank ? 0 : here[t].length)}</td><td className="r">{info.stored && info.counts ? nf(info.counts[t] ?? 0) : ''}</td></tr>)}</tbody></table></div>
      <p className="muted">Hazır özetler: <code>yillik_emisyonlar</code> ve <code>aylik_emisyonlar</code>. GRI açıklamaları, CBAM ayarları, bağlantı tanımları, şifreler ve tedarikçi e-postaları gönderilmez.</p>
    </Panel>
    {info.stored && <Panel title="Kopyayı kaldır" sub="Bu programın yazdığı satırlar Supabase'den silinir. Programdaki veri kalır."><Button kind="danger" disabled={busy} onClick={() => setAsk('sil')}>Supabase'deki kopyayı sil</Button></Panel>}
    {ask === 'bagla' && <ConnectModal title="Supabase projesini bağla" onClose={() => setAsk(null)} onDone={() => run(loadData())} />}
    {ask === 'ac' && <Modal title="Karbon verisini Supabase'e yaz" onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>Vazgeç</Button><Button kind="primary" onClick={open}>Yazmayı aç</Button></>}><div className="stack">
      <p>Tesis, tedarikçi, malzeme, ürün, sayaç, aylık tüketim, reçete, enerji akışı ve hesaplanan sonuçlar projenizdeki tablolara okunabilir olarak yazılır.</p>
      <Notes items={[{ level: 'uyari', text: 'Supabase projenize girebilen herkes bu verileri görür. İnternete açık değildir, dışarıdan anahtarla okunamaz.' }, { level: 'bilgi', text: 'Kopya tek yönlüdür. Tabloda elle yaptığınız değişiklik programa gelmez, sonraki yazmada düzelir.' }]} /></div></Modal>}
    {ask === 'sil' && <Modal title="Supabase'deki kopyayı sil" onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>Vazgeç</Button><Button kind="danger" onClick={() => { setAsk(null); act(async () => { await native!.dataRemove(); toast('Supabase kopyası silindi') }) }}>Kopyayı sil</Button></>}><p>Tablolardaki satırlar silinir ve yazma kapanır. Yeniden açarsanız kopya programdaki veriyle baştan kurulur.</p></Modal>}
  </Page>
}
