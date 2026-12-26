import { useMemo, useState } from 'react'
import { computeRows, S3_CATEGORIES, sumRows, type Row } from '../../engine/calc'
import { purchaseShare } from '../../engine/tedarikci'
import { go, monthName, nf, num, pct, tons, useApp, useFactors } from '../../store'
import { Bars, Legend, Sankey, StackedColumns, type SLink, type SNode } from '../charts'
import { Button, Empty, Page, Panel, SCOPE_COLOR, Segmented } from '../kit'

const SERIES = ([1, 2, 3] as const).map(k => ({ key: String(k), label: `Kapsam ${k}`, color: SCOPE_COLOR[k] }))

export function corporateSankey(rows: Row[], sites: { id: string; name: string }[], topN = 8) {
  const by = new Map<string, { label: string; scope: 1 | 2 | 3; v: number }>()
  for (const r of rows) { const k = `${r.scope}|${r.scope === 3 ? r.factor.group : r.factor.name}`; const o = by.get(k) ?? { label: k.slice(2), scope: r.scope, v: 0 }; o.v += r.kg / 1000; by.set(k, o) }
  const list = [...by.entries()].sort((a, b) => b[1].v - a[1].v)
  const keep = new Set(list.slice(0, topN).map(([k]) => k))
  const src = (r: Row) => { const k = `${r.scope}|${r.scope === 3 ? r.factor.group : r.factor.name}`; return keep.has(k) ? k : `${r.scope}|other` }
  const nodes: SNode[] = [], links = new Map<string, SLink>()
  const add = (source: string, target: string, value: number, color: string) => { const k = `${source}>${target}`; const l = links.get(k); if (l) l.value += value; else links.set(k, { source, target, value, color }) }
  for (const r of rows) {
    if (r.kg <= 0) continue
    const c = SCOPE_COLOR[r.scope], v = r.kg / 1000
    add(src(r), `k${r.scope}`, v, c); add(`k${r.scope}`, `t${r.activity.siteId}`, v, c)
  }
  for (const s of [1, 2, 3] as const) {
    for (const [k, o] of list) if (o.scope === s && keep.has(k)) nodes.push({ id: k, label: o.label, color: SCOPE_COLOR[s] })
    nodes.push({ id: `${s}|other`, label: `Diğer Kapsam ${s}`, color: SCOPE_COLOR[s] })
  }
  for (const s of [1, 2, 3] as const) nodes.push({ id: `k${s}`, label: `Kapsam ${s}`, color: SCOPE_COLOR[s] })
  for (const s of sites) nodes.push({ id: `t${s.id}`, label: s.name, color: 'var(--ink)' })
  return { nodes, links: [...links.values()] }
}

export function monthly(rows: Row[], year: number) {
  return Array.from({ length: 12 }, (_, m) => {
    const values: Record<string, number> = {}
    for (const r of rows) if (+r.activity.period.slice(5) === m + 1) values[r.scope] = (values[r.scope] ?? 0) + r.kg / 1000
    return { label: monthName(m), full: `${monthName(m)} ${year}`, values }
  })
}

