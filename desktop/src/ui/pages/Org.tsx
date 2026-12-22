import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { emptyState } from '../../data/demo'
import type { AppState, Company, Site } from '../../engine/types'
import { getState, native, replaceState, run, saveFile, toast, uid, update, useApp } from '../../store'
import { Button, Modal, Num, NumInput, Page, Panel, Select, Text } from '../kit'

export function Org() {
  const s = useApp(), c = s.company, [reset, setReset] = useState(false)
  const set = (p: Partial<Company>) => update(x => ({ ...x, company: { ...x.company, ...p } }))
  const setSite = (id: string, p: Partial<Site>) => update(x => ({ ...x, sites: x.sites.map(o => o.id === id ? { ...o, ...p } : o) }))
  const inUse = (id: string) => s.activities.some(a => a.siteId === id) || s.flows.some(f => f.siteId === id) || s.products.some(p => p.siteId === id)
  const restore = async (f?: File) => {
    if (!f) return
    const j = JSON.parse(await f.text()) as AppState
    if (j.schema !== 1 || !Array.isArray(j.activities) || !Array.isArray(j.sites)) throw new Error('Bu dosya bir Yaprak yedeği değil.')
    const prev = getState(); replaceState(j); toast('Yedek açıldı', 'ok', prev)
  }
  const text = (k: 'address' | 'city' | 'code' | 'name' | 'unlocode' | 'lat' | 'lon', x: Site, size?: number) => <td><input aria-label={{ address: 'Adres', city: 'Şehir', code: 'Kod', name: 'Tesis adı', unlocode: 'UN/LOCODE', lat: 'Enlem', lon: 'Boylam' }[k]} size={size} value={x[k] ?? ''} onChange={e => setSite(x.id, { [k]: e.target.value })} /></td>
  return <Page title="Kuruluş ve tesisler" sub="Buradaki sınırlar tüm hesapları ve raporları etkiler.">
    <Panel title="Kuruluş"><div className="form four"><Text label="Ad" value={c.name} onChange={name => set({ name })} /><Text label="Sektör" value={c.sector} onChange={sector => set({ sector })} /><Text label="Adres" value={c.address} onChange={address => set({ address })} /><Text label="İletişim" value={c.contact} onChange={contact => set({ contact })} />
      <Select label="Konsolidasyon yaklaşımı" value={c.consolidation} onChange={v => set({ consolidation: v as Company['consolidation'] })} options={[{ value: 'operasyonel', label: 'Operasyonel kontrol' }, { value: 'finansal', label: 'Finansal kontrol' }, { value: 'sermaye', label: 'Sermaye payı' }]} hint={c.consolidation === 'sermaye' ? 'Emisyonlar tesis payıyla çarpılır' : 'Kontrol edilen tesis %100 sayılır, payı 0 olan dışarıda kalır'} />
      <Select label="Küresel ısınma potansiyeli" value={c.gwp} onChange={v => set({ gwp: v as Company['gwp'] })} options={[{ value: 'AR6', label: 'IPCC AR6' }, { value: 'AR5', label: 'IPCC AR5' }]} hint="CBAM hesabı her zaman AR5 kullanır" />
      <Num label="Ciro" unit="milyon TL" value={c.revenueMTRY} onChange={v => set({ revenueMTRY: v ?? 0 })} /><Num label="Çalışan sayısı" value={c.employees} onChange={v => set({ employees: v ?? 0 })} /></div></Panel>
    <Panel title="Temel yıl ve hedef"><div className="form four"><Num year label="Temel yıl" value={c.baseYear} onChange={v => set({ baseYear: v ?? c.year })} /><Text label="Seçim gerekçesi" span={3} value={c.baseYearReason} onChange={baseYearReason => set({ baseYearReason })} />
      <label className="check" style={{ gridColumn: 'span 4' }}><input type="checkbox" checked={!!c.baseline} onChange={e => set({ baseline: e.target.checked ? { s1: 0, s2: 0, s3: 0 } : null })} />Temel yıl toplamlarını elle gir (faaliyet verisi yoksa)</label>
      {c.baseline && (['s1', 's2', 's3'] as const).map((k, i) => <Num key={k} label={`Kapsam ${i + 1}`} unit="t CO₂e" value={c.baseline![k]} onChange={v => set({ baseline: { ...c.baseline!, [k]: v ?? 0 } })} />)}
      <label className="check" style={{ gridColumn: 'span 4' }}><input type="checkbox" checked={!!c.target} onChange={e => set({ target: e.target.checked ? { year: 2035, s12pct: 50, s3pct: 30 } : null })} />Azaltım hedefi var</label>
      {c.target && <><Num year label="Hedef yılı" value={c.target.year} onChange={v => set({ target: { ...c.target!, year: v ?? 0 } })} /><Num label="Kapsam 1 ve 2 azaltımı" unit="%" value={c.target.s12pct} onChange={v => set({ target: { ...c.target!, s12pct: v ?? 0 } })} /><Num label="Kapsam 3 azaltımı" unit="%" value={c.target.s3pct} onChange={v => set({ target: { ...c.target!, s3pct: v ?? 0 } })} /></>}</div></Panel>
    <Panel title="Tesisler" sub="Kod alanına SAP üretim yeri kodunu yazarsanız aktarımlar kendiliğinden eşlenir" actions={<Button icon={<Plus size={16} />} onClick={() => update(x => ({ ...x, sites: [...x.sites, { id: uid(), code: '', name: 'Yeni tesis', city: '', country: 'Türkiye', share: 100 }] }))}>Tesis ekle</Button>}>
      <div className="scroll"><table className="edit"><thead><tr><th>Kod</th><th>Ad</th><th>Adres</th><th>Şehir</th><th>UN/LOCODE</th><th>Enlem</th><th>Boylam</th><th>Pay, %</th><th /></tr></thead><tbody>{s.sites.map(x => <tr key={x.id}>{text('code', x, 6)}{text('name', x)}{text('address', x)}{text('city', x, 9)}{text('unlocode', x, 7)}{text('lat', x, 6)}{text('lon', x, 6)}<td><NumInput aria-label="Pay" value={x.share} onChange={v => setSite(x.id, { share: Math.min(100, Math.max(0, v ?? 0)) })} /></td>
        <td><Button kind="ghost" aria-label={`${x.name} tesisini sil`} disabled={inUse(x.id)} title={inUse(x.id) ? 'Verisi olan tesis silinemez' : undefined} icon={<Trash2 size={15} />} onClick={() => update(o => ({ ...o, sites: o.sites.filter(k => k.id !== x.id) }), 'Tesis silindi')} /></td></tr>)}</tbody></table></div></Panel>
    <Panel title="Yedek ve sıfırlama" sub={native ? 'Veriler bu bilgisayarda saklanır. Program her gün ilk kayıtta yedek alır ve son 14 yedeği tutar.' : 'Tarayıcı önizlemesi. Veriler bu tarayıcıda saklanır.'}><div className="actions">
      <Button onClick={() => run(saveFile(`yaprak-yedek-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(s, null, 1)))}>Yedeği kaydet</Button>
      <label className="btn plain">Yedekten aç<input type="file" accept=".json" hidden onChange={e => { run(restore(e.target.files?.[0])); e.target.value = '' }} /></label>
      <Button kind="danger" onClick={() => setReset(true)}>{s.demo ? 'Örnek veriyi temizle' : 'Tüm veriyi sil'}</Button></div></Panel>
    {reset && <Modal title={s.demo ? 'Örnek veriyi temizle' : 'Tüm veriyi sil'} onClose={() => setReset(false)} footer={<><Button onClick={() => setReset(false)}>Vazgeç</Button><Button kind="danger" onClick={() => { const e = emptyState(), y = c.year; replaceState({ ...e, company: { ...e.company, name: s.demo ? 'Kuruluşum' : c.name, year: y, baseYear: y }, sites: [{ id: uid(), code: '1000', name: 'Merkez', city: '', country: 'Türkiye', share: 100 }] }); setReset(false) }}>{s.demo ? 'Temizle ve başla' : 'Kalıcı olarak sil'}</Button></>}>
      <p>{s.demo ? 'Örnek şirketin tüm verisi silinir ve boş bir kuruluşla başlarsınız.' : 'Tüm faaliyet verisi, ürünler, akışlar ve bağlantılar silinir. Önce yedek almanızı öneririz.'}</p></Modal>}
  </Page>
}
