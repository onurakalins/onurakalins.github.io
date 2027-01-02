import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, Position, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/style.css'
import { Bot, Cog, Droplets, Factory, Flame, Fuel, Gauge, Hammer, Leaf, Package, Plus, Snowflake, Thermometer, Trash2, Wind, Zap } from 'lucide-react'
import { fullyMetered } from '../../data/templates'
import { unitEmission } from '../../engine/calc'
import { canConnect, computeFlow, flowByProduct, isMaterial, type FlowResult } from '../../engine/flow'
import { records, type MasterKind, type Rec } from '../../engine/master'
import type { Flow, FlowNode, NodeKind } from '../../engine/types'
import { rebase, UNITS } from '../../engine/units'
import { choose, exact, go, nf, pct, rate, toast, uid, update, useApp, useFactors } from '../../store'
import { useFactorOptions } from './Activities'
import { Bars, Sankey, type SLink, type SNode } from '../charts'
import { RecordForm } from './Master'
import { Button, Empty, Modal, Notes, Num, Page, Panel, SCOPE_COLOR, Segmented, Select, Text } from '../kit'

const ICONS: Record<string, { icon: typeof Flame; label: string }> = {
  gaz: { icon: Flame, label: 'Gaz' }, elektrik: { icon: Zap, label: 'Elektrik' }, yakit: { icon: Fuel, label: 'Sıvı yakıt' }, biyo: { icon: Leaf, label: 'Biyokütle' }, sayac: { icon: Gauge, label: 'Sayaç' },
  sogutma: { icon: Snowflake, label: 'Soğutma' }, hava: { icon: Wind, label: 'Basınçlı hava' }, buhar: { icon: Droplets, label: 'Buhar, sıcak su' }, isi: { icon: Thermometer, label: 'Isıtma' },
  firin: { icon: Flame, label: 'Fırın' }, robot: { icon: Bot, label: 'Montaj' }, pres: { icon: Hammer, label: 'Pres' }, paket: { icon: Package, label: 'Paketleme' }, makine: { icon: Cog, label: 'Makine' }, hat: { icon: Factory, label: 'Hat' },
}
const KIND: Record<NodeKind, { label: string; hint: string; icon: string }> = {
  kaynak: { label: 'Enerji kaynağı', hint: 'Gaz, elektrik, yakıt', icon: 'gaz' }, sayac: { label: 'Sayaç', hint: 'Bir hattın üstüne de bırakılabilir', icon: 'sayac' },
  altyapi: { label: 'Altyapı', hint: 'Kazan, kompresör, soğutma', icon: 'sogutma' }, hat: { label: 'Üretim adımı', hint: 'Fırın, pres, montaj', icon: 'makine' },
}
const mass = (kg: number) => Math.abs(kg) >= 10000 ? `${exact(kg / 1000)} t CO₂e` : `${exact(kg)} kg CO₂e`
const Ico = ({ name, size = 18 }: { name?: string; size?: number }) => { const C = (ICONS[name ?? ''] ?? ICONS.makine).icon; return <C size={size} aria-hidden /> }

