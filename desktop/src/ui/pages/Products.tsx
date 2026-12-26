import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { unitEmission } from '../../engine/calc'
import { MAT } from '../../engine/master'
import { yearLine } from '../../engine/tedarikci'
import { rebase } from '../../engine/units'
import { computePcf, STAGES, type Boundary } from '../../engine/product'
import { looseHauls } from '../../engine/tasimaUrun'
import type { Product, StageKey } from '../../engine/types'
import { exportSheets } from '../../excel'
import { choose, go, exact, nf, pct, run, uid, update, useApp, useFactors } from '../../store'
import { Bars } from '../charts'
import { Button, Empty, Notes, Num, NumInput, Options, Page, Panel, Segmented, Select, Text } from '../kit'
import { useSourceOptions } from './Activities'

export function Products({ id }: { id?: string }) {
  const s = useApp(), factors = useFactors(), year = s.company.year
  const p = s.products.find(x => x.id === id)
  const add = () => { const n: Product = { id: uid(), sku: '', name: 'Yeni ürün', unit: 'adet', massKg: 1, siteId: s.sites[0]?.id ?? '', production: {}, lines: [] }; update(x => ({ ...x, products: [...x.products, n] })); go('urun', n.id) }
  if (p) return <Detail key={p.id} p={p} />
  const loose = looseHauls(s, factors, year), miss = [loose.giden && `ürünü yazmayan ${nf(loose.giden)} giden`, loose.gelen && `malzemesi yazmayan ${nf(loose.gelen)} gelen`].filter(Boolean)
  return <Page db={['urunler', 'urun_ayak_izleri', 'urun_receteleri', 'urun_uretimleri']} title="Ürün ayak izi" sub={`Birim ürün başına kg CO₂e, ${year}`} actions={<Button kind="primary" icon={<Plus size={16} />} onClick={add}>Ürün ekle</Button>}>
    <Panel>{!s.products.length ? <Empty title="Ürün yok">Ürün ekleyip hammadde, taşıma ve üretim aşamalarını tanımlayın.</Empty> :
      <table className="hover"><thead><tr><th>Ürün</th><th>Kod</th><th>CN kodu</th><th className="r">Üretim</th><th className="r">Beşikten kapıya</th><th className="r">Beşikten mezara</th><th>Birim</th></tr></thead><tbody>{s.products.map(x => { const r = computePcf(s, factors, x, year); return <tr key={x.id}>
        <td><button type="button" className="linkish" onClick={() => go('urun', x.id)}>{x.name}</button>{!!r.warnings.length && <small>{r.warnings.length} uyarı</small>}</td><td>{x.sku}</td><td>{x.cn}</td><td className="r">{nf(x.production[year] ?? 0)} {x.unit}</td><td className="r">{exact(r.gate)}</td><td className="r">{exact(r.grave)}</td><td>kg CO₂e / {x.unit}</td></tr> })}</tbody></table>}
      {!!s.products.length && !!miss.length && <Notes items={[{ level: 'bilgi', text: `${miss.join(' ve ')} sevkiyat ürünlere dağıtılmadı. Şirket toplamında sayılır.`.replace(/^./, c => c.toLocaleUpperCase('tr')), onClick: () => go('sevkiyat') }]} />}</Panel>
  </Page>
}

