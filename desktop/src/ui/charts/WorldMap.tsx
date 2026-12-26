import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { project, unproject, type MapData, type Point } from '../../engine/harita'
import { useWidth } from './useTip'

/** Görünüm: ortası ve bir pikselin kaç harita birimi olduğu */
interface View { x: number; y: number; s: number }
export interface MapLabel { at: Point; text: string; dot?: boolean }
export interface Screen { /** Harita biriminden piksele */ to: (p: Point) => Point; s: number; /** Bu kopyanın kayması; harita yanlara doğru yinelenir */ shift: number }

const Shapes = memo(({ map, on, abroad, il }: { map: MapData; on: string; abroad: string; il: boolean }) => { const a = new Set(on.split('|')), b = new Set(abroad.split('|')); return <>
  <g className="lands">{map.ulkeler.map(x => <path key={x.k} d={x.d} className={x.i && x.i !== 'TR' && b.has(x.i) ? 'on' : ''} />)}</g>
  <g className={`iller ${il ? 'open' : ''}`}>{map.iller.map(x => <path key={x.k} d={x.d} className={a.has(x.ad) ? 'on' : ''}><title>{x.ad}</title></path>)}</g></> })

export function WorldMap({ map, fit, fitKey, height = 480, label, regions = [], countries = [], labels = [], lines, marks, onPoint }: { map: MapData; /** Açılışta görünecek noktalar, harita birimiyle */ fit: Point[]; /** Değişince yeniden sığdırılır */ fitKey: string; height?: number; label: string; regions?: string[]; countries?: string[]; labels?: MapLabel[]; lines?: ReactNode; marks?: (s: Screen) => ReactNode; onPoint?: (p: Point) => void }) {
  const [ref, w] = useWidth(), svg = useRef<SVGSVGElement>(null), drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null), [hint, setHint] = useState(false), W = map.w, h = height
  const clamp = (v: View): View => { const s = Math.min(W / Math.max(w, 320), Math.max(.5, v.s)), top = project([0, 80], W)[1] + h / 2 * s, low = project([0, -58], W)[1] - h / 2 * s; return { s, x: v.x, y: top > low ? (top + low) / 2 : Math.min(low, Math.max(top, v.y)) } }
  const home = (): View => { const p = fit.length ? fit : [project([-150, 70], W), project([170, -50], W)], xs = p.map(q => q[0]), ys = p.map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); return clamp({ x: (a + b) / 2, y: (c + d) / 2, s: Math.max((b - a) / Math.max(60, w - 130), (d - c) / Math.max(60, h - 110), 1.6) }) }
  const [view, setView] = useState<View | null>(null), v = view ? clamp(view) : home(), now = useRef(v); now.current = v
  useEffect(() => setView(null), [fitKey])
  /** k > 1 uzaklaştırır; verilen piksel yerinde kalır */
  const zoom = (k: number, px = w / 2, py = h / 2) => { const o = now.current, s = clamp({ ...o, s: o.s * k }).s; setView(clamp({ s, x: o.x + (px - w / 2) * (o.s - s), y: o.y + (py - h / 2) * (o.s - s) })) }
  const wheel = useRef(zoom); wheel.current = zoom
  useEffect(() => {
    const el = svg.current!; let t: ReturnType<typeof setTimeout>
    const on = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) { setHint(true); clearTimeout(t); t = setTimeout(() => setHint(false), 1400); return } e.preventDefault(); setHint(false); const r = el.getBoundingClientRect(); wheel.current(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * .003), e.clientX - r.left, e.clientY - r.top) }
    el.addEventListener('wheel', on, { passive: false }); return () => { el.removeEventListener('wheel', on); clearTimeout(t) }
  }, [])
  const down = (e: PointerEvent) => { if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, v, moved: false } }
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.moved && Math.hypot(dx, dy) < 5) return; if (!d.moved) { d.moved = true; svg.current!.setPointerCapture(e.pointerId) } setView(clamp({ ...d.v, x: d.v.x - dx * d.v.s, y: d.v.y - dy * d.v.s })) }
  const up = (e: PointerEvent) => { const d = drag.current; drag.current = null; if (d && !d.moved && onPoint) { const r = svg.current!.getBoundingClientRect(), p = unproject([v.x + (e.clientX - r.left - w / 2) * v.s, v.y + (e.clientY - r.top - h / 2) * v.s], W); onPoint([((p[0] + 180) % 360 + 360) % 360 - 180, p[1]]) } }
  const key = (e: KeyboardEvent) => { const k = 60 * v.s, go: Record<string, () => void> = { ArrowLeft: () => setView({ ...v, x: v.x - k }), ArrowRight: () => setView({ ...v, x: v.x + k }), ArrowUp: () => setView({ ...v, y: v.y - k }), ArrowDown: () => setView({ ...v, y: v.y + k }), '+': () => zoom(.7), '=': () => zoom(.7), '-': () => zoom(1.4) }; if (go[e.key]) { e.preventDefault(); go[e.key]() } }

  const from = Math.floor((v.x - w / 2 * v.s) / W), to = Math.floor((v.x + w / 2 * v.s) / W), copies = Array.from({ length: to - from + 1 }, (_, i) => (from + i) * W), il = v.s < 9
  const screen = (shift: number): Screen => ({ s: v.s, shift, to: ([x, y]) => [(x + shift - v.x) / v.s + w / 2, (y - v.y) / v.s + h / 2] })
  const regionKey = regions.join('|'), landKey = countries.join('|')
  // Adlar önem sırasıyla yerleşir, yer kalmayan yazılmaz
  const names = useMemo(() => {
    const rank = v.s > 45 ? 2 : v.s > 22 ? 3 : v.s > 10 ? 5 : 9, on = new Set(regionKey.split('|')), put: { x: number; y: number; text: string; cls: string; shift: number }[] = [], boxes: [number, number, number, number][] = []
    const add = (shift: number, at: Point, text: string, cls: string, size: number, tries: Point[]) => { const [px, py] = screen(shift).to(at), half = text.length * size * .29 + 3; if (px < 0 || px > w || py < 0 || py > h) return; for (const [dx, dy] of tries) { const x = px + dx * (dx ? half + 8 : 0), y = py + dy, b: [number, number, number, number] = [x - half, y - size, x + half, y + 4]; if (b[0] < 2 || b[2] > w - 2 || boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue; boxes.push(b); put.push({ x, y, text, cls, shift }); return } }
    for (const shift of copies) for (const l of labels) if (l.dot) { const [x, y] = screen(shift).to(l.at); boxes.push([x - 5, y - 5, x + 5, y + 5]) }
    for (const shift of copies) {
      for (const l of labels) add(shift, l.at, l.text, 'place', 13, [[0, -11], [1, 4], [-1, 4], [0, 20]])
      if (il) for (const x of [...map.iller].sort((a, b) => +on.has(b.ad) - +on.has(a.ad))) if (!labels.some(l => l.text === x.ad)) add(shift, [x.x, x.y], x.ad, on.has(x.ad) ? 'il on' : 'il', 11.5, [[0, 4]])
      for (const x of [...map.ulkeler].sort((a, b) => (a.s ?? 9) - (b.s ?? 9))) if ((x.s ?? 9) <= rank && !(il && x.k === 'TUR')) add(shift, [x.x, x.y], x.ad, 'land', 12, [[0, 4]])
    }
    return put
  }, [v.x, v.y, v.s, w, h, labels, regionKey, map])

  return <div ref={ref} className="chart worldmap" style={{ height: h }}>
    <svg ref={svg} width={w} height={h} role="application" tabIndex={0} aria-label={label} className={onPoint ? 'pick' : ''} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null }} onDoubleClick={e => { if (onPoint) return; const r = svg.current!.getBoundingClientRect(); zoom(.5, e.clientX - r.left, e.clientY - r.top) }} onKeyDown={key}>
      {copies.map(c => <g key={c} transform={`translate(${w / 2} ${h / 2}) scale(${1 / v.s}) translate(${c - v.x} ${-v.y})`}><Shapes map={map} on={regionKey} abroad={landKey} il={il} />{lines}</g>)}
      <g className="names">{names.filter(n => n.cls !== 'place').map(n => <text key={`${n.shift}${n.cls}${n.text}`} x={n.x} y={n.y} textAnchor="middle" className={n.cls}>{n.text}</text>)}</g>
      {marks && copies.map(c => <g key={c}>{marks(screen(c))}</g>)}
      <g className="names">{names.filter(n => n.cls === 'place').map((n, i) => <text key={i} x={n.x} y={n.y} textAnchor="middle" className="place">{n.text}</text>)}</g>
    </svg>
    <div className="mapzoom"><button type="button" aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => zoom(.6)}><Plus size={17} /></button><button type="button" aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => zoom(1 / .6)}><Minus size={17} /></button><button type="button" aria-label="Haritayı sığdır" title="Haritayı sığdır" onClick={() => setView(null)}><Maximize2 size={15} /></button></div>
    {hint && <p className="maphint" role="status">Yakınlaştırmak için Ctrl tuşuna basılı tutup tekerleği çevirin</p>}
  </div>
}
