import { useMemo, useState, type ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { computeRows, unitEmission } from '../../engine/calc'
import { MAT, materialRate } from '../../engine/master'
import { isBought, resolvePurchase } from '../../engine/tedarikci'
import { rebase } from '../../engine/units'
import { exportTable } from '../../excel'
import { usedFactors } from '../../engine/pack'
import type { Activity, AppState, Factor } from '../../engine/types'
import { choose, exact, nf, periodLabel, picked, rate, run, SEARCH, tons, uid, update, useApp, useFactors } from '../../store'
import { Button, Empty, Modal, Notes, Num, Page, Panel, ScopeTag, Segmented, Select, sourceLabel, Text } from '../kit'
import { Readings } from './Readings'

const PAGE = 100
const SRC = { elle: 'Elle', excel: 'Excel', api: 'Bağlantı' }

/** Büyük paketlerde yalnızca kullanılan ve bu oturumda seçilen faktörler listelenir, gerisi aramayla bulunur */
export function useFactorOptions(keep?: (f: Factor) => boolean) {
  const s = useApp(), factors = useFactors(), recent = picked.size
  return useMemo(() => {
    const all = [...factors.values()].filter(f => !f.supplier && (!keep || keep(f))), many = all.filter(f => f.packId).length > 200, used = many ? usedFactors(s) : null
    return [...(s.packs.length ? [{ value: SEARCH, label: 'Faktör ara…' }] : []), ...all.filter(f => !f.packId || !used || used.has(f.id) || picked.has(f.id)).map(f => ({ value: f.id, label: `${f.name} (${f.unit}${f.packId ? `, ${f.year}` : ''})`, group: `Kapsam ${f.scope}: ${f.group}` }))]
  }, [factors, recent, s.packs, s.materials, s.activities, s.products, s.flows, s.mappings, s.connections])
}

/** Ana verideki malzemeler önce, ardından faktör kütüphanesi */
export function useSourceOptions() {
  const s = useApp(), factors = useFactorOptions()
  return useMemo(() => [...factors.filter(f => f.value === SEARCH), ...pickable(s).map(m => ({ value: MAT + m.id, label: `${m.code} ${m.name} (${m.unit})`, group: 'Malzemeler' })), ...factors.filter(f => f.value !== SEARCH)], [s.materials, s.products, factors])
}
/** SAP'den binlerce malzeme gelebilir; uzun listede yalnızca faktörü olan ya da kullanılanlar gösterilir */
function pickable(s: AppState) {
  if (s.materials.length <= 300) return s.materials
  const used = new Set(s.products.flatMap(p => p.lines.map(l => l.materialId)))
  return s.materials.filter(m => m.factorId || used.has(m.id))
}

type View = 'tuketim' | 'okuma'
export function Activities() {
  const [view, setView] = useState<View>('tuketim')
  const tabs = <Segmented<View> label="Görünüm" value={view} onChange={setView} options={[{ value: 'tuketim', label: 'Tüketimler' }, { value: 'okuma', label: 'Sayaç okumaları' }]} />
  return view === 'okuma' ? <ReadingsPage tabs={tabs} /> : <ActivityList tabs={tabs} />
}
function ReadingsPage({ tabs }: { tabs: ReactNode }) {
  const year = useApp().company.year
  return <Page db={['sayac_okumalari', 'sayaclar']} wide title="Faaliyet verileri" sub={`${year} yılı sayaç okumaları`}>{tabs}<Readings /></Page>
}

function ActivityList({ tabs }: { tabs: ReactNode }) {
  const s = useApp(), factors = useFactors(), year = s.company.year
  const [q, setQ] = useState(''), [scope, setScope] = useState(''), [site, setSite] = useState(''), [page, setPage] = useState(0)
  const [edit, setEdit] = useState<Activity | null>(null)
  const matName = (r: { activity: Activity }) => s.materials.find(m => m.id === r.activity.materialId)?.name ?? '', partnerName = (r: { activity: Activity }) => s.partners.find(x => x.id === r.activity.partnerId)?.name ?? ''
  const rows = useMemo(() => computeRows(s, factors, { year, siteId: site || undefined })
    .filter(r => (!scope || r.scope === +scope) && (!q || `${r.factor.name} ${matName(r)} ${partnerName(r)} ${r.activity.ref ?? ''} ${r.activity.note ?? ''}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))))
    .sort((a, b) => b.activity.period.localeCompare(a.activity.period) || a.scope - b.scope), [s, factors, year, site, scope, q])
  const siteName = (id: string) => s.sites.find(x => x.id === id)?.name ?? '—'
  const fresh = (): Activity => ({ id: '', siteId: s.sites[0]?.id ?? '', period: `${year}-01`, factorId: 'ng-m3', quantity: 0, source: 'elle' })
  const last = Math.max(0, Math.ceil(rows.length / PAGE) - 1), p = Math.min(page, last)

  return <Page db={['faaliyetler']} title="Faaliyet verileri" sub={`${year} yılı, ${nf(rows.length)} kayıt, ${tons(rows.reduce((a, r) => a + r.kg, 0))} t CO₂e`} actions={<>
    <Button onClick={() => run(exportTable(`faaliyet-${year}.xlsx`, 'Faaliyet verisi', ['Dönem', 'Tesis', 'Kaynak', 'Kapsam', 'Kategori', 'Miktar', 'Birim', 'kg CO2e', 'Pazara dayalı kg CO2e', 'Belge no', 'Not', 'Giriş', 'Malzeme', 'Tedarikçi', 'Faktörün kaynağı'],
      rows.map(r => [r.activity.period, siteName(r.activity.siteId), r.factor.name, r.scope, r.factor.s3cat ?? '', r.activity.quantity, r.factor.unit, r.kg, r.marketKg, r.activity.ref ?? '', r.activity.note ?? '', SRC[r.activity.source], matName(r), partnerName(r), sourceLabel(r.factor)])))} disabled={!rows.length}>Excel'e aktar</Button>
    <Button kind="primary" icon={<Plus size={16} />} onClick={() => setEdit(fresh())} disabled={!s.sites.length}>Kayıt ekle</Button></>}>
    {tabs}
    <div className="filters">
      <label>Ara<input value={q} onChange={e => { setQ(e.target.value); setPage(0) }} placeholder="Kaynak, belge no, not" /></label>
      <label>Kapsam<select value={scope} onChange={e => { setScope(e.target.value); setPage(0) }}><option value="">Hepsi</option><option value="1">Kapsam 1</option><option value="2">Kapsam 2</option><option value="3">Kapsam 3</option></select></label>
      <label>Tesis<select value={site} onChange={e => { setSite(e.target.value); setPage(0) }}><option value="">Hepsi</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    </div>
    <Panel>{!rows.length ? <Empty title="Kayıt bulunamadı">{q || scope || site ? 'Filtreleri değiştirin.' : 'Kayıt ekleyin ya da Excel ile toplu aktarın.'}</Empty> : <>
      <table className="hover"><thead><tr><th>Dönem</th><th>Kaynak</th><th>Kapsam</th><th>Tesis</th><th className="r">Miktar</th><th>Birim</th><th className="r">t CO₂e</th><th>Giriş</th><th /></tr></thead>
        <tbody>{rows.slice(p * PAGE, (p + 1) * PAGE).map(r => <tr key={r.activity.id}>
          <td>{periodLabel(r.activity.period)}</td><td><button type="button" className="linkish" onClick={() => setEdit(r.activity)}>{r.factor.name}</button>{r.factor.supplier ? <small>Tedarikçi verisi: {sourceLabel(r.factor)}</small> : r.activity.materialId && <small>{[matName(r), partnerName(r)].filter(Boolean).join(', ')}{s.customFactors.some(f => f.supplier) && r.scope === 3 && ' (ortalama değer)'}</small>}{r.activity.note && <small>{r.activity.note}</small>}</td>
          <td><ScopeTag scope={r.scope} /></td><td>{siteName(r.activity.siteId)}</td><td className="r">{exact(r.activity.quantity)}</td><td>{r.factor.unit}</td><td className="r">{exact(r.kg / 1000)}</td><td>{SRC[r.activity.source]}</td>
          <td className="r"><Button kind="ghost" aria-label={`${r.factor.name} ${periodLabel(r.activity.period)} kaydını sil`} icon={<Trash2 size={15} />} onClick={() => update(x => ({ ...x, activities: x.activities.filter(a => a.id !== r.activity.id) }), 'Kayıt silindi')} /></td></tr>)}</tbody></table>
      {last > 0 && <div className="pager"><Button disabled={!p} onClick={() => setPage(p - 1)}>Önceki</Button><span>{p + 1} / {last + 1}</span><Button disabled={p === last} onClick={() => setPage(p + 1)}>Sonraki</Button></div>}</>}
    </Panel>
    {edit && <ActivityForm value={edit} onClose={() => setEdit(null)} />}
  </Page>
}

function ActivityForm({ value, onClose }: { value: Activity; onClose: () => void }) {
  const s = useApp(), factors = useFactors(), options = useSourceOptions()
  const [a, setA] = useState(value), [err, setErr] = useState('')
  const set = (p: Partial<Activity>) => setA({ ...a, ...p })
  const f = factors.get(a.factorId), u = f && unitEmission(f, s.company.gwp), mat = s.materials.find(m => m.id === a.materialId)
  /** Malzeme, tedarikçi ya da dönem değişince o ay geçerli değer bulunur; miktar yeni faktörün birimine çevrilir */
  const buy = (p: Partial<Activity>, m = mat) => {
    const n = { ...a, ...p }
    if (!m) return setA(n)
    const r = resolvePurchase(m, n.partnerId === '' ? null : n.partnerId, n.period, factors), old = mat?.id === m.id && f ? materialRate(m, f) : null
    setErr(r.error ?? '')
    setA(r.factor ? { ...n, materialId: m.id, factorId: r.factor.id, partnerId: n.partnerId ?? r.factor.supplier?.partnerId, quantity: old ? +(n.quantity / old * r.rate).toPrecision(12) : rebase(n.quantity, f?.unit, r.factor.unit), marketFactor: null } : n)
  }
  const pick = (v: string) => { const m = s.materials.find(x => MAT + x.id === v); if (m) return buy({ materialId: m.id, partnerId: undefined }, m); choose(v, factorId => { setErr(''); setA(o => ({ ...o, factorId, quantity: rebase(o.quantity, factors.get(o.factorId)?.unit, factors.get(factorId)?.unit), materialId: undefined, partnerId: undefined, marketFactor: null })) }) }
  const valid = f && !err && /^\d{4}-\d\d$/.test(a.period) && s.sites.some(x => x.id === a.siteId) && Number.isFinite(a.quantity) && a.quantity !== 0
  const save = () => { update(x => ({ ...x, activities: a.id ? x.activities.map(o => o.id !== a.id ? o : owned(o, a) ? a : { ...a, conn: undefined, partial: undefined }) : [...x.activities, { ...a, id: uid() }] })); onClose() }
  return <Modal title={a.id ? 'Kaydı düzenle' : 'Kayıt ekle'} onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!valid} onClick={save}>Kaydet</Button></>}>
    <div className="form">
      <Select label="Kaynak" span={2} value={mat ? MAT + mat.id : a.factorId} onChange={pick} options={options} />
      {mat && isBought(mat, factors) && !!s.partners.length && <Select label="Tedarikçi" span={2} value={a.partnerId ?? ''} onChange={v => buy({ partnerId: v || undefined })} empty="Belirtilmedi" options={s.partners.map(x => ({ value: x.id, label: `${x.code} ${x.name}` }))} hint={f?.supplier ? 'Bu ay için onaylı tedarikçi değeri var' : 'Bu ay için onaylı tedarikçi değeri yok, ortalama değer kullanılır'} />}
      <Text label="Dönem" type="month" value={a.period} onChange={period => buy({ period })} />
      <Select label="Tesis" value={a.siteId} onChange={siteId => set({ siteId })} options={s.sites.map(x => ({ value: x.id, label: x.name }))} />
      <Num label="Miktar" value={a.quantity} unit={f?.unit} onChange={v => set({ quantity: v ?? 0 })} />
      <Text label="Belge no" value={a.ref ?? ''} onChange={ref => set({ ref })} />
      {f?.scope === 2 && <Num label="Pazara dayalı faktör" span={2} nullable value={a.marketFactor} unit={`kg CO₂e / ${f.unit}`} onChange={marketFactor => set({ marketFactor })} hint="Tedarikçi sözleşmesi ya da YEK-G / I-REC varsa girin; yenilenebilir belgede 0. Boşsa şebeke faktörü kullanılır." />}
      <Text label="Not" span={2} value={a.note ?? ''} onChange={note => set({ note })} />
    </div>
    {u && f && <p className="calc">{exact(a.quantity)} {f.unit} × {rate(u.co2e)} kg CO₂e/{f.unit} = <b>{exact(a.quantity * u.co2e / 1000)} t CO₂e</b><small>{sourceLabel(f)}</small></p>}
    {err && <Notes items={[{ level: 'hata', text: err }]} />}
  </Modal>
}
/** Elle değiştirilen kayıt bağlantıdan kopar, sonraki çekme üzerine yazmaz. */
const owned = (o: Activity, a: Activity) => o.quantity === a.quantity && o.period === a.period && o.siteId === a.siteId && o.factorId === a.factorId && (o.partnerId ?? '') === (a.partnerId ?? '') && (o.ref ?? '') === (a.ref ?? '')