function Detail({ p }: { p: Product }) {
  const s = useApp(), factors = useFactors(), options = useSourceOptions(), year = s.company.year
  const [b, setB] = useState<Boundary>('kapi')
  const r = useMemo(() => computePcf(s, factors, p, year), [s, factors, p, year])
  const set = (x: Partial<Product>) => update(st => ({ ...st, products: st.products.map(o => o.id === p.id ? { ...o, ...x } : o) }))
  const setLine = (id: string, x: object) => update(st => ({ ...st, products: st.products.map(o => o.id === p.id ? { ...o, lines: o.lines.map(l => l.id === id ? { ...l, ...x } : l) } : o) }))
  const shown = STAGES.filter(x => b === 'mezar' || x.gate), total = b === 'kapi' ? r.gate : r.grave
  const steps = r.items.filter(i => i.stage === 'uretim')
  const flow = s.flows.find(f => f.id === p.flowId)
  const remove = () => { update(x => ({ ...x, products: x.products.filter(o => o.id !== p.id), flows: x.flows.map(f => ({ ...f, nodes: f.nodes.map(n => n.productIds?.includes(p.id) ? { ...n, productIds: n.productIds.filter(i => i !== p.id) } : n) })), cbam: { ...x.cbam, goods: x.cbam.goods.filter(g => g.productId !== p.id) } }), 'Ürün silindi'); go('urun') }
  const exp = () => exportSheets(`urun-ayak-izi-${p.sku || 'urun'}.xlsx`, [{ name: 'Ürün ayak izi', intro: [`${p.name}, ${year}, kg CO2e / ${p.unit}. Beşikten kapıya: ${exact(r.gate)}. Beşikten mezara: ${exact(r.grave)}`], head: ['Aşama', 'Kalem', 'kg CO2e / birim', 'Faktör', 'Kaynak'], rows: r.items.map(i => { const f = i.factor; return [STAGES.find(x => x.key === i.stage)!.label, i.name, i.kg, f?.name ?? (i.origin === 'sevkiyat' ? 'Gerçek sevkiyatlar' : 'Enerji akışı'), f?.source ?? i.note ?? ''] }) }])

  return <Page db={['urun_receteleri', 'urunler', 'urun_ayak_izleri', 'urun_uretimleri']} title={p.name || 'Adsız ürün'} sub={`${p.sku} · ${year}`} actions={<><Button onClick={() => go('urun')}>Tüm ürünler</Button><Button onClick={() => run(exp())}>Excel'e aktar</Button><Button kind="ghost" aria-label="Ürünü sil" icon={<Trash2 size={16} />} onClick={remove} /></>}>
    <div className="pcf">
      <Panel><Segmented label="Sistem sınırı" value={b} onChange={setB} options={[{ value: 'kapi', label: 'Beşikten kapıya' }, { value: 'mezar', label: 'Beşikten mezara' }]} />
        <p className="big">{exact(total)}<small> kg CO₂e / {p.unit}</small></p>
        <Bars format={exact} unit={`kg CO₂e / ${p.unit}`} rows={shown.map(x => ({ key: x.key, label: x.label, value: r.stages[x.key], color: x.gate ? 'var(--brand)' : 'var(--gravebar)' }))} />
        {!!r.real && <p className="muted">Hammadde emisyonunda tedarikçi verisinin payı {pct(r.real, 0)}. Kalanı ortalama faktörle hesaplandı.</p>}
        <Notes items={r.warnings.map(text => ({ level: 'uyari', text }))} /></Panel>
      <Panel title="Üretim adımları" sub={flow ? `${flow.name}, kg CO₂e / ${p.unit}` : 'Enerji akışı bağlayın'} actions={flow && <Button onClick={() => go('akis', flow.id)}>Akışı aç</Button>}>
        {steps.length ? <Bars format={exact} unit={`kg CO₂e / ${p.unit}`} rows={steps.map((x, i) => ({ key: String(i), label: x.name, value: x.kg }))} /> : <p className="muted">Üretim aşaması, bağlı akıştaki sayaçlardan hesaplanır.</p>}</Panel>
    </div>
    <Panel title="Ürün bilgileri"><div className="form four">
      <Text label="Ürün adı" value={p.name} onChange={name => set({ name })} /><Text label="Ürün kodu" value={p.sku} onChange={sku => set({ sku })} /><Text label="CN kodu" value={p.cn ?? ''} onChange={cn => set({ cn })} hint="CBAM için" /><Text label="Birim" value={p.unit} onChange={unit => set({ unit })} />
      <Num label="Birim kütlesi" unit="kg" value={p.massKg} onChange={v => set({ massKg: v ?? 0 })} /><Num label={`${year} üretimi`} unit={p.unit} value={p.production[year] ?? 0} onChange={v => set({ production: { ...p.production, [year]: v ?? 0 } })} />
      <Select label="Tesis" value={p.siteId} onChange={siteId => set({ siteId })} options={s.sites.map(x => ({ value: x.id, label: x.name }))} /><Select label="Enerji akışı" value={p.flowId ?? ''} onChange={v => set({ flowId: v || undefined })} empty="Bağlı değil" options={s.flows.map(f => ({ value: f.id, label: `${f.name} (${f.year})` }))} />
    </div></Panel>
    <Panel title="Yaşam döngüsü" sub={`Miktarları bir ${p.unit} ürün için girin`}>
      {STAGES.map(st => { const lines = p.lines.filter(l => l.stage === st.key); return <div key={st.key} className="stage">
        <h3>{st.label}<span>{exact(r.stages[st.key])} kg CO₂e{total ? `, ${pct(r.stages[st.key] / r.grave)}` : ''}</span></h3>
        {st.key === 'uretim' && flow && <p className="muted">{steps.filter(x => x).length} adım enerji akışından geliyor. Akışta olmayan kalemleri buraya ekleyebilirsiniz.</p>}
        {r.items.filter(i => i.stage === st.key && i.origin === 'sevkiyat').map(i => <div key={i.name} className="haul"><span>{i.name}<small>{i.note}</small></span><b>{exact(i.kg)} kg</b></div>)}
        {lines.some(l => r.kept.has(l.id)) && <p className="muted">{lines.every(l => (r.kept.get(l.id) ?? 1) <= 0) ? `${year} sevkiyatları olduğu için aşağıdaki reçete mesafesi kullanılmıyor. Sevkiyatı olmayan yılda kendiliğinden devreye girer.` : lines.some(l => r.kept.get(l.id)) ? 'Reçete mesafesi yalnızca sevkiyatı olmayan malzemelerin ağırlık payı kadar sayılıyor.' : `${year} sevkiyatları olduğu için reçetedeki mesafe kullanılmıyor.`} <button type="button" className="linkish" onClick={() => go('sevkiyat')}>Sevkiyatları aç</button></p>}
        {lines.map(l => { const f = yearLine(s, factors, l, year), keep = r.kept.get(l.id) ?? 1; return <div key={l.id} className={keep > 0 ? 'line-edit' : 'line-edit unused'}><input aria-label="Kalem adı" value={l.name} onChange={e => setLine(l.id, { name: e.target.value })} />
          <NumInput aria-label="Miktar" value={l.qty} unit={f.unit} onChange={v => setLine(l.id, { qty: v ?? 0 })} /><select aria-label="Malzeme ya da emisyon faktörü" value={l.materialId ? MAT + l.materialId : l.factorId} onChange={e => choose(e.target.value, v => { const m = v.startsWith(MAT) ? s.materials.find(x => MAT + x.id === v) : undefined; setLine(l.id, { qty: rebase(l.qty, f.unit, m?.unit ?? factors.get(v)?.unit), ...(m ? { materialId: m.id, factorId: m.factorId, name: l.name || m.name } : { materialId: undefined, factorId: v }) }) }, { query: l.name })}><Options options={options} /></select>
          <b>{!f.factor ? '— kg' : keep > 0 ? `${exact(l.qty * f.rate * unitEmission(f.factor, s.company.gwp).co2e * keep)} kg` : 'Kullanılmıyor'}</b><Button kind="ghost" aria-label={`${l.name} kalemini sil`} icon={<Trash2 size={15} />} onClick={() => set({ lines: p.lines.filter(o => o.id !== l.id) })} /></div> })}
        <Button kind="ghost" icon={<Plus size={15} />} onClick={() => set({ lines: [...p.lines, { id: uid(), stage: st.key, name: '', qty: 0, factorId: DEFAULTS[st.key] }] })}>Kalem ekle</Button></div> })}
    </Panel>
  </Page>
}
const DEFAULTS: Record<StageKey, string> = { hammadde: 'm-steel-primary', tasima: 'f-hgv-up', uretim: 'el-dist', dagitim: 'f-hgv-down', kullanim: 'use-el', omursonu: 'eol-metal' }
