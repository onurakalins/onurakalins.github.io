import { lang } from '../../dil'
import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { locate, movePlace, openMap, project, routeMap, searchPlaces, tooShort, type Point, type Spot } from '../../engine/harita'
import { MODES } from '../../engine/tasima'
import { freightSummary } from '../../engine/tasimaOzet'
import type { Mode } from '../../engine/types'
import { exact, nf, update, useApp, useFactors } from '../../store'
import { TipRows, useTip } from '../charts/useTip'
import { WorldMap, type MapLabel } from '../charts/WorldMap'
import { Button, Modal, Notes, Panel, Segmented } from '../kit'

export const MODE_COLOR: Record<Mode, string> = { kara: '#c94f17', deniz: '#1f6fb5', demir: '#1d8a5f', hava: '#8a3f8f' }
// Renk tek başına ayırt ettirmesin: her taşıma yolunun çizgisi de farklıdır
const DASH: Record<Mode, string | undefined> = { kara: undefined, deniz: '9 5', demir: '2 5', hava: '14 5 2 5' }
type Opened = Awaited<ReturnType<typeof openMap>>
const useMap = () => { const [m, set] = useState<Opened | null>(null); useEffect(() => { let on = true; void openMap().then(x => on && set(x)); return () => { on = false } }, []); return m }
const region = (iso: string) => { try { return new Intl.DisplayNames('en', { type: 'region' }).of(iso) ?? iso } catch { return iso } }
const countryName = (m: Opened, iso: string) => lang() === 'en' ? region(iso) : m.map.ulkeler.find(x => x.i === iso)?.ad ?? ''
const where = (m: Opened, x: { name: string; region: string; country: string }) => [...new Set([x.name, x.country === 'TR' ? x.region : '', countryName(m, x.country)])].filter(Boolean).join(', ')

/** Çizginin uzunluğunun yarısına düşen parça */
const middle = (p: Point[]) => { const len = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])), half = len.reduce((a, x) => a + x, 0) / 2; let sum = 0; const i = len.findIndex(x => (sum += x) >= half); return Math.max(0, i) + 1 }

