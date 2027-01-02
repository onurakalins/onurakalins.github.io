import { both } from '../dil'
import { useMemo, useState } from 'react'
import { unitEmission } from '../engine/calc'
import { fold } from '../engine/importer'
import type { Factor } from '../engine/types'
import { nf, num, openPicker, picked, useApp, useFactors, usePicker, type PickerRequest } from '../store'
import { Empty, Modal, ScopeTag, Select, sourceLabel, Text } from './kit'

/** Binlerce faktör arasında ad, grup, kod ve kaynakta arama; sözcüklerin hepsi geçmeli */
export function useFactorSearch(pool: Factor[]) {
  const index = useMemo(() => pool.map(f => [f, fold(`${both(f.name, f.group)} ${f.code ?? ''} ${f.source} ${(f.aliases ?? []).join(' ')}`)] as const), [pool])
  return (q: string) => { const w = fold(q).split(/\s+/).filter(Boolean); return w.length ? index.filter(([, t]) => w.every(x => t.includes(x))).map(([f]) => f) : pool }
}
export function usePackOptions() {
  const s = useApp()
  return [{ value: 'lib', label: 'Hazır kütüphane' }, ...s.packs.map(p => ({ value: p.id, label: p.name })), ...(s.customFactors.some(f => !f.packId && !f.supplier) ? [{ value: 'own', label: 'Elle eklenenler' }] : [])]
}
export const inPack = (s: { customFactors: Factor[] }, pack: string) => { const own = new Set(s.customFactors.map(f => f.id)); return (f: Factor) => !pack || (pack === 'lib' ? !own.has(f.id) : pack === 'own' ? own.has(f.id) && !f.packId && !f.supplier : f.packId === pack) }

export function FactorPicker() {
  const r = usePicker()
  return r && <Body r={r} />
}
function Body({ r }: { r: PickerRequest }) {
  const s = useApp(), factors = useFactors(), packs = usePackOptions()
  const [pack, setPack] = useState(r.packId ?? ''), [scope, setScope] = useState('')
  const pool = useMemo(() => { const has = inPack(s, pack); return [...factors.values()].filter(f => !f.supplier && has(f) && (!r.scopes || r.scopes.includes(f.scope)) && (!scope || f.scope === +scope)) }, [factors, s.customFactors, pack, scope, r.scopes])
  const search = useFactorSearch(pool)
  // Kaydın adı bir şey bulmuyorsa liste boş açılmasın
  const [q, setQ] = useState(() => r.query && search(r.query).length ? r.query : ''), hits = useMemo(() => search(q), [pool, q])
  const pick = (f: Factor) => { if (f.packId) picked.add(f.id); openPicker(null); r.done(f.id) }
  return <Modal wide title={r.title ?? 'Emisyon faktörü seç'} onClose={() => openPicker(null)}>
    <div className="form four"><Text label="Ara" span={2} value={q} onChange={setQ} placeholder="Ad, grup ya da kod" /><Select label="Paket" value={pack} onChange={setPack} empty="Hepsi" options={packs} />
      <Select label="Kapsam" value={scope} onChange={setScope} empty="Hepsi" options={(r.scopes ?? [1, 2, 3]).map(x => ({ value: String(x), label: `Kapsam ${x}` }))} /></div>
    {!hits.length ? <Empty title="Faktör bulunamadı">Daha kısa bir sözcük deneyin ya da başka paket seçin.</Empty> : <>
      <table className="hover pick"><thead><tr><th>Faktör</th><th>Kapsam</th><th className="r">kg CO₂e</th><th>Birim</th><th>Kaynak</th></tr></thead><tbody>{hits.slice(0, 100).map(f => <tr key={f.id}><td><button type="button" className="linkish" onClick={() => pick(f)}>{f.name}</button><small>{[f.group, f.code].filter(Boolean).join(' · ')}</small></td><td><ScopeTag scope={f.scope} /></td><td className="r">{num(unitEmission(f, s.company.gwp).co2e)}</td><td>{f.unit}</td><td>{sourceLabel(f)}</td></tr>)}</tbody></table>
      {hits.length > 100 && <p className="muted">{nf(hits.length)} sonuçtan ilk 100'ü gösteriliyor. Aramayı daraltın.</p>}</>}
  </Modal>
}
