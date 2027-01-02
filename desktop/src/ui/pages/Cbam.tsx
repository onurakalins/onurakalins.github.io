import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { cbamFactor, computeCbam, markup, sectorOf, SECTORS, type CbamResult, type Lang } from '../../engine/cbam'
import { cbamSheets, TEXT, untranslated } from '../../engine/cbamText'
import type { CbamGood, CbamSector, CbamState, Precursor } from '../../engine/types'
import { exportSheets } from '../../excel'
import { go, nf, num, pct, periodLabel, run, uid, update, useApp, useFactors } from '../../store'
import { Bars } from '../charts'
import { Button, Empty, Notes, Num, NumInput, Page, Panel, Segmented, Select, Text } from '../kit'
import { CbamReport } from './CbamReport'
import { PrintButton } from './Gri'

const see = (v: number) => nf(v, 3)
export function Cbam() {
  const s = useApp(), factors = useFactors(), year = s.company.year, c = s.cbam
  const [view, setView] = useState<'veri' | 'rapor'>('veri')
  // AB'ye sunulan rapor İngilizce olmak zorunda
  const [lang, setLang] = useState<Lang>('en')
  const res = useMemo(() => computeCbam(s, factors, year), [s, factors, year])
  const set = (p: Partial<CbamState>) => update(x => ({ ...x, cbam: { ...x.cbam, ...p } }))
  const setGood = (id: string, p: Partial<CbamGood>) => update(x => ({ ...x, cbam: { ...x.cbam, goods: x.cbam.goods.map(g => g.id === id ? { ...g, ...p } : g) } }))
  const free = s.products.filter(p => !c.goods.some(g => g.productId === p.id))
  const add = () => { const p = free[0]; if (!p) return; set({ goods: [...c.goods, { id: uid(), productId: p.id, cn: p.cn ?? '', sector: sectorOf(p.cn ?? '') ?? 'demir-celik', route: '', exportedT: 0, precursors: [], defaultValue: null, benchmark: null, carbonPricePaid: 0 }] }) }
  const out = useMemo(() => lang === 'tr' ? res : computeCbam(s, factors, year, lang), [s, factors, year, lang, res])
  const missing = lang === 'en' ? untranslated(s) : []
  const suffix = lang === 'en' ? '-en' : ''
  const exp = () => exportSheets(`cbam-${year}${suffix}.xlsx`, cbamSheets(s, out, lang), true)
  return <Page db={['cbam_mallari', 'cbam_onculleri', 'cbam_ayarlari']} title="CBAM" sub={`Sınırda karbon düzenlemesi, ${year} dönemi. Gömülü emisyonlar enerji akışından hesaplanır.`} actions={<>
    <Segmented label="Görünüm" value={view} onChange={setView} options={[{ value: 'veri', label: 'Veri girişi' }, { value: 'rapor', label: 'Rapor' }]} />
    {view === 'rapor' && <><Segmented label="Rapor dili" value={lang} onChange={setLang} options={[{ value: 'en', label: 'İngilizce' }, { value: 'tr', label: 'Türkçe' }]} />
      <Button onClick={() => run(exp())} disabled={!res.length}>Excel'e aktar</Button><PrintButton name={`cbam-${year}${suffix}.pdf`} title={`${TEXT[lang].title} ${year}`} /></>}</>}>
    {view === 'rapor' ? <>
      {!!missing.length && <div className="noprint"><Notes items={[{ level: 'uyari', text: `İngilizcesi girilmeyen alanlar raporda Türkçe görünür. ${missing.join('; ')}.`, onClick: () => setView('veri') }]} /></div>}
      <CbamReport res={out} lang={lang} /></> : <>
      <Panel title="İşletmeci ve tesis"><div className="form four">
        <Text label="İşletmeci" value={c.operator} onChange={operator => set({ operator })} /><Text label="Sicil no" value={c.regNo} onChange={regNo => set({ regNo })} /><Select label="Tesis" value={c.installationSiteId} onChange={installationSiteId => set({ installationSiteId })} empty="Seçin" options={s.sites.map(x => ({ value: x.id, label: x.name }))} /><Text label="CBAM Sicil tesis kimliği" value={c.registryId} onChange={registryId => set({ registryId })} />
        <Text label="Doğrulayıcı kuruluş" value={c.verifier} onChange={verifier => set({ verifier })} /><Num label="Sertifika fiyatı" unit="€ / t" value={c.certPrice} onChange={v => set({ certPrice: v ?? 0 })} hint="Maliyet tahmini için" /><Num label="Şebeke faktörü" nullable unit="kg CO₂ / MWh" value={c.gridFactor} onChange={gridFactor => set({ gridFactor })} placeholder="Kütüphanedeki" hint="CBAM için ayrı değer kullanacaksanız girin" />
      </div></Panel>
      {res.map(r => <Good key={r.good.id} r={r} set={p => setGood(r.good.id, p)} remove={() => update(x => ({ ...x, cbam: { ...x.cbam, goods: x.cbam.goods.filter(g => g.id !== r.good.id) } }), 'Mal silindi')} />)}
      {!res.length && <Panel><Empty title="CBAM malı eklenmedi">Demir çelik, alüminyum, çimento, gübre ya da hidrojen ürünlerinizi ekleyin.</Empty></Panel>}
      {free.length ? <Button icon={<Plus size={16} />} onClick={add}>Ürün listesinden mal ekle</Button> : !s.products.length && <Button onClick={() => go('urun')}>Önce ürün ekle</Button>}
    </>}
  </Page>
}

function Good({ r, set, remove }: { r: CbamResult; set: (p: Partial<CbamGood>) => void; remove: () => void }) {
  const s = useApp(), g = r.good, year = s.company.year, sec = SECTORS[g.sector]
  const setPre = (id: string, p: Partial<Precursor>) => set({ precursors: g.precursors.map(x => x.id === id ? { ...x, ...p } : x) })
  const pick = (productId: string) => { const cn = s.products.find(p => p.id === productId)?.cn ?? ''; set({ productId, cn, sector: sectorOf(cn) ?? g.sector }) }
  const known = s.customFactors.filter(f => f.supplier?.seeDirect != null)
  const take = (id: string) => { const f = known.find(x => x.id === id)?.supplier; if (f) set({ precursors: [...g.precursors, { id: uid(), name: s.materials.find(m => m.id === f.materialId)?.name ?? '', cn: f.cn ?? '', country: f.country ?? '', installation: f.installation, ratio: 0, seeDirect: f.seeDirect!, seeIndirect: f.seeIndirect ?? 0, basis: 'gercek' }] }) }
  return <Panel title={`${r.productName}, CN ${g.cn || 'girilmedi'}`} sub={`${sec.label}. Yükümlülük: ${sec.indirect ? 'doğrudan ve dolaylı' : 'yalnızca doğrudan'} emisyonlar`} actions={<Button kind="ghost" aria-label="Malı sil" icon={<Trash2 size={16} />} onClick={remove} />}>
    <div className="cbamgood">
      <div><p className="big">{see(r.seeRelevant)}<small> t CO₂e / t ürün</small></p>
        <Bars unit="t CO₂e / t" format={see} rows={[{ key: 'a', label: 'Tesis içi, doğrudan', value: r.ownDirect }, { key: 'b', label: 'Öncüller, doğrudan', value: r.preDirect }, ...(sec.indirect ? [{ key: 'c', label: 'Tesis içi, dolaylı', value: r.ownIndirect }, { key: 'd', label: 'Öncüller, dolaylı', value: r.preIndirect }] : [])]} />
        <dl className="sum"><div><dt>Dolaylı{sec.indirect ? '' : ', yalnızca bilgi'}</dt><dd>{see(r.seeIndirect)} t / t</dd></div><div><dt>Toplam gömülü</dt><dd>{num(r.totalT)} t CO₂e</dd></div>
          {r.defaultWithMarkup != null && <div><dt>Varsayılan değer, %{nf(markup(g.sector, year) * 100)} artırımlı</dt><dd>{see(r.defaultWithMarkup)} t / t</dd></div>}
          {r.freeAdj != null && <div><dt>Kıyas × CBAM katsayısı ({pct(cbamFactor(year))})</dt><dd>{see(r.freeAdj)} t / t</dd></div>}
          <div><dt>Tahmini sertifika maliyeti</dt><dd>{r.cost != null && s.cbam.certPrice ? `${nf(r.cost)} €` : 'Kıyas değeri ve fiyat girin'}</dd></div></dl></div>
      <div className="form">
        <Select label="Ürün" value={g.productId} onChange={pick} options={s.products.map(p => ({ value: p.id, label: p.name }))} /><Text label="CN kodu" value={g.cn} onChange={cn => set({ cn, sector: sectorOf(cn) ?? g.sector })} />
        <Select label="Sektör" value={g.sector} onChange={v => set({ sector: v as CbamSector })} options={Object.entries(SECTORS).map(([value, x]) => ({ value, label: x.label }))} /><Text label="Üretim rotası" value={g.route} onChange={route => set({ route })} />
        <Text label="İngilizce ad" value={g.nameEn ?? ''} onChange={nameEn => set({ nameEn })} hint="AB'ye giden raporda" /><Text label="İngilizce üretim rotası" value={g.routeEn ?? ''} onChange={routeEn => set({ routeEn })} />
        <Num label="AB'ye ihraç edilen" unit="t" value={g.exportedT} onChange={v => set({ exportedT: v ?? 0 })} /><Num label="Ödenen karbon fiyatı" unit="€" value={g.carbonPricePaid} onChange={v => set({ carbonPricePaid: v ?? 0 })} />
        <Num label="AB varsayılan değeri" nullable unit="t / t" value={g.defaultValue} onChange={defaultValue => set({ defaultValue })} hint="2025/2621 Ek I, artırımsız" /><Num label="AB kıyas değeri" nullable unit="t / t" value={g.benchmark} onChange={benchmark => set({ benchmark })} hint="2025/2620" />
      </div></div>
    <h3>Öncül maddeler</h3>
    <div className="scroll"><table className="edit"><thead><tr><th>Ad</th><th>İngilizce ad</th><th>CN kodu</th><th>Menşe</th><th>Üreten tesis</th><th>t / t ürün</th><th>Doğrudan SEE</th><th>Dolaylı SEE</th><th>Dayanak</th><th /></tr></thead><tbody>{g.precursors.map(p => <tr key={p.id}>
      <td><input aria-label="Öncül adı" value={p.name} onChange={e => setPre(p.id, { name: e.target.value })} /></td><td><input aria-label="Öncülün İngilizce adı" value={p.nameEn ?? ''} onChange={e => setPre(p.id, { nameEn: e.target.value })} /></td><td><input aria-label="Öncül CN kodu" value={p.cn} size={9} onChange={e => setPre(p.id, { cn: e.target.value })} /></td><td><input aria-label="Menşe ülke" value={p.country} size={3} onChange={e => setPre(p.id, { country: e.target.value })} /></td><td><input aria-label="Üreten tesis" value={p.installation ?? ''} onChange={e => setPre(p.id, { installation: e.target.value })} /></td>
      <td><NumInput aria-label="Oran" value={p.ratio} onChange={v => setPre(p.id, { ratio: v ?? 0 })} /></td><td><NumInput aria-label="Doğrudan SEE" value={p.seeDirect} onChange={v => setPre(p.id, { seeDirect: v ?? 0 })} /></td><td><NumInput aria-label="Dolaylı SEE" value={p.seeIndirect} onChange={v => setPre(p.id, { seeIndirect: v ?? 0 })} /></td>
      <td><select aria-label="Dayanak" value={p.basis} onChange={e => setPre(p.id, { basis: e.target.value as Precursor['basis'] })}><option value="gercek">Gerçek veri</option><option value="varsayilan">Varsayılan</option></select></td>
      <td><Button kind="ghost" aria-label={`${p.name} öncülünü sil`} icon={<Trash2 size={15} />} onClick={() => set({ precursors: g.precursors.filter(x => x.id !== p.id) })} /></td></tr>)}</tbody></table></div>
    <Button kind="ghost" icon={<Plus size={15} />} onClick={() => set({ precursors: [...g.precursors, { id: uid(), name: '', cn: '', country: 'TR', ratio: 0, seeDirect: 0, seeIndirect: 0, basis: 'gercek' }] })}>Öncül ekle</Button>
    {!!known.length && <select aria-label="Tedarikçi verisinden öncül ekle" value="" onChange={e => take(e.target.value)}><option value="">Tedarikçi verisinden ekle</option>{known.map(f => <option key={f.id} value={f.id}>{f.name} ({periodLabel(f.supplier!.from)})</option>)}</select>}
    <Notes items={r.warnings.map(text => ({ level: 'uyari', text }))} />
  </Panel>
}
