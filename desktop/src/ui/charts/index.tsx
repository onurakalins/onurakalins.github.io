import { T } from '../../dil'
import { sankey, sankeyLinkHorizontal } from 'd3-sankey'
import { nf, num, pct } from '../../store'
import { TipRows, useTip, useWidth } from './useTip'
/** Önce çevrilir, sonra kısaltılır */
const short = (s: string) => { const t = T(s); return t.length > 27 ? `${t.slice(0, 26)}…` : t }

export interface Series { key: string; label: string; color: string }
export const Legend = ({ series }: { series: Series[] }) => <ul className="legend">{series.map(s => <li key={s.key}><i style={{ background: s.color }} />{s.label}</li>)}</ul>

export function niceTicks(max: number, n = 4): number[] {
  if (max <= 0) return [0, 1]
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw)!
  const out: number[] = []
  for (let v = 0; v < max + step * 0.999; v += step) out.push(+v.toPrecision(12))
  return out
}

/** Yığılmış sütun. Değerler t CO2e. */
export function StackedColumns({ data, series, height = 260, unit = 't CO₂e' }: { data: { label: string; full: string; values: Record<string, number> }[]; series: Series[]; height?: number; unit?: string }) {
  const [ref, w] = useWidth()
  const { show, node } = useTip()
  const totals = data.map(d => series.reduce((s, x) => s + (d.values[x.key] ?? 0), 0))
  const ticks = niceTicks(Math.max(...totals, 0)), top = ticks.at(-1)!
  const L = 52, B = 26, T = 10, h = height - B - T, band = (w - L) / data.length, bw = Math.min(24, band * 0.6)
  const y = (v: number) => T + h - (v / top) * h
  return <div ref={ref} className="chart">
    <Legend series={series} />
    <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Aylık emisyon sütun grafiği">
      {ticks.map(t => <g key={t}><line x1={L} x2={w} y1={y(t)} y2={y(t)} className={t ? 'grid' : 'base'} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{nf(t, top < 10 ? 1 : 0)}</text></g>)}
      {data.map((d, i) => {
        const cx = L + band * (i + .5)
        const parts = series.filter(s => (d.values[s.key] ?? 0) > 0)
        let acc = 0
        return <g key={d.label} className="mark" {...show(<TipRows title={d.full} rows={[...series.map(s => ({ color: s.color, label: s.label, value: num(d.values[s.key] ?? 0) })), { label: `Toplam, ${unit}`, value: num(totals[i]) }]} />)} aria-label={`${d.full}: ${num(totals[i])} ${unit}`}>
          <rect x={cx - band / 2} y={T} width={band} height={h} fill="transparent" />
          {parts.map((s, k) => {
            const v = d.values[s.key]!, y1 = y(acc), y0 = y(acc += v)
            const last = k === parts.length - 1, gap = k ? 2 : 0, hh = Math.max(0, y1 - y0 - gap), r = last ? Math.min(4, hh) : 0
            return <path key={s.key} fill={s.color} d={`M${cx - bw / 2},${y0 + hh}v${-(hh - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${hh - r}z`} />
          })}
          <text x={cx} y={height - 8} textAnchor="middle">{d.label}</text>
        </g>
      })}
    </svg>{node}</div>
}

/** Yatay çubuk listesi: ad, çubuk, değer. HTML olduğu için tablo gibi de okunur. */
export function Bars({ rows, color = 'var(--brand)', format = num, unit }: { rows: { key: string; label: string; value: number; color?: string; note?: string }[]; color?: string; format?: (v: number) => string; unit?: string }) {
  const { show, node } = useTip()
  const max = Math.max(...rows.map(r => r.value), 0) || 1, sum = rows.reduce((s, r) => s + r.value, 0) || 1
  return <div className="bars" role="list">{rows.map(r => <div key={r.key} role="listitem" {...show(<TipRows title={r.label} rows={[{ label: unit ?? 't CO₂e', value: format(r.value) }, { label: 'Pay', value: pct(r.value / sum) }, ...(r.note ? [{ label: r.note, value: '' }] : [])]} />)}>
    <span>{r.label}</span><span className="track"><i style={{ width: `${Math.max(0, r.value) / max * 100}%`, background: r.color ?? color }} /></span><b>{format(r.value)}</b></div>)}{node}</div>
}

