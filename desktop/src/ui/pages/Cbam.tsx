import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { cbamFactor, computeCbam, markup, sectorOf, SECTORS, type CbamResult } from '../../engine/cbam'
import type { CbamGood, CbamSector, CbamState, Precursor } from '../../engine/types'
import { exportSheets } from '../../excel'
import { go, nf, num, pct, run, uid, update, useApp, useFactors } from '../../store'
import { Bars } from '../charts'
import { Button, Empty, Notes, Num, NumInput, Page, Panel, Segmented, Select, Text } from '../kit'
import { PrintButton } from './Gri'

const see = (v: number) => nf(v, 3)
export function Cbam() {
  const s = useApp(), factors = useFactors(), year = s.company.year, c = s.cbam
  const [view, setView] = useState<'veri' | 'rapor'>('veri')
  const res = useMemo(() => computeCbam(s, factors, year), [s, factors, year])
  const set = (p: Partial<CbamState>) => update(x => ({ ...x, cbam: { ...x.cbam, ...p } }))
  const setGood = (id: string, p: Partial<CbamGood>) => update(x => ({ ...x, cbam: { ...x.cbam, goods: x.cbam.goods.map(g => g.id === id ? { ...g, ...p } : g) } }))
  const free = s.products.filter(p => !c.goods.some(g => g.productId === p.id))
  const add = () => { const p = free[0]; if (!p) return; set({ goods: [...c.goods, { id: uid(), productId: p.id, cn: p.cn ?? '', sector: sectorOf(p.cn ?? '') ?? 'demir-celik', route: '', exportedT: 0, precursors: [], defaultValue: null, benchmark: null, carbonPricePaid: 0 }] }) }
  const site = s.sites.find(x => x.id === c.installationSiteId)
  const exp = () => exportSheets(`cbam-${year}.xlsx`, [
    { name: 'Tesis', head: ['Alan', 'Değer'], rows: [['Raporlama dönemi', `01.01.${year} - 31.12.${year}`], ['İşletmeci', c.operator], ['Sicil no', c.regNo], ['Tesis', site?.name], ['CBAM Sicil tesis kimliği', c.registryId], ['Adres', site?.address], ['Şehir', site?.city], ['Ülke', site?.country], ['UN/LOCODE', site?.unlocode], ['Enlem', site?.lat], ['Boylam', site?.lon], ['Doğrulayıcı', c.verifier]] },
    { name: 'Mallar', head: ['Ürün', 'CN kodu', 'Sektör', 'Üretim rotası', 'Üretim (t)', 'AB ihracatı (t)', 'Tesis içi doğrudan (t CO2e/t)', 'Tesis içi dolaylı', 'Öncül doğrudan', 'Öncül dolaylı', 'Özgül gömülü doğrudan', 'Özgül gömülü dolaylı', 'Yükümlülüğe esas', 'Toplam gömülü (t CO2e)', 'Varsayılan değer payı', 'Ödenen karbon fiyatı (EUR)'],
      rows: res.map(r => [r.productName, r.good.cn, SECTORS[r.good.sector].label, r.good.route, r.productionT, r.good.exportedT, r.ownDirect, r.ownIndirect, r.preDirect, r.preIndirect, r.seeDirect, r.seeIndirect, r.seeRelevant, r.totalT, r.defaultShare, r.good.carbonPricePaid]) },
    { name: 'Öncüller', head: ['Ürün', 'Öncül', 'CN kodu', 'Menşe', 'Üreten tesis', 't öncül / t ürün', 'SEE doğrudan', 'SEE dolaylı', 'Dayanak'], rows: res.flatMap(r => r.good.precursors.map(p => [r.productName, p.name, p.cn, p.country, p.installation, p.ratio, p.seeDirect, p.seeIndirect, p.basis === 'gercek' ? 'Gerçek veri' : 'Varsayılan değer'])) },
    { name: 'Uyarılar', head: ['Ürün', 'Uyarı'], rows: res.flatMap(r => r.warnings.map(w => [r.productName, w])) },
  ])
  return <Page title="CBAM" sub={`Sınırda karbon düzenlemesi, ${year} dönemi. Gömülü emisyonlar enerji akışından hesaplanır.`} actions={<>
    <Segmented label="Görünüm" value={view} onChange={setView} options={[{ value: 'veri', label: 'Veri girişi' }, { value: 'rapor', label: 'Rapor' }]} />
    <Button onClick={() => run(exp())} disabled={!res.length}>Excel'e aktar</Button>{view === 'rapor' && <PrintButton name={`cbam-${year}.pdf`} title={`CBAM emisyon özeti ${year}`} />}</>}>
    {view === 'rapor' ? <Report res={res} /> : <>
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
        <Num label="AB'ye ihraç edilen" unit="t" value={g.exportedT} onChange={v => set({ exportedT: v ?? 0 })} /><Num label="Ödenen karbon fiyatı" unit="€" value={g.carbonPricePaid} onChange={v => set({ carbonPricePaid: v ?? 0 })} />
        <Num label="AB varsayılan değeri" nullable unit="t / t" value={g.defaultValue} onChange={defaultValue => set({ defaultValue })} hint="2025/2621 Ek I, artırımsız" /><Num label="AB kıyas değeri" nullable unit="t / t" value={g.benchmark} onChange={benchmark => set({ benchmark })} hint="2025/2620" />
      </div></div>
    <h3>Öncül maddeler</h3>
    <div className="scroll"><table className="edit"><thead><tr><th>Ad</th><th>CN kodu</th><th>Menşe</th><th>Üreten tesis</th><th>t / t ürün</th><th>Doğrudan SEE</th><th>Dolaylı SEE</th><th>Dayanak</th><th /></tr></thead><tbody>{g.precursors.map(p => <tr key={p.id}>
      <td><input aria-label="Öncül adı" value={p.name} onChange={e => setPre(p.id, { name: e.target.value })} /></td><td><input aria-label="Öncül CN kodu" value={p.cn} size={9} onChange={e => setPre(p.id, { cn: e.target.value })} /></td><td><input aria-label="Menşe ülke" value={p.country} size={3} onChange={e => setPre(p.id, { country: e.target.value })} /></td><td><input aria-label="Üreten tesis" value={p.installation ?? ''} onChange={e => setPre(p.id, { installation: e.target.value })} /></td>
      <td><NumInput aria-label="Oran" value={p.ratio} onChange={v => setPre(p.id, { ratio: v ?? 0 })} /></td><td><NumInput aria-label="Doğrudan SEE" value={p.seeDirect} onChange={v => setPre(p.id, { seeDirect: v ?? 0 })} /></td><td><NumInput aria-label="Dolaylı SEE" value={p.seeIndirect} onChange={v => setPre(p.id, { seeIndirect: v ?? 0 })} /></td>
      <td><select aria-label="Dayanak" value={p.basis} onChange={e => setPre(p.id, { basis: e.target.value as Precursor['basis'] })}><option value="gercek">Gerçek veri</option><option value="varsayilan">Varsayılan</option></select></td>
      <td><Button kind="ghost" aria-label={`${p.name} öncülünü sil`} icon={<Trash2 size={15} />} onClick={() => set({ precursors: g.precursors.filter(x => x.id !== p.id) })} /></td></tr>)}</tbody></table></div>
    <Button kind="ghost" icon={<Plus size={15} />} onClick={() => set({ precursors: [...g.precursors, { id: uid(), name: '', cn: '', country: 'TR', ratio: 0, seeDirect: 0, seeIndirect: 0, basis: 'gercek' }] })}>Öncül ekle</Button>
    <Notes items={r.warnings.map(text => ({ level: 'uyari', text }))} />
  </Panel>
}

function Report({ res }: { res: CbamResult[] }) {
  const s = useApp(), c = s.cbam, year = s.company.year, site = s.sites.find(x => x.id === c.installationSiteId)
  const must: [string, string | undefined][] = [['İşletmeci', c.operator], ['Sicil no', c.regNo], ['Tesis', site?.name], ['CBAM Sicil tesis kimliği', c.registryId], ['Adres', site && [site.address, site.city, site.country].filter(Boolean).join(', ')], ['UN/LOCODE', site?.unlocode], ['Koordinatlar', site?.lat && site.lon ? `${site.lat}, ${site.lon}` : ''], ['Doğrulayıcı', c.verifier]]
  return <article className="report">
    <header className="cover small"><p>{s.company.name}</p><h1>CBAM emisyon özeti</h1><p>01.01.{year} – 31.12.{year}</p></header>
    {s.demo && <p className="demoNote">Bu rapor kurgusal örnek verilerle üretilmiştir.</p>}
    <section><h2>1. İşletmeci ve tesis</h2><table className="kvt"><tbody>{must.map(([k, v]) => <tr key={k}><th>{k}</th><td className={v ? '' : 'miss'}>{v || 'Girilmedi'}</td></tr>)}</tbody></table></section>
    <section><h2>2. Özgül gömülü emisyonlar</h2><p>Değerler t CO₂e / t ürün.</p><table><thead><tr><th>Mal</th><th>CN kodu</th><th className="r">Tesis içi doğrudan</th><th className="r">Öncül doğrudan</th><th className="r">Toplam doğrudan</th><th className="r">Toplam dolaylı</th><th className="r">Yükümlülüğe esas</th></tr></thead><tbody>{res.map(r => <tr key={r.good.id}><td>{r.productName}</td><td className="nowrap">{r.good.cn}</td><td className="r">{see(r.ownDirect)}</td><td className="r">{see(r.preDirect)}</td><td className="r">{see(r.seeDirect)}</td><td className="r">{see(r.seeIndirect)}</td><td className="r"><b>{see(r.seeRelevant)}</b></td></tr>)}</tbody></table></section>
    <section><h2>3. Miktarlar</h2><table><thead><tr><th>Mal</th><th>Sektör</th><th>Rota</th><th className="r">Üretim, t</th><th className="r">AB ihracatı, t</th><th className="r">Toplam gömülü, t CO₂e</th><th className="r">Varsayılan değer payı</th><th className="r">Ödenen karbon fiyatı, €</th></tr></thead><tbody>{res.map(r => <tr key={r.good.id}><td>{r.productName}</td><td>{SECTORS[r.good.sector].label}</td><td>{r.good.route || '—'}</td><td className="r">{nf(r.productionT)}</td><td className="r">{nf(r.good.exportedT)}</td><td className="r">{num(r.totalT)}</td><td className="r">{pct(r.defaultShare)}</td><td className="r">{nf(r.good.carbonPricePaid)}</td></tr>)}</tbody></table></section>
    <section><h2>4. Öncül maddeler</h2>{res.some(r => r.good.precursors.length) ? <table><thead><tr><th>Mal</th><th>Öncül</th><th>CN kodu</th><th>Menşe</th><th>Üreten tesis</th><th className="r">t / t ürün</th><th className="r">Doğrudan</th><th className="r">Dolaylı</th><th>Dayanak</th></tr></thead><tbody>{res.flatMap(r => r.good.precursors.map(p => <tr key={p.id}><td>{r.productName}</td><td>{p.name}</td><td className="nowrap">{p.cn}</td><td>{p.country}</td><td>{p.installation || '—'}</td><td className="r">{see(p.ratio)}</td><td className="r">{see(p.seeDirect)}</td><td className="r">{see(p.seeIndirect)}</td><td>{p.basis === 'gercek' ? 'Gerçek' : 'Varsayılan'}</td></tr>))}</tbody></table> : <p>Öncül madde girilmedi.</p>}</section>
    <section><h2>5. Yöntem</h2><ul>
      <li>Tesis içi emisyon, enerji akışındaki sayaç okumalarıyla üretim adımlarına, oradan üretim kütlesiyle ürünlere dağıtıldı.</li>
      <li>Yakıt emisyonunda yalnızca CO₂ sayıldı. Satın alınan ısı doğrudan, elektrik dolaylı emisyondur. Biyokütle CO₂'si sıfır alındı; sürdürülebilirlik ölçütlerini ayrıca belgelemeniz gerekir.</li>
      <li>Özgül gömülü emisyon = tesis içi emisyon + Σ (öncül oranı × öncülün özgül emisyonu).</li>
      <li>Dolaylı emisyon şebeke faktörü: {c.gridFactor != null ? `${num(c.gridFactor)} kg CO₂/MWh, kuruluşça girildi` : 'emisyon faktörü kütüphanesindeki değer'}.</li></ul>
      <p className="fine">Bu belge (AB) 2025/2547 sayılı Uygulama Tüzüğü'nün işletmeci raporu için istediği temel bilgileri özetler. Komisyon'un resmi rapor şablonunun ve akredite doğrulayıcı raporunun yerine geçmez.</p></section>
    <Notes items={res.flatMap(r => r.warnings.map(w => ({ level: 'uyari' as const, text: `${r.productName}: ${w}` })))} />
  </article>
}