/* ---------- Liste ---------- */
export function FlowPage({ id }: { id?: string }) {
  const s = useApp(), factors = useFactors()
  const [creating, setCreating] = useState(false)
  const flow = s.flows.find(f => f.id === id)
  if (flow) return <ReactFlowProvider><Editor key={flow.id} flow={flow} /></ReactFlowProvider>
  return <Page db={['enerji_akislari', 'akis_adimlari', 'akis_baglantilari']} title="Enerji akışı" sub="Enerjinin kaynaktan ürüne yolunu çizin. Emisyon, sayaç okumaları oranında üretim adımlarına ve ürünlere dağılır." actions={<Button kind="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Yeni akış</Button>}>
    {!s.flows.length ? <Empty title="Henüz akış yok" action={<Button kind="primary" onClick={() => setCreating(true)}>İlk akışı kur</Button>}>Boş tuvalden ya da tam sayaçlı örnekten başlayabilirsiniz.</Empty> :
      <div className="tiles">{s.flows.map(f => { const r = computeFlow(s, f, factors, s.company.gwp), n = r.issues.length; return <button type="button" key={f.id} className="tile" onClick={() => go('akis', f.id)}><strong>{f.name}</strong><span>{s.sites.find(x => x.id === f.siteId)?.name}, {f.year}</span><div className="t-body">{n ? `${n} uyarı` : 'Uyarı yok'}</div><div className="t-val"><b>{exact(r.allocated / 1000)}</b><i>t CO₂e, {f.nodes.filter(x => x.kind === 'hat').length} üretim adımında</i></div></button> })}</div>}
    {creating && <NewFlow onClose={() => setCreating(false)} />}
  </Page>
}
function NewFlow({ onClose }: { onClose: () => void }) {
  const s = useApp()
  const [name, setName] = useState(''), [site, setSite] = useState(s.sites[0]?.id ?? ''), [tpl, setTpl] = useState<'bos' | 'ornek'>('bos')
  const create = () => {
    const id = uid()
    update(x => ({ ...x, flows: [...x.flows, { id, name: name.trim(), siteId: site, year: x.company.year, ...(tpl === 'ornek' ? fullyMetered() : { nodes: [], edges: [] }) }] }))
    go('akis', id)
  }
  return <Modal title="Yeni akış" onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!name.trim() || !site} onClick={create}>Akışı oluştur</Button></>}>
    <div className="form"><Text label="Ad" span={2} value={name} onChange={setName} placeholder="Örneğin Boyahane enerji akışı" /><Select label="Tesis" span={2} value={site} onChange={setSite} options={s.sites.map(x => ({ value: x.id, label: x.name }))} />
      <div style={{ gridColumn: 'span 2' }}><Segmented label="Başlangıç" value={tpl} onChange={setTpl} options={[{ value: 'bos', label: 'Boş tuval' }, { value: 'ornek', label: 'Tam sayaçlı örnek' }]} /></div></div></Modal>
}

/* ---------- Tuval düğümü ve bağlantısı ---------- */
type RN = Node<{ n: FlowNode; r: FlowResult; bad: boolean }, 'adim'>
type RE = Edge<{ kg: number; share: number; basis: string; ratio: number; color: string; material: boolean; only: boolean }, 'akis'>