export interface SNode { id: string; label: string; color: string }
export interface SLink { source: string; target: string; value: number; color: string }
export function Sankey({ nodes, links, height = 380, unit = 't CO₂e' }: { nodes: SNode[]; links: SLink[]; height?: number; unit?: string }) {
  const [ref, w] = useWidth()
  const { show, node: tip } = useTip()
  const live = links.filter(l => l.value > 0)
  const used = new Set(live.flatMap(l => [l.source, l.target]))
  const ns = nodes.filter(n => used.has(n.id))
  if (!live.length) return <div ref={ref} className="chart"><p className="muted">Gösterilecek akış yok.</p></div>
  const lab = Math.min(200, w * .2)
  const g = sankey<SNode, SLink>().nodeId(d => d.id).nodeWidth(10).nodePadding(14).nodeSort(null)
    .extent([[0, 8], [w - lab, height - 8]])({ nodes: ns.map(n => ({ ...n })), links: live.map(l => ({ ...l })) })
  const path = sankeyLinkHorizontal<SNode, SLink>()
  const by = new Map(ns.map(n => [n.id, n]))
  return <div ref={ref} className="chart"><svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Sankey diyagramı: emisyonun kaynaktan sonuca akışı">
    {g.links.map((l, i) => {
      const s = l.source as unknown as SNode, t = l.target as unknown as SNode
      return <path key={i} d={path(l) ?? ''} className="link" stroke={l.color} strokeWidth={Math.max(1, l.width ?? 1)} {...show(<TipRows title={`${by.get(s.id)!.label} → ${by.get(t.id)!.label}`} rows={[{ color: l.color, label: unit, value: num(l.value) }]} />)} aria-label={`${s.label}, ${t.label}: ${num(l.value)} ${unit}`} />
    })}
    {g.nodes.map(n => {
      const h = (n.y1 ?? 0) - (n.y0 ?? 0)
      return <g key={n.id} {...show(<TipRows title={n.label} rows={[{ color: n.color, label: unit, value: num(n.value ?? 0) }]} />)}>
        <rect x={n.x0} y={n.y0} width={10} height={Math.max(1, h)} fill={n.color} rx={2} />
        <text x={(n.x1 ?? 0) + 7} y={((n.y0 ?? 0) + (n.y1 ?? 0)) / 2 + (h >= 30 ? -2 : 4)} className="slabel">{short(n.label)}{h < 30 && <tspan className="sval" dx={6}>{num(n.value ?? 0)}</tspan>}</text>
        {h >= 30 && <text x={(n.x1 ?? 0) + 7} y={((n.y0 ?? 0) + (n.y1 ?? 0)) / 2 + 13} className="sval">{num(n.value ?? 0)}</text>}
      </g>
    })}
  </svg>{tip}</div>
}

/** Yıl halkası: ağaç gövdesi gibi, içten dışa her halka bir ay; kalınlık o ayın emisyonu. Veri yokken on iki eşit boş halka çizilir. */
export function YearRings({ months, size = 260, year }: { months: { label: string; value: number }[]; size?: number; year: number }) {
  const { show, node } = useTip()
  const sum = months.reduce((s, m) => s + m.value, 0), R = size / 2 - 4, r0 = 10
  let r = r0
  // Halkalar hafif düzensiz; kalınlık veriye, düzensizlik yalnızca biçime ait
  const ring = (rad: number) => {
    const n = 48, pts = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; const k = rad * (1 + .018 * Math.sin(a * 3 + .6) + .012 * Math.sin(a * 5 + 2)); return [size / 2 + k * Math.cos(a), size / 2 + k * Math.sin(a)] })
    return pts.map((p, i) => { const q = pts[(i + 1) % n]; return `${i ? '' : `M${(p[0] + pts[n - 1][0]) / 2},${(p[1] + pts[n - 1][1]) / 2}`}Q${p[0]},${p[1]} ${(p[0] + q[0]) / 2},${(p[1] + q[1]) / 2}` }).join('') + 'Z'
  }
  const rings = months.map(m => { const inner = r; r += sum ? m.value / sum * (R * .96 - r0) : 0; return { ...m, inner, outer: r } })
  if (!sum) return <svg width={size} height={size} className="rings blank" role="img" aria-label={`${year} yıl halkası boş, bu yıl için kayıt yok`}>
    {months.map((m, i) => <path key={m.label} d={ring(r0 + (R * .96 - r0) * (12 - i) / 12)} />)}<path d={ring(r0)} className="core" />
  </svg>
  return <><svg width={size} height={size} className="rings" role="img" aria-label={`${year} yıl halkası: her halka bir ay, kalınlığı o ayın emisyonu`}>
    {[...rings].reverse().map((m, i) => m.value > 0 && <path key={m.label} d={ring(m.outer)} className={i % 2 ? 'a' : 'b'} {...show(<TipRows title={`${m.label} ${year}`} rows={[{ label: 't CO₂e', value: num(m.value) }]} />)} aria-label={`${m.label}: ${num(m.value)} ton`} />)}
    <path d={ring(r0)} className="core" />
  </svg>{node}</>
}
