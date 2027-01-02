import { loc, shortDate } from '../../engine/bicim'
import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Link2, Upload } from 'lucide-react'
import { isBlank } from '../../data/ornek'
import { TABLES, TABLE_NAMES, toTables } from '../../engine/veritabani'
import { newCompany, openCompany, sync } from '../../esitleme'
import { go, link, loadData, native, nf, run, toast, useApp, useAuth, useDataCopy, useFactors, type CompanyRow } from '../../store'
import { Button, Modal, Notes, Page, Panel } from '../kit'
import { useSync } from '../Refresh'
import { ConnectModal } from './WebForms'

const when = (t: string) => new Date(t).toLocaleString(loc(), { dateStyle: shortDate(), timeStyle: 'short' })
const SUB = 'Karbon verisi Supabase projenizdeki tablolarda durur. Ekranlar bu tablolardan okur, yaptığınız değişiklikler oraya yazılır.'

/** Projedeki şirketler. Bağlı değilse null */
export function useCompanies() {
  const info = useDataCopy(), [list, setList] = useState<CompanyRow[] | null>(null)
  const load = useCallback(() => { if (native && info?.url) return native.dataList().then(setList); setList(null); return Promise.resolve() }, [info?.url])
  return { list, load }
}
/** Şirketi açar. Program doluysa önce sorar. */
export function OpenCompany({ row, label = 'Aç', kind }: { row: CompanyRow; label?: string; kind?: 'primary' }) {
  const s = useApp(), info = useDataCopy(), { busy } = useSync(), [ask, setAsk] = useState(false), safe = isBlank(s) || !!info?.on && !!s.sirket
  const open = () => { setAsk(false); run(openCompany(row.id, row.ad ?? '').then(prev => { go('ana'); toast(`${row.ad ?? 'Şirket'} açıldı`, 'ok', prev ?? undefined) })) }
  return <><Button kind={kind} disabled={busy} onClick={() => safe ? open() : setAsk(true)}>{label}</Button>
    {ask && <Modal title={`${row.ad ?? 'Şirket'} açılsın mı?`} onClose={() => setAsk(false)} footer={<><Button onClick={() => setAsk(false)}>Vazgeç</Button><Button kind="primary" onClick={open}>Şirketi aç</Button></>}><p>Programdaki veri henüz Supabase'de değil ve bu şirketin verisi onun yerine geçer. Saklamak için önce "Verimi Supabase'e taşı" düğmesini kullanın ya da Kuruluş ayarlarından yedek alın.</p></Modal>}</>
}

export function DatabasePage() {
  const s = useApp(), factors = useFactors(), info = useDataCopy(), { busy } = useSync(), admin = useAuth()?.user?.role === 'yonetici', { list, load } = useCompanies(), [ask, setAsk] = useState<'bagla' | 'tasi' | 'dur' | CompanyRow | null>(null), blank = isBlank(s)
  useEffect(() => { run(loadData()) }, [])
  useEffect(() => { run(load()) }, [load, s.sirket])
  if (!native) return <Page title="Veritabanı" sub={SUB}><Panel><p>Supabase bağlantısı masaüstü sürümünde çalışır.</p></Panel></Page>
  if (!info) return <Page title="Veritabanı" sub={SUB}><></></Page>
  const ref = info.url?.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/)?.[1], live = info.on && !!s.sirket, here = toTables(s, factors)
  const close = () => setAsk(null), move = () => { close(); run(newCompany().then(() => { toast("Veri Supabase'e taşındı"); return load() })) }
  const remove = (r: CompanyRow) => { close(); run((async () => { await native!.dataRemove(r.id, r.ad ?? ''); if (r.id === s.sirket) { await native!.dataTurn(false); link(({ sirket: _, ...x }) => x) } await loadData(); await load(); toast("Şirket Supabase'den silindi") })()) }
  return <Page title="Veritabanı" sub={SUB} db={live ? TABLE_NAMES : undefined} actions={ref ? <a className="btn" href={`https://supabase.com/dashboard/project/${ref}/editor`} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Tabloları Supabase'de aç</a> : undefined}>
    <Panel title={live ? "Veri Supabase'de" : 'Veri yalnızca bu bilgisayarda'} sub={info.url ? `Bağlı proje: ${info.url.replace(/^https?:\/\//, '')}` : 'Supabase projesi bağlı değil'}
      actions={!info.url ? <Button kind="primary" icon={<Link2 size={16} />} onClick={() => setAsk('bagla')}>Supabase'i bağla</Button> : !admin ? undefined
        : live ? <Button disabled={busy} onClick={() => setAsk('dur')}>Eşitlemeyi durdur</Button> : !blank && <Button kind="primary" icon={<Upload size={16} />} disabled={busy} onClick={() => setAsk('tasi')}>Verimi Supabase'e taşı</Button>}>
      <p>{live ? 'Program açılınca ve "Yenile" düğmesine basınca bütün tablolar okunur. Değişiklikleriniz birkaç saniye içinde yazılır. İnternet yoksa bu bilgisayarda bekler, bağlantı gelince gönderilir.'
        : !info.url ? 'Bağladığınızda programdaki veriyi projenize taşıyabilir ya da orada duran bir şirketi açabilirsiniz.' : blank ? 'Programda henüz veri yok. Aşağıdan bir şirket açın ya da veri girdikten sonra buradan taşıyın.' : "Siz taşımadan hiçbir karbon verisi gönderilmez."}{live && info.at && ` Son eşitleme: ${when(info.at)}.`}</p>
      {info.error && <Notes items={[{ level: 'hata', text: `Son eşitleme yapılamadı: ${info.error}` }]} />}
    </Panel>
    {!!list?.length && <Panel title="Supabase'deki şirketler" sub="Projeye bağlı her bilgisayar aynı şirketi açıp birlikte çalışabilir">
      <div className="scroll"><table><thead><tr><th>Şirket</th><th className="r">Tüketim ve alım kaydı</th><th>Son yazma</th><th /></tr></thead><tbody>{list.map(r => <tr key={r.id}><td>{r.ad ?? 'Adsız kuruluş'}{r.ornek && <small>Örnek veri</small>}</td><td className="r">{nf(r.kayit)}</td><td>{r.at ? when(r.at) : ''}</td>
        <td className="r"><div className="actions end">{live && r.id === s.sirket ? <span className="state ok">Açık</span> : (admin || info.on) && <OpenCompany row={r} />}{admin && <Button kind="ghost" disabled={busy} onClick={() => setAsk(r)}>Sil</Button>}</div></td></tr>)}</tbody></table></div></Panel>}
    <Panel title="Tablolar" sub={'Supabase panelinde Table Editor altında, "public" şemasında bu adlarla görünür'}>
      <div className="scroll"><table><thead><tr><th>İçerik</th><th>Tablo adı</th><th className="r">Satır</th></tr></thead><tbody>{TABLE_NAMES.map(t => <tr key={t}><td>{TABLES[t]}</td><td><code>{t}</code></td><td className="r">{nf(here[t].length)}</td></tr>)}<tr><td>İşlem günlüğü</td><td><code>islem_gunlugu</code></td><td /></tr></tbody></table></div>
      <p className="muted">Tabloda elle değiştirdiğiniz miktar, ad ya da faktör "Yenile" ile programa gelir ve emisyon yeniden hesaplanır. Hazır özetler: <code>yillik_emisyonlar</code> ve <code>aylik_emisyonlar</code>. Şifreler, erişim anahtarları ve hesap işlemleri bu tablolara yazılmaz.</p>
    </Panel>
    {ask === 'bagla' && <ConnectModal title="Supabase projesini bağla" onClose={close} onDone={() => run(loadData())} />}
    {ask === 'tasi' && <Modal title="Verimi Supabase'e taşı" onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="primary" onClick={move}>Supabase'e taşı</Button></>}><div className="stack">
      <p><b>{s.company.name}</b> için ana veriler, tüketimler, ürünler, enerji akışları, faktörler, CBAM ve GRI bilgileri, sistem bağlantıları ve işlem günlüğü projenizdeki tablolara yazılır.</p>
      <Notes items={[{ level: 'uyari', text: 'Supabase projenize girebilen herkes bu verileri, tedarikçi iletişim bilgilerini de görür. İnternete açık değildir, dışarıdan anahtarla okunamaz.' }, { level: 'bilgi', text: 'Sistem bağlantılarının şifreleri bu bilgisayarın anahtarlığında kalır.' }]} /></div></Modal>}
    {ask === 'dur' && <Modal title="Eşitlemeyi durdur" onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="primary" onClick={() => { close(); run(sync(false).catch(() => {}).then(() => native!.dataTurn(false)).then(loadData)) }}>Durdur</Button></>}><p>Program yalnızca bu bilgisayardaki veriyle çalışır, Supabase'deki satırlar yerinde kalır. Yeniden açmak için bu sayfadaki şirket listesinden şirketi açın.</p></Modal>}
    {ask && typeof ask === 'object' && <Modal title={`${ask.ad ?? 'Şirket'} Supabase'den silinsin mi?`} onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="danger" onClick={() => remove(ask)}>Kalıcı olarak sil</Button></>}><p>Bu şirketin bütün tablolardaki satırları silinir ve geri alınamaz. {ask.id === s.sirket ? 'Veri bu bilgisayarda kalır, eşitleme durur.' : 'Bu şirketi açan başka bir bilgisayar varsa onda yalnızca kendi dosyasındaki veri kalır.'}</p></Modal>}
  </Page>
}
