import { both } from '../../dil'
import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { unitEmission } from '../../engine/calc'
import { fold } from '../../engine/importer'
import { applyMapping, losesEnergy, mapTargets, pickEffect, pickRate, REASON, suggester, type MapPick, type MapTarget, type MapView, type Reason } from '../../engine/pack'
import { go, nf, num, openPicker, uid, update, useApp, useFactors } from '../../store'
import { inPack, usePackOptions } from '../FactorPicker'
import { Button, Empty, Notes, NumInput, Panel, Segmented, sourceLabel } from '../kit'

interface Choice { factorId: string; on: boolean; reason?: Reason; perUnit?: number | null }
const PAGE = 100

export function FactorMap({ start }: { start?: string }) {
  const s = useApp(), factors = useFactors(), year = s.company.year, packs = usePackOptions()
  const [view, setView] = useState<MapView>('malzeme'), [pack, setPack] = useState(start && s.packs.some(p => p.id === start) ? start : s.packs.at(-1)?.id ?? ''), [q, setQ] = useState(''), [only, setOnly] = useState(false), [page, setPage] = useState(0), [also, setAlso] = useState(false)
  const targets = useMemo(() => mapTargets(s, factors, view, year), [s, factors, view, year])
  const suggest = useMemo(() => suggester([...factors.values()].filter(f => !f.supplier && inPack(s, pack)(f)), factors), [factors, s.customFactors, pack])
  const auto = useMemo(() => new Map(targets.flatMap((t): [string, Choice][] => { const x = suggest(t); return x ? [[t.key, { factorId: x.factor.id, reason: x.reason, on: REASON[x.reason].sure }]] : [] })), [targets, suggest])
  /** null: kullanıcı öneriyi kaldırdı */
  const [mine, setMine] = useState<Record<string, Choice | null>>({})
  useEffect(() => { setMine({}); setPage(0) }, [view, pack])
  const choice = (t: MapTarget): Choice | undefined => mine[t.key] === null ? undefined : mine[t.key] ?? auto.get(t.key)
  const set = (t: MapTarget, c: Choice | null) => setMine(m => ({ ...m, [t.key]: c }))
  const pickOf = (t: MapTarget, c: Choice): MapPick => ({ target: t, factorId: c.factorId, perUnit: c.perUnit })
  const list = targets.filter(t => (!only || !t.factorId) && (!q || fold(`${t.code} ${t.name} ${t.sub ?? ''} ${both(factors.get(t.factorId)?.name)}`).includes(fold(q))))
    .sort((a, b) => Number(!!auto.get(b.key)) - Number(!!auto.get(a.key)))
  const picks = targets.flatMap(t => { const c = choice(t); return c?.on ? [pickOf(t, c)] : [] }), ready = picks.filter(p => pickRate(s, factors, p) != null), stuck = picks.length - ready.length
  const bare = targets.filter(t => !t.factorId).length, lost = view === 'faaliyet' ? ready.filter(p => losesEnergy(factors.get(p.target.factorId), factors.get(p.factorId), s.company.gwp)).length : 0
  const hits = view === 'malzeme' ? s.activities.filter(a => a.period.startsWith(String(year)) && a.materialId && !factors.get(a.factorId)?.supplier && ready.some(p => p.target.materialId === a.materialId)).length : 0
  const auto1 = targets.filter(t => auto.has(t.key) && choice(t) === auto.get(t.key)), soft = auto1.filter(t => !auto.get(t.key)!.on).length
  const last = Math.max(0, Math.ceil(list.length / PAGE) - 1), pg = Math.min(page, last)
  const save = () => { update(x => applyMapping(x, factors, ready, year, also, uid), `${nf(ready.length)} eşleme uygulandı`, { src: 'Faktör eşleme' }); setMine({}) }
  const search = (t: MapTarget) => openPicker({ title: `${t.name}: faktör seç`, packId: pack, query: t.sub && t.lineId ? t.sub : t.name, scopes: t.scope ? [t.scope] : undefined, done: id => set(t, id === t.factorId ? null : { factorId: id, on: true }) })
  return <>
    <Segmented label="Ne eşlenecek" value={view} onChange={setView} options={[{ value: 'malzeme', label: 'Malzemeler' }, { value: 'urun', label: 'Ürün kalemleri' }, { value: 'faaliyet', label: `${year} faaliyetleri` }]} />
    <Panel title={{ malzeme: 'Malzeme → faktör', urun: 'Ürün kalemi → faktör', faaliyet: 'Faaliyet → faktör' }[view]}
      sub={{ malzeme: 'Malzeme kullanan bütün ürünler ve sonraki aktarımlar seçtiğiniz faktörü kullanır.', urun: 'Malzemeye bağlı olmayan kalemler. Malzemeye bağlı kalem faktörünü malzemeden alır.', faaliyet: `${year} kayıtlarının, o yılın enerji akışlarının ve kayıtlı aktarım eşlemelerinin faktörünü değiştirir. Önceki yıllar aynı kalır.` }[view]}
      actions={<Button kind="primary" disabled={!ready.length} onClick={save}>{ready.length ? `${nf(ready.length)} eşlemeyi uygula` : 'Uygula'}</Button>}>
      <div className="filters"><label>Faktör paketi<select value={pack} onChange={e => setPack(e.target.value)}><option value="">Bütün faktörler</option>{packs.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label><label>Ara<input value={q} onChange={e => { setQ(e.target.value); setPage(0) }} placeholder="Kod ya da ad" /></label>
        {view !== 'faaliyet' && <label className="check"><input type="checkbox" checked={only} onChange={e => { setOnly(e.target.checked); setPage(0) }} />Yalnızca faktörü olmayanlar ({nf(bare)})</label>}
        {!!hits && <label className="check"><input type="checkbox" checked={also} onChange={e => setAlso(e.target.checked)} />{year} faaliyet kayıtlarını da yeni faktöre geçir ({nf(hits)} kayıt)</label>}</div>
      <Notes items={[...(soft ? [{ level: 'uyari' as const, text: `${nf(soft)} öneri yalnızca ad benzerliğine dayanıyor. Doğruysa kutusunu işaretleyin.` }] : []),
        ...(stuck ? [{ level: 'uyari' as const, text: `${nf(stuck)} seçimin birimi çevrilemiyor. Dönüşüm girilene kadar uygulanmaz.` }] : []),
        ...(lost ? [{ level: 'uyari' as const, text: `${nf(lost)} yeni faktörde enerji içeriği yok. Bu kayıtlar GRI enerji toplamından çıkar.` }] : [])]} />
      {!list.length ? <Empty title={targets.length ? 'Kayıt bulunamadı' : { malzeme: 'Henüz malzeme yok', urun: 'Eşlenecek kalem yok', faaliyet: `${year} yılında malzemesiz kayıt yok` }[view]} action={!targets.length && view !== 'faaliyet' ? <Button onClick={() => go('anaveri', view === 'malzeme' ? 'malzeme' : 'urun')}>{view === 'malzeme' ? 'Malzemelere git' : 'Ürünlere git'}</Button> : undefined}>{targets.length ? 'Aramayı ya da filtreyi değiştirin.' : undefined}</Empty> :
        <div className="scroll"><table className="fmap"><thead><tr><th aria-label="Uygula" /><th>{view === 'faaliyet' ? 'Faaliyet' : view === 'urun' ? 'Ürün ve kalem' : 'Malzeme'}</th><th>Şu anki faktör</th><th>Yeni faktör</th><th className="r">Fark</th></tr></thead><tbody>{list.slice(pg * PAGE, (pg + 1) * PAGE).map(t => {
          const c = choice(t), cur = factors.get(t.factorId), f = c && factors.get(c.factorId), p = c && pickOf(t, c), rate = p ? pickRate(s, factors, p) : null, e = p && pickEffect(s, factors, p, s.company.gwp), same = !!f && !!t.unit && rate != null
          return <tr key={t.key}><td><input type="checkbox" aria-label={`${t.name} eşlemesini uygula`} checked={!!c?.on} disabled={!c} onChange={x => c && set(t, { ...c, on: x.target.checked })} /></td>
            <td>{t.name}<small>{[t.sub, t.code, t.unit].filter(Boolean).join(' · ')}</small></td>
            <td>{cur ? <>{cur.name}<small>{num(unitEmission(cur, s.company.gwp).co2e)} kg CO₂e / {cur.unit}, {sourceLabel(cur)}</small></> : <span className="state tekrar">Faktör seçilmedi</span>}</td>
            <td>{f && c ? <div className="chosen"><div><button type="button" className="linkish" onClick={() => search(t)}>{f.name}</button><small>{num(unitEmission(f, s.company.gwp).co2e)} kg CO₂e / {f.unit}, {sourceLabel(f)}</small>{c.reason && <span className={`state ${REASON[c.reason].sure ? 'ok' : 'tekrar'}`}>{REASON[c.reason].label}</span>}</div>
                <Button kind="ghost" aria-label={`${t.name} için seçimi kaldır`} icon={<X size={15} />} onClick={() => set(t, null)} /></div>
              : <Button onClick={() => search(t)}>Faktör seç</Button>}
              {f && c && t.materialId && (rate == null || c.perUnit != null) && <label className="rate">1 {t.unit} = <NumInput aria-label={`1 ${t.unit} kaç ${f.unit}`} nullable unit={f.unit} value={c.perUnit ?? null} onChange={v => set(t, { ...c, perUnit: v, on: true })} /></label>}
              {f && !t.materialId && rate == null && <small className="bad">{t.unit} birimi {f.unit} birimine çevrilemiyor</small>}</td>
            <td className="r">{same && e && e.after != null && (e.before ? <>{e.after === e.before ? 'Aynı' : `%${nf(Math.abs(e.after / e.before - 1) * 100, 1)} ${e.after > e.before ? 'artış' : 'azalış'}`}<small>{num(e.before)} → {num(e.after)} kg / {t.unit}</small></> : <>{num(e.after)}<small>kg CO₂e / {t.unit}</small></>)}</td></tr> })}</tbody></table></div>}
      {last > 0 && <div className="pager"><Button disabled={!pg} onClick={() => setPage(pg - 1)}>Önceki</Button><span>{pg + 1} / {last + 1}</span><Button disabled={pg === last} onClick={() => setPage(pg + 1)}>Sonraki</Button></div>}
      {view === 'malzeme' && !!s.materials.length && <p className="muted">Hazır bir eşleme listeniz varsa <button type="button" className="linkish" onClick={() => go('anaveri', 'malzeme')}>Malzemeler</button> sekmesinde Excel'den alın ya da SAP'den çekin. "Emisyon faktörü" sütununa faktör kodunu yazmanız yeter.</p>}
    </Panel></>
}
