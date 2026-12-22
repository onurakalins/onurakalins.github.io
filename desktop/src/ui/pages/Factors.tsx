import { useState } from 'react'
import { Plus } from 'lucide-react'
import { S3_CATEGORIES, unitEmission } from '../../engine/calc'
import type { Factor, Scope } from '../../engine/types'
import { UNITS } from '../../engine/units'
import { num, uid, update, useApp, useFactors } from '../../store'
import { Button, Modal, Num, Page, Panel, ScopeTag, Segmented, Select, sourceLabel, Text, VERIF } from '../kit'

export function Factors() {
  const s = useApp(), factors = useFactors()
  const [q, setQ] = useState(''), [scope, setScope] = useState(''), [only, setOnly] = useState(false), [edit, setEdit] = useState<Factor | null>(null)
  const used = new Set([...s.activities, ...s.materials, ...s.products.flatMap(p => p.lines)].map(a => a.factorId))
  const list = [...factors.values()].filter(f => (!scope || f.scope === +scope) && (!only || used.has(f.id)) && (!q || `${f.name} ${f.group} ${f.source}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))))
  const groups = [...new Set(list.map(f => f.group))]
  return <Page title="Emisyon faktörleri" sub="GRI standartları faktör değeri vermez, kaynağın açıklanmasını ister. Her satırın kaynağı rapora yazılır." actions={<Button kind="primary" icon={<Plus size={16} />} onClick={() => setEdit({ id: '', name: '', group: 'Kuruluşa özel', scope: 1, unit: 'kg', basis: { kind: 'direct', co2e: 0 }, source: '', year: s.company.year, verification: 'kullanici' })}>Faktör ekle</Button>}>
    <div className="filters"><label>Ara<input value={q} onChange={e => setQ(e.target.value)} placeholder="Ad ya da kaynak" /></label><label>Kapsam<select value={scope} onChange={e => setScope(e.target.value)}><option value="">Hepsi</option><option value="1">Kapsam 1</option><option value="2">Kapsam 2</option><option value="3">Kapsam 3</option></select></label><label className="check"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Yalnızca kullandıklarım</label></div>
    {groups.map(g => <Panel key={g} title={g}><table className="hover"><thead><tr><th>Faktör</th><th>Kapsam</th><th className="r">kg CO₂e</th><th>Birim</th><th>Kaynak</th><th>Durum</th></tr></thead><tbody>{list.filter(f => f.group === g).map(f => <tr key={f.id}><td><button type="button" className="linkish" onClick={() => setEdit(f)}>{f.name}</button></td><td><ScopeTag scope={f.scope} /></td><td className="r">{num(unitEmission(f, s.company.gwp).co2e)}</td><td>{f.unit}</td><td>{sourceLabel(f)}</td><td><span className={`state ${f.verification === 'ikincil' ? 'tekrar' : 'ok'}`} title={VERIF[f.verification].tip}>{VERIF[f.verification].label}</span></td></tr>)}</tbody></table></Panel>)}
    {edit && <FactorForm value={edit} onClose={() => setEdit(null)} />}
  </Page>
}

function FactorForm({ value, onClose }: { value: Factor; onClose: () => void }) {
  const s = useApp(), [f, setF] = useState(value), set = (p: Partial<Factor>) => setF({ ...f, ...p })
  const custom = !f.id || s.customFactors.some(x => x.id === f.id), changed = !!s.factorOverrides[f.id], b = f.basis, u = unitEmission(f, s.company.gwp)
  const inUse = s.materials.some(m => m.factorId === f.id) || s.activities.some(a => a.factorId === f.id) || s.products.some(p => p.lines.some(l => l.factorId === f.id)) || s.flows.some(x => x.nodes.some(n => n.factorId === f.id))
  const save = () => {
    const n: Factor = { ...f, id: f.id || uid(), verification: 'kullanici', s3cat: f.scope === 3 ? f.s3cat ?? 1 : undefined }
    if (n.basis.kind === 'fuel') n.energy = 'fuel'
    update(x => custom ? { ...x, customFactors: f.id ? x.customFactors.map(o => o.id === f.id ? n : o) : [...x.customFactors, n] }
      : { ...x, factorOverrides: { ...x.factorOverrides, [f.id]: { basis: n.basis, source: n.source, year: n.year, verification: 'kullanici' } } })
    onClose()
  }
  const reset = () => { update(x => { const o = { ...x.factorOverrides }; delete o[f.id]; return { ...x, factorOverrides: o } }, 'Kütüphane değerine dönüldü'); onClose() }
  return <Modal title={f.id ? f.name : 'Faktör ekle'} onClose={onClose} footer={<>{changed && <Button onClick={reset}>Kütüphane değerine dön</Button>}{custom && f.id && <Button kind="danger" disabled={inUse} title={inUse ? 'Kullanımda olan faktör silinemez' : undefined} onClick={() => { update(x => ({ ...x, customFactors: x.customFactors.filter(o => o.id !== f.id) }), 'Faktör silindi'); onClose() }}>Sil</Button>}<span className="grow" /><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!f.name.trim() || !f.source.trim() || b.kind === 'gas'} onClick={save}>Kaydet</Button></>}>
    <div className="form">
      {custom && <><Text label="Ad" value={f.name} onChange={name => set({ name })} /><Select label="Birim" value={f.unit} onChange={unit => set({ unit })} options={UNITS.map(x => ({ value: x, label: x }))} />
        <Select label="Kapsam" value={String(f.scope)} onChange={v => set({ scope: +v as Scope })} options={[1, 2, 3].map(k => ({ value: String(k), label: `Kapsam ${k}` }))} />{f.scope === 3 ? <Select label="Kategori" value={String(f.s3cat ?? 1)} onChange={v => set({ s3cat: +v })} options={Object.entries(S3_CATEGORIES).map(([value, l]) => ({ value, label: `${value}. ${l}` }))} /> : <Text label="Grup" value={f.group} onChange={group => set({ group })} />}
        <div style={{ gridColumn: 'span 2' }}><Segmented label="Hesap türü" value={b.kind === 'fuel' ? 'fuel' : 'direct'} onChange={k => set({ basis: k === 'fuel' ? { kind: 'fuel', ncv: 0, co2: 0, ch4: 0, n2o: 0 } : { kind: 'direct', co2e: 0 } })} options={[{ value: 'direct', label: 'Doğrudan kg CO₂e / birim' }, { value: 'fuel', label: 'Yakıt: ısıl değer ve gazlar' }]} /></div></>}
      {b.kind === 'direct' && <Num label="Faktör" value={b.co2e} unit={`kg CO₂e / ${f.unit}`} onChange={v => set({ basis: { ...b, co2e: v ?? 0 } })} />}
      {b.kind === 'fuel' && <><Num label="Net kalorifik değer" value={b.ncv} unit={`GJ / ${f.unit}`} onChange={v => set({ basis: { ...b, ncv: v ?? 0 } })} /><Num label="CO₂" value={b.co2} unit="kg / GJ" onChange={v => set({ basis: { ...b, co2: v ?? 0 } })} /><Num label="CH₄" value={b.ch4} unit="g / GJ" onChange={v => set({ basis: { ...b, ch4: v ?? 0 } })} /><Num label="N₂O" value={b.n2o} unit="g / GJ" onChange={v => set({ basis: { ...b, n2o: v ?? 0 } })} />
        <label className="check" style={{ gridColumn: 'span 2' }}><input type="checkbox" checked={!!b.biogenic} onChange={e => set({ basis: { ...b, biogenic: e.target.checked } })} />Biyokütle: CO₂ kapsam toplamına girmez, ayrı raporlanır</label></>}
      {b.kind === 'gas' && <p className="muted" style={{ gridColumn: 'span 2' }}>Karışım: {Object.entries(b.mix).map(([k, v]) => `${k} %${(v ?? 0) * 100}`).join(', ')}. Değer, kuruluş ayarındaki {s.company.gwp} setinden gelir.</p>}
      <Text label="Kaynak" value={f.source} onChange={source => set({ source })} placeholder="Belge adı" /><Num year label="Yıl" value={f.year} onChange={v => set({ year: v ?? 0 })} />
    </div>
    <p className="calc">Sonuç <b>{num(u.co2e)} kg CO₂e / {f.unit}</b>{u.biogenic > 0 && <small>Ayrıca {num(u.biogenic)} kg biyojenik CO₂</small>}</p></Modal>
}