function NodeView({ data: { n, r, bad }, selected }: NodeProps<RN>) {
  const c = r.node[n.id], u = n.kind === 'kaynak' ? r.quantity[n.id] : n.kind === 'sayac' ? r.reading[n.id] : null
  return <div className={`fnode ${n.kind} ${selected ? 'sel' : ''} ${bad ? 'bad' : ''}`}>
    {n.kind !== 'kaynak' && <Handle type="target" position={Position.Left} />}
    <span className="fi"><Ico name={n.kind === 'sayac' ? 'sayac' : n.icon} /></span>
    <span className="ft"><b>{n.name || 'Adsız'}</b>
      {n.kind === 'kaynak' && <em>{exact(u ?? 0)} {n.unit}</em>}
      {n.kind === 'sayac' && <em>{u == null ? 'Okuma yok' : `${exact(u)} ${n.unit ?? ''}`}</em>}
      <strong>{mass(c?.total ?? 0)}</strong></span>
    <Handle type="source" position={Position.Right} />
  </div>
}
function EdgeView(p: EdgeProps<RE>) {
  const [path, x, y] = getBezierPath(p), d = p.data!
  return <><BaseEdge id={p.id} path={path} interactionWidth={26} style={{ stroke: p.selected ? 'var(--ink)' : d.color, strokeWidth: d.material ? 1.5 : 2 + 14 * d.ratio, strokeDasharray: d.material ? '6 5' : undefined, opacity: p.selected ? .9 : .55 }} />
    {!d.material && !d.only && <EdgeLabelRenderer><span className={`elabel ${d.basis}`} style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)` }}>{pct(d.share)}</span></EdgeLabelRenderer>}</>
}
const nodeTypes = { adim: NodeView }, edgeTypes = { akis: EdgeView }

/* ---------- Editör ---------- */
function Editor({ flow }: { flow: Flow }) {
  const s = useApp(), factors = useFactors(), rf = useReactFlow()
  const [sel, setSel] = useState<{ node?: string; edge?: string }>({}), [view, setView] = useState<'tuval' | 'sankey'>('tuval')
  const res = useMemo(() => computeFlow(s, flow, factors, s.company.gwp), [s, flow, factors])
  const byId = useMemo(() => new Map(flow.nodes.map(n => [n.id, n])), [flow.nodes])
  const setFlow = useCallback((fn: (f: Flow) => Flow, undo?: string) => update(x => ({ ...x, flows: x.flows.map(f => f.id === flow.id ? fn(f) : f) }), undo), [flow.id])
  const patch = (id: string, p: Partial<FlowNode>) => setFlow(f => ({ ...f, nodes: f.nodes.map(n => n.id === id ? { ...n, ...p } : n) }))

  const [nodes, setNodes, onNodesChange] = useNodesState<RN>([])
  useEffect(() => {
    const bad = new Set(res.issues.map(i => i.nodeId))
    setNodes(prev => {
      const old = new Map(prev.map(n => [n.id, n]))
      return flow.nodes.map((n): RN => {
        const shown = n.kind === 'kaynak' ? { ...n, unit: factors.get(n.factorId ?? '')?.unit } : n
        return { ...old.get(n.id), id: n.id, type: 'adim', position: { x: n.x, y: n.y }, data: { n: shown, r: res, bad: bad.has(n.id) }, selected: sel.node === n.id }
      })
    })
  }, [flow.nodes, res, factors, sel.node, setNodes])
  const edges = useMemo(() => flow.edges.map((e): RE => {
    const x = res.edge[e.id], c = x?.carry, only = c ? ([1, 2, 3] as const).filter(k => c[`s${k}`] > 0) : []
    return { id: e.id, type: 'akis', source: e.from, target: e.to, selected: sel.edge === e.id, data: { kg: c?.total ?? 0, share: x?.share ?? 0, basis: x?.basis ?? 'tek', ratio: res.sourceTotal ? (c?.total ?? 0) / res.sourceTotal : 0, color: only.length === 1 ? SCOPE_COLOR[only[0]] : 'var(--muted)', material: isMaterial(e, byId), only: flow.edges.filter(o => o.from === e.from).length === 1 } }
  }), [flow.edges, res, byId, sel.edge])

  const connect = (from: string, to: string) => {
    const err = canConnect(flow, from, to)
    if (err) { toast(err, 'hata'); return }
    setFlow(f => ({ ...f, edges: [...f.edges, { id: uid(), from, to }] }))
  }
  const removeNodes = (ids: string[], eids: string[] = []) => {
    const n = new Set(ids), e = new Set(eids)
    if (!n.size && !e.size) return
    setFlow(f => ({ ...f, nodes: f.nodes.filter(x => !n.has(x.id)), edges: f.edges.filter(x => !e.has(x.id) && !n.has(x.from) && !n.has(x.to)) }), n.size ? 'Adım silindi' : 'Bağlantı silindi')
    setSel({})
  }
  /** Var olan bağlantının arasına sayaç yerleştirir. */
  const insertMeter = (edgeId: string, pos?: { x: number; y: number }) => {
    const e = flow.edges.find(x => x.id === edgeId)!, a = byId.get(e.from)!, b = byId.get(e.to)!
    if (a.kind === 'sayac' || b.kind === 'sayac') { toast('Bu hatta zaten sayaç var.', 'hata'); return }
    if (isMaterial(e, byId)) { toast('Malzeme akışına sayaç takılmaz.', 'hata'); return }
    const id = uid(), count = flow.nodes.filter(n => n.kind === 'sayac').length + 1
    const node: FlowNode = { id, kind: 'sayac', name: `${b.name} sayacı`, tag: `SYC-${String(count).padStart(2, '0')}`, reading: null, readingMode: 'elle', unit: factors.get(a.factorId ?? '')?.unit ?? a.unit ?? 'kWh', x: pos?.x ?? (a.x + b.x) / 2, y: pos?.y ?? (a.y + b.y) / 2 }
    setFlow(f => ({ ...f, nodes: [...f.nodes, node], edges: [...f.edges.filter(x => x.id !== edgeId), { id: uid(), from: e.from, to: id }, { id: uid(), from: id, to: e.to }] }))
    setSel({ node: id })
  }
  const addNode = (kind: NodeKind, x: number, y: number) => {
    const id = uid(), count = flow.nodes.filter(n => n.kind === kind).length + 1
    const base: FlowNode = { id, kind, x, y, name: `${KIND[kind].label} ${count}`, icon: KIND[kind].icon }
    if (kind === 'kaynak') Object.assign(base, { factorId: 'ng-m3', qtyMode: 'elle', quantity: 0, name: 'Doğal gaz' })
    if (kind === 'sayac') Object.assign(base, { tag: `SYC-${String(count).padStart(2, '0')}`, reading: null, readingMode: 'elle', unit: 'm³' })
    if (kind === 'hat') base.productIds = []
    setFlow(f => ({ ...f, nodes: [...f.nodes, base] }))
    setSel({ node: id })
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    const kind = e.dataTransfer.getData('application/yaprak') as NodeKind
    if (!KIND[kind]) return
    const p = rf.screenToFlowPosition({ x: e.clientX - 90, y: e.clientY - 28 })
    const edge = kind === 'sayac' && document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('.react-flow__edge')).find(Boolean)
    if (edge) insertMeter(edge.getAttribute('data-id')!, p); else addNode(kind, p.x, p.y)
  }
  const addCenter = (kind: NodeKind) => { const r = document.querySelector('.canvas')!.getBoundingClientRect(), k = flow.nodes.length % 5 * 24; const p = rf.screenToFlowPosition({ x: r.x + r.width / 2 - 90 + k, y: r.y + r.height / 2 - 28 + k }); addNode(kind, p.x, p.y) }
  const node = sel.node ? byId.get(sel.node) : undefined, edge = flow.edges.find(e => e.id === sel.edge)
  const sk = useMemo(() => flowSankey(flow, res), [flow, res])
  const lost = Object.values(res.lost).reduce((a, b) => a + b, 0)

  return <div className="editor">
    <header className="ed-head">
      <Button kind="ghost" onClick={() => go('akis')}>Akışlar</Button>
      <input className="title" aria-label="Akış adı" value={flow.name} onChange={e => setFlow(f => ({ ...f, name: e.target.value }))} />
      <select aria-label="Tesis" value={flow.siteId} onChange={e => setFlow(f => ({ ...f, siteId: e.target.value }))}>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <select aria-label="Yıl" value={flow.year} onChange={e => setFlow(f => ({ ...f, year: +e.target.value }))}>{Array.from({ length: 7 }, (_, i) => new Date().getFullYear() + 1 - i).map(y => <option key={y} value={y}>{y}</option>)}</select>
      <span className="grow" />
      <Segmented label="Görünüm" value={view} onChange={setView} options={[{ value: 'tuval', label: 'Tuval' }, { value: 'sankey', label: 'Sankey' }]} />
      <Button kind="ghost" aria-label="Akışı sil" icon={<Trash2 size={16} />} onClick={() => { update(x => ({ ...x, flows: x.flows.filter(f => f.id !== flow.id) }), 'Akış silindi'); go('akis') }} />
    </header>
    {view === 'tuval' && <aside className="palette" aria-label="Eklenecek adımlar">{(Object.keys(KIND) as NodeKind[]).map(k =>
      <button type="button" key={k} className={k} draggable onDragStart={e => { e.dataTransfer.setData('application/yaprak', k); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => addCenter(k)}><span className="fi"><Ico name={KIND[k].icon} /></span><span>{KIND[k].label}<small>{KIND[k].hint}</small></span></button>)}
      <p>Tuvale sürükleyin. Sağdaki noktadan tutup başka bir adıma bağlayın.</p></aside>}
    <div className={`canvas ${view}`} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }} onDrop={drop}>
      {view === 'sankey' ? <div className="skwrap"><Panel title="Kaynaktan üretim adımına" sub="t CO₂e"><Sankey {...sk} height={460} /></Panel></div> : <>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange} fitView fitViewOptions={{ padding: '5%', maxZoom: 1 }} minZoom={.2} maxZoom={2} deleteKeyCode={['Delete', 'Backspace']}
          onNodeClick={(_, n) => setSel({ node: n.id })} onEdgeClick={(_, e) => setSel({ edge: e.id })} onPaneClick={() => setSel({})}
          onNodeDragStop={(_, n, all) => { const m = new Map((all?.length ? all : [n]).map(x => [x.id, x.position])); setFlow(f => ({ ...f, nodes: f.nodes.map(o => m.has(o.id) ? { ...o, x: Math.round(m.get(o.id)!.x), y: Math.round(m.get(o.id)!.y) } : o) })) }}
          onConnect={c => connect(c.source, c.target)} onBeforeDelete={async d => { removeNodes(d.nodes.map(n => n.id), d.edges.map(e => e.id)); return false }}>
          <Background gap={22} size={1.4} color="#c3d6c9" /><Controls showInteractive={false} /></ReactFlow>
        {!flow.nodes.length && <div className="hintbox"><h2>Bir enerji kaynağı ile başlayın</h2><p>Soldan "Enerji kaynağı"nı buraya sürükleyin. Ardından sayaç ve üretim adımlarını ekleyip bağlayın.</p></div>}</>}
    </div>
    <aside className="inspect">
      {node ? <NodeForm key={node.id} flow={flow} node={node} res={res} patch={p => patch(node.id, p)} remove={() => removeNodes([node.id])} /> :
        edge ? <EdgeForm flow={flow} id={edge.id} res={res} meter={() => insertMeter(edge.id)} remove={() => removeNodes([], [edge.id])} /> :
          <Summary flow={flow} res={res} lost={lost} pick={id => setSel({ node: id })} />}
    </aside>
  </div>
}

function flowSankey(flow: Flow, res: FlowResult) {
  const byId = new Map(flow.nodes.map(n => [n.id, n]))
  const color = (id: string) => { const c = res.node[id], k = ([1, 2, 3] as const).filter(i => c[`s${i}`] > 0); return k.length === 1 ? SCOPE_COLOR[k[0]] : 'var(--muted)' }
  const nodes: SNode[] = flow.nodes.map(n => ({ id: n.id, label: n.name, color: n.kind === 'hat' ? 'var(--ink)' : color(n.id) }))
  const links: SLink[] = []
  for (const e of flow.edges) { const x = res.edge[e.id]; if (x && !isMaterial(e, byId)) for (const k of [1, 2, 3] as const) if (x.carry[`s${k}`] > 0) links.push({ source: e.from, target: e.to, value: x.carry[`s${k}`] / 1000, color: SCOPE_COLOR[k] }) }
  if (Object.keys(res.lost).length) { nodes.push({ id: '__lost', label: 'Dağıtılmayan', color: '#9aa8a0' }); for (const [id, v] of Object.entries(res.lost)) links.push({ source: id, target: '__lost', value: v / 1000, color: '#9aa8a0' }) }
  return { nodes, links }
}

function Summary({ flow, res, lost, pick }: { flow: Flow; res: FlowResult; lost: number; pick: (id: string) => void }) {
  const s = useApp(), prods = flowByProduct(flow, res, s.products)
  return <><h2>Özet</h2>
    <dl className="sum"><div><dt>Kaynakların toplamı</dt><dd>{exact(res.sourceTotal / 1000)} t CO₂e</dd></div><div><dt>Üretim adımlarına dağıtılan</dt><dd>{exact(res.allocated / 1000)} t CO₂e</dd></div>{lost > 0 && <div><dt>Dağıtılmayan</dt><dd>{exact(lost / 1000)} t CO₂e</dd></div>}</dl>
    <h3>Üretim adımları, t CO₂e</h3><Bars rows={flow.nodes.filter(n => n.kind === 'hat').map(n => ({ key: n.id, label: n.name, value: (res.node[n.id]?.total ?? 0) / 1000 })).sort((a, b) => b.value - a.value)} format={exact} />
    {!!Object.keys(prods).length && <><h3>Ürün başına üretim emisyonu</h3><ul className="plist">{Object.entries(prods).map(([id, v]) => { const p = s.products.find(x => x.id === id)!; return <li key={id}><button type="button" className="linkish" onClick={() => go('urun', id)}>{p.name}</button><b>{exact(v.total / (p.production[flow.year] || 1))} kg / {p.unit}</b></li> })}</ul></>}
    <h3>Kontrol</h3>{res.issues.length ? <Notes items={res.issues.map(i => ({ level: i.level, text: i.text, onClick: i.nodeId ? () => pick(i.nodeId!) : undefined }))} /> : <p className="muted">{flow.nodes.length ? 'Sorun bulunmadı.' : 'Tuval boş.'}</p>}</>
}

function EdgeForm({ flow, id, res, meter, remove }: { flow: Flow; id: string; res: FlowResult; meter: () => void; remove: () => void }) {
  const e = flow.edges.find(x => x.id === id)!, x = res.edge[id], name = (n: string) => flow.nodes.find(k => k.id === n)?.name
  const basis = { sayac: 'Sayaç okuması / giriş toplamı', kalan: 'Ölçülmeyen kısımdan pay', esit: 'Sayaç yok, eşit bölündü', tek: 'Tek çıkış, tamamı geçiyor' }
  return <><h2>{name(e.from)} → {name(e.to)}</h2>{x ? <dl className="sum"><div><dt>Pay</dt><dd>{pct(x.share, 2)}</dd></div><div><dt>Taşınan</dt><dd>{mass(x.carry.total)}</dd></div><div><dt>Dayanak</dt><dd>{basis[x.basis]}</dd></div></dl> : <p className="muted">Malzeme akışı. Ürünün işlem sırasını gösterir, emisyon taşımaz.</p>}
    <div className="stack">{x && <Button kind="primary" icon={<Gauge size={16} />} onClick={meter}>Bu hatta sayaç tak</Button>}<Button kind="danger" onClick={remove}>Bağlantıyı sil</Button></div></>
}

function NodeForm({ flow, node: n, res, patch, remove }: { flow: Flow; node: FlowNode; res: FlowResult; patch: (p: Partial<FlowNode>) => void; remove: () => void }) {
  const s = useApp(), factors = useFactors()
  const f = factors.get(n.factorId ?? ''), u = f && unitEmission(f, s.company.gwp), q = res.quantity[n.id] ?? 0
  const inEdge = flow.edges.find(e => e.to === n.id), share = inEdge && res.edge[inEdge.id], from = inEdge && flow.nodes.find(x => x.id === inEdge.from)
  const srcOptions = useFactorOptions(x => x.scope !== 3 && x.group !== 'Hareketli yanma')
  const icons = { kaynak: ['gaz', 'elektrik', 'yakit', 'biyo', 'buhar'], altyapi: ['sogutma', 'hava', 'buhar', 'isi', 'makine'], hat: ['firin', 'pres', 'robot', 'paket', 'makine', 'hat'], sayac: [] }[n.kind]
  const unitOpts = UNITS.filter(x => !['t.km', 'kg.km', 'yolcu.km', 'km', 'gece', 'adet', 'saat'].includes(x)).map(x => ({ value: x, label: x }))
  const tags = [...new Set(s.readings.map(r => r.tag))]
  const [add, setAdd] = useState<{ kind: MasterKind; rec: Rec } | null>(null)
  const meter = n.kind === 'sayac' ? s.meters.find(m => m.tag === n.tag) : undefined, asset = s.assets.find(a => a.id === n.assetId)
  const meters = s.meters.filter(m => m.siteId === flow.siteId || m === meter), assets = s.assets.filter(a => a === asset || a.siteId === flow.siteId && a.kind === n.kind)
  let calc: ReactNode = null
  if (n.kind === 'kaynak' && u && n.manualKg == null) calc = <>{exact(q)} {f.unit} × {rate(u.co2e)} = <b>{mass(q * u.co2e)}</b><small>{f.source}</small></>
  if (n.kind === 'sayac' && share && from) {
    const total = from.kind === 'kaynak' ? res.quantity[from.id] : from.kind === 'sayac' ? res.reading[from.id] : null
    calc = <>{total ? <>{exact(res.reading[n.id] ?? 0)} / {exact(total)} → {nf(share.share, 3)}<br /></> : <>Pay: {nf(share.share, 3)}<br /></>}{mass(res.node[from.id].total)} × {nf(share.share, 3)} = <b>{mass(share.carry.total)}</b></>
  }
  return <><h2>{KIND[n.kind].label}</h2>
    <div className="form one">
      {n.kind === 'sayac' && <><Select label="Sayaç" value={meter?.tag ?? ''} empty={n.tag ? `${n.tag}, ana veride yok` : 'Seçin'} options={meters.map(m => ({ value: m.tag, label: `${m.tag} ${m.name}` }))} onChange={tag => { const m = s.meters.find(x => x.tag === tag); if (m) patch({ tag, name: m.name, unit: m.unit }) }} />
        <button type="button" className="linkish" onClick={() => setAdd({ kind: 'sayac', rec: meter ? records(s, 'sayac').find(r => r.id === meter.id)! : { id: '', tag: n.tag ?? '', name: n.name, siteId: flow.siteId, medium: '', unit: n.unit ?? 'kWh' } })}>{meter ? 'Sayaç kaydını aç' : 'Bu sayacı ana veriye ekle'}</button></>}
      {(n.kind === 'hat' || n.kind === 'altyapi') && <><Select label="Ekipman" value={asset?.id ?? ''} empty="Ana veriye bağlı değil" options={assets.map(a => ({ value: a.id, label: `${a.code} ${a.name}` }))} onChange={v => { const a = s.assets.find(x => x.id === v); patch(a ? { assetId: a.id, name: a.name } : { assetId: undefined }) }} />
        <button type="button" className="linkish" onClick={() => setAdd({ kind: 'ekipman', rec: asset ? records(s, 'ekipman').find(r => r.id === asset.id)! : { id: '', code: '', name: n.name, siteId: flow.siteId, kind: n.kind } })}>{asset ? 'Ekipman kaydını aç' : 'Bu adımı ana veriye ekle'}</button></>}
      <Text label="Ad" value={n.name} disabled={!!asset} hint={asset && 'Ana veriden geliyor'} onChange={name => patch({ name })} />
      {!!icons.length && <div className="icons" role="group" aria-label="Simge">{icons.map(i => <button type="button" key={i} title={ICONS[i].label} aria-label={ICONS[i].label} aria-pressed={n.icon === i} onClick={() => patch({ icon: i })}><Ico name={i} /></button>)}</div>}
      {n.kind === 'kaynak' && <>
        <Select label="Yakıt ya da enerji" value={n.factorId ?? ''} onChange={v => choose(v, factorId => patch({ factorId, ...(n.quantity != null && { quantity: rebase(n.quantity, f?.unit, factors.get(factorId)?.unit) }) }), { scopes: [1, 2] })} options={srcOptions} empty="Seçin" />
        <Segmented label="Miktar kaynağı" value={n.qtyMode ?? 'elle'} onChange={qtyMode => patch({ qtyMode })} options={[{ value: 'elle', label: 'Elle gir' }, { value: 'faaliyet', label: 'Faaliyet verisinden' }]} />
        {n.qtyMode === 'faaliyet' ? <p className="muted">{s.sites.find(x => x.id === flow.siteId)?.name}, {flow.year}: {exact(q)} {f?.unit}</p> : <Num label="Tüketim" value={n.quantity} unit={f?.unit} onChange={v => patch({ quantity: v ?? 0 })} />}
        <Num label="Toplam emisyonu elle gir" nullable value={n.manualKg} unit="kg CO₂e" placeholder="Boşsa faktörle hesaplanır" onChange={manualKg => patch({ manualKg })} /></>}
      {n.kind === 'sayac' && <>
        <Segmented label="Okuma kaynağı" value={n.readingMode ?? 'elle'} onChange={readingMode => patch({ readingMode })} options={[{ value: 'elle', label: 'Elle gir' }, { value: 'okuma', label: 'MII / Excel okuması' }]} />
        <Text label="Sayaç etiketi" value={n.tag ?? ''} disabled={!!meter} onChange={tag => patch({ tag })} hint={n.readingMode === 'okuma' ? (tags.includes(n.tag ?? '') ? `${flow.year} okumalarının toplamı: ${exact(res.reading[n.id] ?? 0)}` : `Bu etiketle okuma yok.${tags.length ? ` Var olanlar: ${tags.slice(0, 5).join(', ')}` : ''}`) : undefined} />
        {n.readingMode !== 'okuma' && <Num label="Okuma" nullable value={n.reading} onChange={reading => patch({ reading })} />}
        {meter ? <p className="muted">Birim: {meter.unit}</p> : <Select label="Birim" value={n.unit ?? ''} onChange={unit => patch({ unit })} options={unitOpts} />}</>}
      {n.kind === 'altyapi' && <><Num label="Toplam çıktı" nullable value={n.outputTotal} onChange={outputTotal => patch({ outputTotal })} placeholder="İsteğe bağlı" hint="Çıkışların hepsinde sayaç yoksa girin; ölçülmeyen kısım sayaçsız dallara dağılır." /><Select label="Çıktı birimi" value={n.unit ?? ''} onChange={unit => patch({ unit })} options={unitOpts} empty="Seçin" /></>}
      {n.kind === 'hat' && <fieldset className="checks"><legend>Bu adımdan geçen ürünler</legend>{s.products.length ? s.products.map(p => <label key={p.id} className="check"><input type="checkbox" checked={n.productIds?.includes(p.id) ?? false} onChange={e => patch({ productIds: e.target.checked ? [...(n.productIds ?? []), p.id] : (n.productIds ?? []).filter(x => x !== p.id) })} />{p.name}</label>) : <p className="muted">Önce ürün ekleyin.</p>}<small>Emisyon, ürünlere {flow.year} üretim kütlesi oranında bölünür.</small></fieldset>}
    </div>
    {calc && <p className="calc">{calc}</p>}
    {n.kind === 'hat' && <p className="calc">Bu adımın payı <b>{mass(res.node[n.id].total)}</b></p>}
    <Notes items={res.issues.filter(i => i.nodeId === n.id)} />
    <Button kind="danger" onClick={remove}>Adımı sil</Button>
    {add && <RecordForm kind={add.kind} value={add.rec} onSaved={r => { if (add.kind === 'ekipman') patch(r.kind === n.kind ? { assetId: r.id, name: String(r.name) } : {}); else patch({ tag: String(r.tag), unit: String(r.unit), name: String(r.name) }) }} onClose={() => setAdd(null)} />}</>
}