export function Dashboard() {
  const s = useApp(), factors = useFactors(), year = s.company.year
  const [site, setSite] = useState(''), [s2, setS2] = useState<'konum' | 'pazar'>('konum'), [view, setView] = useState<'grafik' | 'tablo'>('grafik')
  const rows = useMemo(() => {
    const r = computeRows(s, factors, { year, siteId: site || undefined })
    return s2 === 'pazar' ? r.map(x => ({ ...x, kg: x.marketKg })) : r
  }, [s, factors, year, site, s2])
  const t = useMemo(() => sumRows(rows), [rows])
  const prev = useMemo(() => {
    const have = new Set(rows.map(r => r.activity.period.slice(5)))
    const r = computeRows(s, factors, { year: year - 1, siteId: site || undefined }).filter(x => have.has(x.activity.period.slice(5)))
    return sumRows(s2 === 'pazar' ? r.map(x => ({ ...x, kg: x.marketKg })) : r)
  }, [s, factors, year, site, s2, rows])
  const months = monthly(rows, year)
  const top = useMemo(() => {
    const m = new Map<string, { key: string; label: string; value: number; color: string; note: string }>()
    for (const r of rows) { const o = m.get(r.factor.id) ?? { key: r.factor.id, label: r.factor.name, value: 0, color: SCOPE_COLOR[r.scope], note: `Kapsam ${r.scope}` }; o.value += r.kg / 1000; m.set(r.factor.id, o) }
    return [...m.values()].sort((a, b) => b.value - a.value).slice(0, 8)
  }, [rows])
  const sk = useMemo(() => corporateSankey(rows, s.sites), [rows, s.sites])

  const buys = useMemo(() => purchaseShare(rows), [rows])
  const tile = (label: string, v: number, p: number, scope?: 1 | 2 | 3) => {
    const d = p ? v / p - 1 : null
    return <div className="stat" key={label}><span>{scope && <i style={{ background: SCOPE_COLOR[scope] }} />}{label}</span><b>{tons(v)}<small> t CO₂e</small></b>
      <em className={d == null ? '' : d <= 0 ? 'good' : 'bad'}>{d == null ? `${year - 1} verisi yok` : `${d <= 0 ? '▼' : '▲'} ${pct(Math.abs(d))}, ${year - 1} aynı aylar`}</em></div>
  }
  return <Page db={['faaliyetler', 'emisyon_faktorleri']} title="Karbon panosu" sub={`${year} yılı, ${s.company.gwp} küresel ısınma potansiyelleri`}>
    <div className="filters">
      <label>Tesis<select value={site} onChange={e => setSite(e.target.value)}><option value="">Tüm tesisler</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <Segmented label="Kapsam 2 yöntemi" value={s2} onChange={setS2} options={[{ value: 'konum', label: 'Kapsam 2: konuma dayalı' }, { value: 'pazar', label: 'Pazara dayalı' }]} />
      <Segmented label="Görünüm" value={view} onChange={setView} options={[{ value: 'grafik', label: 'Grafik' }, { value: 'tablo', label: 'Tablo' }]} />
    </div>
    {!rows.length ? <Empty title={`${year} için veri yok`} action={<Button kind="primary" onClick={() => go('aktarim')}>Excel ile veri aktar</Button>}>Faaliyet verisi eklediğinizde kapsamlar burada hesaplanır.</Empty> : <>
      <div className="stats">{tile('Toplam', t.total, prev.total)}{tile('Kapsam 1, doğrudan', t.s1, prev.s1, 1)}{tile('Kapsam 2, satın alınan enerji', t.s2, prev.s2, 2)}{tile('Kapsam 3, değer zinciri', t.s3, prev.s3, 3)}</div>
      {view === 'grafik' ? <>
        <Panel title="Emisyon nereden geliyor?" sub="Kaynak, kapsam ve tesis. Değerler t CO₂e."><Legend series={SERIES} /><Sankey {...sk} height={420} /></Panel>
        <Panel title="Aylık seyir" sub="t CO₂e"><StackedColumns data={months} series={SERIES} /></Panel>
        <div className="two">
          <Panel title="En büyük kaynaklar" sub="t CO₂e"><Legend series={SERIES} /><Bars rows={top} /></Panel>
          <Panel title="Kapsam 3 kategorileri" sub="GHG Protocol, t CO₂e"><Bars color={SCOPE_COLOR[3]} rows={Object.entries(t.s3cat).map(([k, v]) => ({ key: k, label: `${k}. ${S3_CATEGORIES[+k] ?? 'Kategorisiz'}`, value: v / 1000 })).sort((a, b) => b.value - a.value)} />{buys.share != null && <p className="muted">Satın alma emisyonunda tedarikçi verisinin payı {pct(buys.share, 0)}. Kalanı ortalama faktörle hesaplandı. <button type="button" className="linkish" onClick={() => go('tedarikci')}>Tedarikçi verisini aç</button></p>}</Panel>
        </div></> : <>
        <Panel title="Aylık değerler" sub="t CO₂e"><table><thead><tr><th>Ay</th>{SERIES.map(x => <th key={x.key} className="r">{x.label}</th>)}<th className="r">Toplam</th></tr></thead><tbody>{months.map(m => { const v = [1, 2, 3].map(k => m.values[k] ?? 0); return <tr key={m.label}><td>{m.full}</td>{v.map((x, i) => <td key={i} className="r">{num(x)}</td>)}<td className="r">{num(v[0] + v[1] + v[2])}</td></tr> })}</tbody></table></Panel>
        <Panel title="Kaynaklar" sub="t CO₂e"><SourceTable rows={rows} total={t.total} /></Panel></>}
    </>}
  </Page>
}

export function SourceTable({ rows, total }: { rows: Row[]; total: number }) {
  const m = new Map<string, { r: Row; q: number; kg: number }>()
  for (const r of rows) { const o = m.get(r.factor.id) ?? { r, q: 0, kg: 0 }; o.q += r.activity.quantity; o.kg += r.kg; m.set(r.factor.id, o) }
  return <table><thead><tr><th>Kaynak</th><th>Kapsam</th><th className="r">Tüketim</th><th>Birim</th><th className="r">t CO₂e</th><th className="r">Pay</th></tr></thead>
    <tbody>{[...m.values()].sort((a, b) => a.r.scope - b.r.scope || b.kg - a.kg).map(o => <tr key={o.r.factor.id}><td>{o.r.factor.name}</td><td>{o.r.scope}{o.r.factor.s3cat ? `, kat. ${o.r.factor.s3cat}` : ''}</td><td className="r">{nf(o.q, o.q < 100 ? 2 : 0)}</td><td>{o.r.factor.unit}</td><td className="r">{tons(o.kg)}</td><td className="r">{pct(total ? o.kg / total : 0)}</td></tr>)}</tbody></table>
}
