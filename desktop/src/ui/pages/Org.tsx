import { useEffect, useState } from 'react'
import { emptyState } from '../../data/demo'
import type { AppState, Company } from '../../engine/types'
import { getState, go, native, nf, replaceState, run, type NewVersion, saveFile, toast, uid, update, useApp } from '../../store'
import { Button, Modal, Notes, Num, Page, Panel, Select, Text } from '../kit'

export function Org() {
  const s = useApp(), c = s.company, [reset, setReset] = useState(false)
  const set = (p: Partial<Company>) => update(x => ({ ...x, company: { ...x.company, ...p } }))
  const restore = async (f?: File) => {
    if (!f) return
    const j = JSON.parse(await f.text()) as AppState
    if (j.schema !== 1 || !Array.isArray(j.activities) || !Array.isArray(j.sites)) throw new Error('Bu dosya bir Yaprak yedeği değil.')
    const prev = getState(); replaceState(j); toast('Yedek açıldı', 'ok', prev)
  }
  return <Page title="Kuruluş ayarları" sub="Buradaki sınırlar tüm hesapları ve raporları etkiler." actions={<Button onClick={() => go('anaveri', 'tesis')}>Tesisleri düzenle</Button>}>
    <Panel title="Kuruluş"><div className="form four"><Text label="Ad" value={c.name} onChange={name => set({ name })} /><Text label="Sektör" value={c.sector} onChange={sector => set({ sector })} /><Text label="Adres" value={c.address} onChange={address => set({ address })} /><Text label="İletişim" value={c.contact} onChange={contact => set({ contact })} />
      <Select label="Konsolidasyon yaklaşımı" value={c.consolidation} onChange={v => set({ consolidation: v as Company['consolidation'] })} options={[{ value: 'operasyonel', label: 'Operasyonel kontrol' }, { value: 'finansal', label: 'Finansal kontrol' }, { value: 'sermaye', label: 'Sermaye payı' }]} hint={c.consolidation === 'sermaye' ? 'Emisyonlar tesis payıyla çarpılır' : 'Kontrol edilen tesis %100 sayılır, payı 0 olan dışarıda kalır'} />
      <Select label="Küresel ısınma potansiyeli" value={c.gwp} onChange={v => set({ gwp: v as Company['gwp'] })} options={[{ value: 'AR6', label: 'IPCC AR6' }, { value: 'AR5', label: 'IPCC AR5' }]} hint="CBAM hesabı her zaman AR5 kullanır" />
      <Num label="Ciro" unit="milyon TL" value={c.revenueMTRY} onChange={v => set({ revenueMTRY: v ?? 0 })} /><Num label="Çalışan sayısı" value={c.employees} onChange={v => set({ employees: v ?? 0 })} /></div></Panel>
    <Panel title="Temel yıl ve hedef"><div className="form four"><Num year label="Temel yıl" value={c.baseYear} onChange={v => set({ baseYear: v ?? c.year })} /><Text label="Seçim gerekçesi" span={3} value={c.baseYearReason} onChange={baseYearReason => set({ baseYearReason })} />
      <label className="check" style={{ gridColumn: 'span 4' }}><input type="checkbox" checked={!!c.baseline} onChange={e => set({ baseline: e.target.checked ? { s1: 0, s2: 0, s3: 0 } : null })} />Temel yıl toplamlarını elle gir (faaliyet verisi yoksa)</label>
      {c.baseline && (['s1', 's2', 's3'] as const).map((k, i) => <Num key={k} label={`Kapsam ${i + 1}`} unit="t CO₂e" value={c.baseline![k]} onChange={v => set({ baseline: { ...c.baseline!, [k]: v ?? 0 } })} />)}
      <label className="check" style={{ gridColumn: 'span 4' }}><input type="checkbox" checked={!!c.target} onChange={e => set({ target: e.target.checked ? { year: 2035, s12pct: 50, s3pct: 30 } : null })} />Azaltım hedefi var</label>
      {c.target && <><Num year label="Hedef yılı" value={c.target.year} onChange={v => set({ target: { ...c.target!, year: v ?? 0 } })} /><Num label="Kapsam 1 ve 2 azaltımı" unit="%" value={c.target.s12pct} onChange={v => set({ target: { ...c.target!, s12pct: v ?? 0 } })} /><Num label="Kapsam 3 azaltımı" unit="%" value={c.target.s3pct} onChange={v => set({ target: { ...c.target!, s3pct: v ?? 0 } })} /></>}</div></Panel>
    {native && <Version />}
    <Panel title="Yedek ve sıfırlama" sub={native ? 'Veriler bu bilgisayarda saklanır. Program her gün ilk kayıtta yedek alır ve son 14 yedeği tutar.' : 'Tarayıcı önizlemesi. Veriler bu tarayıcıda saklanır.'}><div className="actions">
      <Button onClick={() => run(saveFile(`yaprak-yedek-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(s, null, 1)))}>Yedeği kaydet</Button>
      <label className="btn plain">Yedekten aç<input type="file" accept=".json" hidden onChange={e => { run(restore(e.target.files?.[0])); e.target.value = '' }} /></label>
      <Button kind="danger" onClick={() => setReset(true)}>{s.demo ? 'Örnek veriyi temizle' : 'Tüm veriyi sil'}</Button></div></Panel>
    {reset && <Modal title={s.demo ? 'Örnek veriyi temizle' : 'Tüm veriyi sil'} onClose={() => setReset(false)} footer={<><Button onClick={() => setReset(false)}>Vazgeç</Button><Button kind="danger" onClick={() => { const e = emptyState(), y = c.year; replaceState({ ...e, company: { ...e.company, name: s.demo ? 'Kuruluşum' : c.name, year: y, baseYear: y }, sites: [{ id: uid(), code: '1000', name: 'Merkez', city: '', country: 'Türkiye', share: 100 }] }); setReset(false) }}>{s.demo ? 'Temizle ve başla' : 'Kalıcı olarak sil'}</Button></>}>
      <p>{s.demo ? 'Örnek şirketin tüm verisi silinir ve boş bir kuruluşla başlarsınız.' : 'Tüm faaliyet verisi, ürünler, akışlar ve bağlantılar silinir. Önce yedek almanızı öneririz.'}</p></Modal>}
  </Page>
}

function Version() {
  const [info, setInfo] = useState<{ version: string; supported: boolean } | null>(null), [next, setNext] = useState<NewVersion | null>(), [step, setStep] = useState<'' | 'denetle' | 'indir'>(''), [pct, setPct] = useState(0), [error, setError] = useState('')
  useEffect(() => { run(native!.updateInfo().then(setInfo)); return native!.onUpdate(setPct) }, [])
  if (!info) return null
  const act = async (s: 'denetle' | 'indir', fn: () => Promise<void>) => { setStep(s); setError(''); try { await fn() } catch (e) { setError((e as Error).message); setStep('') } }
  const check = () => act('denetle', async () => { setNext(await native!.updateCheck()); setStep('') })
  // Başarılıysa program kapanır; bu yüzden adım sıfırlanmaz
  const install = () => act('indir', async () => { setPct(0); await native!.updateInstall() })
  return <Panel title="Program sürümü" sub={`Yüklü sürüm ${info.version}`} actions={info.supported && (next ? <Button kind="primary" disabled={!!step} onClick={install}>{step === 'indir' ? 'Güncelleniyor' : `${next.version} sürümüne güncelle`}</Button> : <Button disabled={!!step} onClick={check}>{step ? 'Denetleniyor' : 'Güncellemeyi denetle'}</Button>)}>
    {error && <Notes items={[{ level: 'hata', text: error }]} />}
    {!info.supported ? <p className="muted">Bu kopya kurulum dosyasıyla yüklenmediği için kendini güncelleyemez. Yaprak-Kurulum dosyasıyla bir kez kurarsanız sonraki sürümleri buradan alırsınız. Verileriniz aynı yerde kalır.</p>
      : step === 'indir' ? <><progress max={100} value={pct} aria-label="İndirme" /><p className="muted">{pct < 100 ? `İndiriliyor, %${pct}` : 'Kuruluyor. Program kapanıp yeniden açılacak.'}</p></>
      : next ? <p>{next.version} sürümü hazır{next.size ? ` (${nf(next.size / 1e6)} MB)` : ''}. Program kapanır, güncellenir ve yeniden açılır. Verileriniz ve bağlantılarınız kalır. <a className="linkish" href={next.url} target="_blank" rel="noreferrer">Neler değişti?</a></p>
      : <p className="muted">{next === null ? 'En güncel sürümü kullanıyorsunuz.' : 'Program yalnızca düğmeye bastığınızda github.com adresine bağlanır. Verileriniz gönderilmez.'}</p>}
  </Panel>
}