type Part = 'hepsi' | 'ic' | 'dis'
export function RoutesMap({ onEdit }: { onEdit: (id: string) => void }) {
  const s = useApp(), factors = useFactors(), m = useMap(), year = s.company.year, cache = useRef(new Map<string, Point[]>()), { show, node } = useTip()
  const [part, setPart] = useState<Part>('hepsi'), [pick, setPick] = useState<{ line?: string; place?: string } | null>(null), [fix, setFix] = useState<string | null>(null)
  const all = useMemo(() => m ? routeMap(s, m.g, m.sea, m.map.w, cache.current) : null, [m, s.routes, s.sites]), use = useMemo(() => new Map(freightSummary(s, factors, year, '', true).routes.map(l => [l.key, l])), [s, factors, year])
  const lines = useMemo(() => { const l = all?.lines.filter(x => part === 'hepsi' || x.home === (part === 'ic')) ?? []; return [...l].sort((a, b) => (use.get(a.id)?.kg ?? 0) - (use.get(b.id)?.kg ?? 0)) }, [all, part, use])
  const places = useMemo(() => { const p = new Map<string, { text: string; spot: Spot; at: Point; lines: number }>(); if (m) for (const l of lines) for (const [text, spot] of [[l.route.origin, l.from], [l.route.destination, l.to]] as [string, Spot][]) { const k = `${spot.at}`, o = p.get(k); if (o) o.lines++; else p.set(k, { text, spot, at: project(spot.at, m.map.w), lines: 1 }) } return [...p.values()] }, [lines, m])
  const labels = useMemo<MapLabel[]>(() => [...places].sort((a, b) => b.lines - a.lines).map(p => ({ at: p.at, text: p.text, dot: true })), [places])
  if (!m || !all) return <Panel title="Harita"><div className="worldmap wait" role="status">Harita açılıyor</div></Panel>

  const max = Math.max(...lines.map(l => use.get(l.id)?.kg ?? 0), 1), width = (id: string) => { const kg = use.get(id)?.kg ?? 0; return kg ? 2 + 5 * Math.sqrt(kg / max) : 1.5 }, count = (p: Part) => all.lines.filter(x => p === 'hepsi' || x.home === (p === 'ic')).length
  const turkey: Point[] = [project([25.7, 42.1], m.map.w), project([44.8, 35.9], m.map.w)], fit = part === 'ic' || !lines.length ? turkey : lines.flatMap(l => l.path), modes = (Object.keys(MODES) as Mode[]).filter(k => lines.some(l => l.route.mode === k)), short = all.lines.filter(tooShort)
  const line = pick?.line ? all.lines.find(l => l.id === pick.line) : undefined, place = pick?.place ? places.find(p => p.text === pick.place) : undefined
  const facts = (id: string) => { const l = all.lines.find(x => x.id === id)!, u = use.get(id); return [{ label: MODES[l.route.mode], value: `${exact(l.route.km)} km` }, { label: `Taşıma, ${year}`, value: nf(u?.count ?? 0) }, ...(u ? [{ label: 'Yük × mesafe', value: `${exact(u.tkm)} t.km` }, { label: 'Emisyon', value: `${exact(u.kg / 1000)} t CO₂e` }] : [])] }
  const name = (id: string) => { const l = all.lines.find(x => x.id === id)!; return `${l.route.origin} → ${l.route.destination}` }

  return <Panel title="Harita" sub={`Çizgi kalınlığı ${year} yılındaki emisyonu gösterir. Çizgiye ya da noktaya basınca ayrıntısı açılır.`} actions={<Segmented label="Gösterilen güzergâhlar" value={part} onChange={p => { setPick(null); setPart(p) }} options={(['hepsi', 'ic', 'dis'] as Part[]).map(p => ({ value: p, label: `${{ hepsi: 'Tümü', ic: 'Yurt içi', dis: 'Yurt dışı' }[p]} ${nf(count(p))}` }))} />}>
    <Notes items={[...(all.lost.length ? [{ level: 'uyari' as const, text: `${all.lost.slice(0, 4).join(', ')}${all.lost.length > 4 ? ` ve ${nf(all.lost.length - 4)} yer daha` : ''} haritada bulunamadı. Yerini göstermek için basın.`, onClick: () => setFix(all.lost[0]) }] : []), ...short.slice(0, 3).map(l => ({ level: 'uyari' as const, text: `${name(l.id)} için ${exact(l.route.km)} km yazıyor, ama iki yerin kuş uçuşu arası ${nf(l.crow)} km. Mesafeyi düzeltmek için basın.`, onClick: () => onEdit(l.id) }))]} />
    <ul className="legend">{modes.map(k => <li key={k}><svg width="30" height="8" aria-hidden><line x1="1" x2="29" y1="4" y2="4" stroke={MODE_COLOR[k]} strokeWidth="3" strokeDasharray={DASH[k]} /></svg>{MODES[k]}</li>)}</ul>
    <div className="mapbox">
      <WorldMap map={m.map} fit={fit} fitKey={`${part}|${lines.length}`} label="Güzergâh haritası" regions={[...new Set(places.filter(p => p.spot.country === 'TR').map(p => p.spot.region))]} countries={[...new Set(places.map(p => p.spot.country))]} labels={labels}
        lines={lines.map(l => { const d = `M${l.path.map(p => `${Math.round(p[0] * 10) / 10} ${Math.round(p[1] * 10) / 10}`).join('L')}`, on = pick?.line === l.id; return <g key={l.id} className={`route ${on ? 'on' : pick?.line ? 'off' : ''}`} role="button" aria-label={name(l.id)} {...show(<TipRows title={name(l.id)} rows={facts(l.id)} />)} onClick={() => setPick({ line: l.id })}><path d={d} className="hit" /><path d={d} stroke={MODE_COLOR[l.route.mode]} strokeWidth={width(l.id) + (on ? 1.5 : 0)} strokeDasharray={DASH[l.route.mode]} opacity={use.has(l.id) ? .9 : .55} /></g> })}
        marks={sc => <>
          {lines.map(l => { const i = middle(l.path), [x1, y1] = sc.to(l.path[i - 1]), [x2, y2] = sc.to(l.path[i]), k = 4 + width(l.id) * .9; return Math.hypot(...([0, 1] as const).map(a => sc.to(l.path[0])[a] - sc.to(l.path.at(-1)!)[a])) > 60 && <path key={l.id} className="arrow" fill={MODE_COLOR[l.route.mode]} d={`M${k} 0L${-k * .8} ${k * .85}L${-k * .8} ${-k * .85}z`} transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI})`} /> })}
          {places.map(p => { const [x, y] = sc.to(p.at); return <g key={p.text} className={`stop ${p.spot.rough ? 'rough' : ''}`} role="button" aria-label={p.text} {...show(<TipRows title={p.text} rows={[{ label: where(m, p.spot), value: '' }, { label: 'Güzergâh', value: nf(p.lines) }]} />)} onClick={() => setPick({ place: p.text })}><circle cx={x} cy={y} r="9" className="hit" /><circle cx={x} cy={y} r="5" /></g> })}</>} />
      {(line || place) && <aside className="mapcard"><header><b>{line ? name(line.id) : place!.text}</b><Button kind="ghost" aria-label="Kapat" icon={<X size={16} />} onClick={() => setPick(null)} /></header>
        {line ? <><dl>{[...facts(line.id), { label: 'Kuş uçuşu', value: `${nf(line.crow)} km` }].map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl><Button onClick={() => onEdit(line.id)}>Güzergâhı düzenle</Button></>
          : <><p>{where(m, place!.spot)}</p><p className="muted">{place!.spot.manual ? 'Konumu siz seçtiniz.' : place!.spot.rough ? 'Yalnızca il ya da ülke adı yazdığı için ortası gösteriliyor.' : 'Konum, yer adından bulundu.'} {nf(place!.lines)} güzergâhta geçiyor.</p><Button onClick={() => setFix(place!.text)}>Konumu düzelt</Button></>}</aside>}
    </div>
    <p className="muted mapsrc">Kara, demir ve hava yolunda çizgi iki yeri birleştirir, gerçek yolu göstermez. Deniz hattı yaklaşıktır. Emisyon, güzergâha yazılan mesafeden hesaplanır. Sınırlar Natural Earth, yerler GeoNames (CC BY 4.0).</p>
    {node}{fix && <PlacePicker key={fix} m={m} name={fix} left={all.lost.filter(x => x !== fix).length} onClose={next => { setPick(null); setFix(next ? all.lost.find(x => x !== fix) ?? null : null) }} />}
  </Panel>
}

function PlacePicker({ m, name, left, onClose }: { m: Opened; name: string; left: number; onClose: (next?: boolean) => void }) {
  const s = useApp(), was = s.routes.flatMap(r => [r.origin === name ? r.originAt : undefined, r.destination === name ? r.destinationAt : undefined]).find(Boolean), start = locate(s, m.g, name, was)
  const [q, setQ] = useState(''), [at, setAt] = useState<Point | null>(start?.at ?? null), [zoomed, setZoomed] = useState(0), changed = at && String(at) !== String(start?.at), found = useMemo(() => searchPlaces(m.g, q), [m, q])
  const fit = useMemo<Point[]>(() => { if (!at) return [project([20, 48], m.map.w), project([46, 34], m.map.w)]; const p = project(at, m.map.w); return [[p[0] - 700, p[1] - 350], [p[0] + 700, p[1] + 350]] }, [zoomed]) // yalnızca listeden seçince yeniden sığar
  const save = () => { update(x => movePlace(x, name, at!), 'Konum kaydedildi'); onClose(left > 0 && !start) }
  return <Modal wide title={`${name} nerede?`} onClose={() => onClose()} footer={<>{was && <Button onClick={() => { update(x => movePlace(x, name), 'Konum yer adına göre belirlenecek'); onClose() }}>Seçimi kaldır</Button>}<span className="grow" /><Button onClick={() => onClose()}>Vazgeç</Button><Button kind="primary" disabled={!changed} onClick={save}>{left > 0 && !start ? 'Kaydet, sıradakine geç' : 'Kaydet'}</Button></>}>
    <div className="placefind"><label>En yakın şehri arayın ya da haritada yerine basın<input autoFocus value={q} placeholder="Örneğin Gebze" onChange={e => setQ(e.target.value)} /></label>
      {!!found.length && <div className="found">{found.map((p, i) => <button type="button" key={i} onClick={() => { setAt(p.at); setZoomed(z => z + 1); setQ('') }}><b>{p.name}</b> {[p.region !== p.name && p.region, countryName(m, p.country)].filter(Boolean).join(', ')}</button>)}</div>}
      {q.trim().length > 1 && !found.length && <p className="muted">Bu adla yer bulunamadı. Haritada yerine basın.</p>}</div>
    <WorldMap map={m.map} fit={fit} fitKey={String(zoomed)} height={340} label="Yer seçme haritası" onPoint={setAt} marks={sc => at && (([x, y]) => <g className="stop pin"><circle cx={x} cy={y} r="7" /></g>)(sc.to(project(at, m.map.w)))} />
    <p className="muted">Aynı adı kullanan bütün güzergâhlarda geçerli olur. Emisyon hesabını değiştirmez.</p></Modal>
}
