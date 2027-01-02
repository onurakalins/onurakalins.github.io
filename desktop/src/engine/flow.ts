import { loc } from './bicim'
import { unitEmission } from './calc'
import { convert } from './units'
import type { AppState, Factor, Flow, FlowEdge, FlowNode, GwpSet, Scope } from './types'

export interface Carry {
  /** kaynak düğüm id -> kg CO2e */
  bySource: Record<string, number>
  s1: number; s2: number; s3: number; total: number
  gj: number
}
export interface Issue { level: 'hata' | 'uyari'; nodeId?: string; text: string }
export interface FlowResult {
  /** düğümden geçen emisyon */
  node: Record<string, Carry>
  /** bağlantıda taşınan emisyon ve payı (malzeme bağlantılarında yok) */
  edge: Record<string, { carry: Carry; share: number; basis: 'sayac' | 'kalan' | 'esit' | 'tek' }>
  /** hiçbir hatta ulaşmayan emisyon: düğüm id -> kg */
  lost: Record<string, number>
  sourceTotal: number
  allocated: number
  issues: Issue[]
  /** kaynak düğüm miktarı */
  quantity: Record<string, number>
  reading: Record<string, number | null>
}

const zero = (): Carry => ({ bySource: {}, s1: 0, s2: 0, s3: 0, total: 0, gj: 0 })
const scale = (c: Carry, k: number): Carry => ({
  bySource: Object.fromEntries(Object.entries(c.bySource).map(([i, v]) => [i, v * k])),
  s1: c.s1 * k, s2: c.s2 * k, s3: c.s3 * k, total: c.total * k, gj: c.gj * k,
})
const addTo = (a: Carry, b: Carry) => {
  for (const [i, v] of Object.entries(b.bySource)) a.bySource[i] = (a.bySource[i] ?? 0) + v
  a.s1 += b.s1; a.s2 += b.s2; a.s3 += b.s3; a.total += b.total; a.gj += b.gj
}

/** Hat → hat bağlantısı malzeme akışıdır: ürünün işlem sırasını gösterir, emisyon taşımaz. */
export const isMaterial = (e: FlowEdge, byId: Map<string, FlowNode>) =>
  byId.get(e.from)?.kind === 'hat' && byId.get(e.to)?.kind === 'hat'

export function canConnect(flow: Flow, from: string, to: string): string | null {
  if (from === to) return 'Bir adım kendisine bağlanamaz.'
  const byId = new Map(flow.nodes.map(n => [n.id, n]))
  const a = byId.get(from), b = byId.get(to)
  if (!a || !b) return 'Adım bulunamadı.'
  if (flow.edges.some(e => e.from === from && e.to === to)) return 'Bu bağlantı zaten var.'
  if (b.kind === 'kaynak') return 'Enerji kaynağına giriş bağlanamaz.'
  if (a.kind === 'hat' && b.kind !== 'hat') return 'Üretim adımından yalnızca başka bir üretim adımına malzeme akışı çizilebilir.'
  if (b.kind === 'sayac' && flow.edges.some(e => e.to === to)) return 'Bir sayaç tek bir hattı ölçer. İkinci giriş için yeni sayaç ekleyin.'
  // döngü kontrolü
  const seen = new Set<string>(), stack = [to]
  while (stack.length) {
    const n = stack.pop()!
    if (n === from) return 'Bu bağlantı bir döngü oluşturur.'
    if (seen.has(n)) continue
    seen.add(n)
    for (const e of flow.edges) if (e.from === n) stack.push(e.to)
  }
  return null
}

export function readingOf(state: Pick<AppState, 'readings'>, flow: Flow, n: FlowNode): number | null {
  if (n.readingMode === 'okuma') {
    const rows = state.readings.filter(r => r.tag === n.tag && r.period.startsWith(String(flow.year)))
    return rows.length ? rows.reduce((s, r) => s + r.value, 0) : null
  }
  return n.reading ?? null
}

export function sourceQuantity(state: Pick<AppState, 'activities'>, flow: Flow, n: FlowNode): number {
  if (n.qtyMode === 'faaliyet')
    return state.activities.reduce((s, a) =>
      a.factorId === n.factorId && a.siteId === flow.siteId && a.period.startsWith(String(flow.year)) ? s + a.quantity : s, 0)
  return n.quantity ?? 0
}

/**
 * Sayaç paylarına göre dağıtım.
 * Dal payı = sayaç okuması / düğüm toplamı. Örnek: 400 m³ / 500 m³ = 0,8 → 1000 kg × 0,8 = 800 kg.
 * Toplam; kaynakta tüketim miktarı, sayaçta okuma, altyapıda girilen çıktı toplamı ya da
 * (tüm dallar sayaçlıysa) okumaların toplamıdır. Sayaçsız dallar ölçülmeyen kısmı eşit paylaşır.
 */
export function computeFlow(state: Pick<AppState, 'activities' | 'readings'>, flow: Flow, factors: Map<string, Factor>, gwp: GwpSet): FlowResult {
  const byId = new Map(flow.nodes.map(n => [n.id, n]))
  const issues: Issue[] = []
  const res: FlowResult = { node: {}, edge: {}, lost: {}, sourceTotal: 0, allocated: 0, issues, quantity: {}, reading: {} }
  const edges = flow.edges.filter(e => byId.has(e.from) && byId.has(e.to) && !isMaterial(e, byId))
  const out = new Map<string, FlowEdge[]>(), indeg = new Map<string, number>()
  for (const n of flow.nodes) { out.set(n.id, []); indeg.set(n.id, 0); res.node[n.id] = zero() }
  for (const e of edges) { out.get(e.from)!.push(e); indeg.set(e.to, indeg.get(e.to)! + 1) }

  for (const n of flow.nodes) {
    if (n.kind === 'sayac') res.reading[n.id] = readingOf(state, flow, n)
    if (n.kind !== 'kaynak') continue
    const f = n.factorId ? factors.get(n.factorId) : undefined
    const q = sourceQuantity(state, flow, n)
    res.quantity[n.id] = q
    if (!f && n.manualKg == null) { issues.push({ level: 'hata', nodeId: n.id, text: `${n.name}: emisyon faktörü seçilmedi.` }); continue }
    if (!q && n.manualKg == null) issues.push({ level: 'uyari', nodeId: n.id, text: `${n.name}: tüketim miktarı sıfır.` })
    const u = f ? unitEmission(f, gwp) : null
    const kg = n.manualKg ?? q * u!.co2e
    const scope: Scope = f?.scope ?? 1
    const c = res.node[n.id]
    c.bySource[n.id] = kg; c.total = kg; c.gj = u ? q * u.gj : 0
    if (scope === 1) c.s1 = kg; else if (scope === 2) c.s2 = kg; else c.s3 = kg
    res.sourceTotal += kg
  }

  const queue = flow.nodes.filter(n => indeg.get(n.id) === 0).map(n => n.id)
  let visited = 0
  while (queue.length) {
    const id = queue.shift()!
    visited++
    const n = byId.get(id)!
    const outs = out.get(id)!
    const c = res.node[id]
    if (n.kind === 'hat') res.allocated += c.total
    else if (outs.length === 0) {
      if (c.total) { res.lost[id] = c.total; issues.push({ level: 'uyari', nodeId: id, text: `${n.name}: çıkışı yok, taşıdığı emisyon hiçbir üretim adımına dağıtılmadı.` }) }
    } else {
      const { shares, lost } = split(n, outs, byId, res, factors, issues)
      if (lost > 1e-9 && c.total) res.lost[id] = c.total * lost
      outs.forEach((e, i) => {
        const carry = scale(c, shares[i].share)
        res.edge[e.id] = { carry, ...shares[i] }
        addTo(res.node[e.to], carry)
      })
    }
    for (const e of outs) { const d = indeg.get(e.to)! - 1; indeg.set(e.to, d); if (d === 0) queue.push(e.to) }
  }
  if (visited < flow.nodes.length) issues.push({ level: 'hata', text: 'Akışta döngü var; döngüdeki adımlar hesaplanamadı.' })
  for (const n of flow.nodes) {
    if (n.kind === 'hat' && !n.productIds?.length && res.node[n.id].total)
      issues.push({ level: 'uyari', nodeId: n.id, text: `${n.name}: ürün atanmadı, emisyonu ürünlere yansımıyor.` })
  }
  return res
}

type Share = { share: number; basis: 'sayac' | 'kalan' | 'esit' | 'tek' }

function split(n: FlowNode, outs: FlowEdge[], byId: Map<string, FlowNode>, res: FlowResult, factors: Map<string, Factor>, issues: Issue[]): { shares: Share[]; lost: number } {
  const unit = n.kind === 'kaynak' ? factors.get(n.factorId ?? '')?.unit ?? n.unit : n.unit
  let total: number | null = n.kind === 'kaynak' ? res.quantity[n.id] || null
    : n.kind === 'sayac' ? res.reading[n.id] : n.outputTotal ?? null

  const targets = outs.map(e => byId.get(e.to)!)
  const raw = targets.map(t => t.kind === 'sayac' ? { metered: true, v: res.reading[t.id], unit: t.unit } : { metered: false, v: null, unit: undefined })
  targets.forEach((t, i) => {
    if (raw[i].metered && raw[i].v == null) issues.push({ level: 'hata', nodeId: t.id, text: `${t.name}: sayaç okuması yok. Dağılım bu dal ölçülmemiş gibi hesaplandı.` })
    if ((raw[i].v ?? 0) < 0) { issues.push({ level: 'hata', nodeId: t.id, text: `${t.name}: okuma negatif olamaz.` }); raw[i].v = null }
  })

  // Tek ve sayaçsız çıkış: tamamı geçer
  if (outs.length === 1 && raw[0].v == null) return { shares: [{ share: 1, basis: 'tek' }], lost: 0 }

  const measured = raw.filter(r => r.v != null)
  const units = new Set(measured.map(r => r.unit ?? ''))
  // Okumaları düğüm birimine çevir; çevrilemiyorsa yalnızca kendi aralarında oranla
  let values = raw.map(r => r.v)
  if (total != null && unit) {
    const conv = raw.map(r => r.v == null ? null : convert(r.v, r.unit ?? unit, unit))
    if (conv.every((v, i) => raw[i].v == null || v != null)) values = conv as (number | null)[]
    else {
      total = null
      if (n.kind === 'kaynak') issues.push({ level: 'uyari', nodeId: n.id, text: `${n.name}: sayaç birimleri (${[...units].join(', ')}) ${unit} birimine çevrilemiyor; kaynak toplamıyla karşılaştırılamadı.` })
    }
  }
  if (total == null && units.size > 1) {
    const ref = measured[0].unit ?? ''
    const conv = raw.map(r => r.v == null ? null : convert(r.v, r.unit ?? ref, ref))
    if (conv.every((v, i) => raw[i].v == null || v != null)) values = conv as (number | null)[]
    else issues.push({ level: 'hata', nodeId: n.id, text: `${n.name}: çıkış sayaçları farklı birimlerde (${[...units].join(', ')}); pay hesaplanamaz.` })
  }

  const sum = values.reduce<number>((s, v) => s + (v ?? 0), 0)
  const unmetered = values.filter(v => v == null).length

  if (measured.length === 0) {
    if (outs.length > 1) issues.push({ level: 'uyari', nodeId: n.id, text: `${n.name}: çıkışlarda sayaç yok, emisyon ${outs.length} dala eşit bölündü.` })
    return { shares: outs.map(() => ({ share: 1 / outs.length, basis: 'esit' })), lost: 0 }
  }
  if (total == null) {
    if (unmetered) issues.push({ level: 'hata', nodeId: n.id, text: `${n.name}: bazı çıkışlar sayaçsız. Ölçülmeyen payı bulmak için çıktı toplamını girin; şimdilik sayaçsız dallara 0 yazıldı.` })
    if (sum === 0) { issues.push({ level: 'hata', nodeId: n.id, text: `${n.name}: sayaç okumalarının toplamı sıfır.` }); return { shares: values.map(() => ({ share: 0, basis: 'sayac' })), lost: 1 } }
    return { shares: values.map(v => ({ share: (v ?? 0) / sum, basis: v == null ? 'kalan' : 'sayac' })), lost: 0 }
  }
  if (sum > total * 1.000001) {
    issues.push({ level: 'uyari', nodeId: n.id, text: `${n.name}: sayaçların toplamı (${fmt(sum)}) giriş miktarını (${fmt(total)}) aşıyor. Paylar okumaların toplamına göre alındı.` })
    return { shares: values.map(v => ({ share: (v ?? 0) / sum, basis: v == null ? 'kalan' : 'sayac' })), lost: 0 }
  }
  const rest = Math.max(0, 1 - sum / total)
  if (unmetered) return { shares: values.map(v => v == null ? { share: rest / unmetered, basis: 'kalan' } : { share: v / total!, basis: 'sayac' }), lost: 0 }
  if (rest > 1e-6) issues.push({ level: 'uyari', nodeId: n.id, text: `${n.name}: giriş miktarının %${fmt(rest * 100)} kadarı hiçbir sayaçta görünmüyor; bu pay dağıtılmadı.` })
  return { shares: values.map(v => ({ share: v! / total!, basis: 'sayac' })), lost: rest > 1e-6 ? rest : 0 }
}
const fmt = (n: number) => n.toLocaleString(loc(), { maximumFractionDigits: 2 })

export interface ProductShare { s1: number; s2: number; s3: number; total: number; gj: number; steps: { nodeId: string; name: string; kg: number }[] }

/** Hat emisyonunu, hattan geçen ürünlere üretim kütlesiyle böler. Sonuç dönem toplamıdır (kg). */
export function flowByProduct(flow: Flow, res: FlowResult, products: { id: string; massKg: number; production: Record<string, number> }[]): Record<string, ProductShare> {
  const out: Record<string, ProductShare> = {}
  for (const n of flow.nodes) {
    if (n.kind !== 'hat') continue
    const c = res.node[n.id]
    const ps = (n.productIds ?? []).map(id => products.find(p => p.id === id)).filter(p => !!p)
    const weights = ps.map(p => (p.production[flow.year] ?? 0) * (p.massKg || 1))
    const sum = weights.reduce((a, b) => a + b, 0)
    if (!sum) continue
    ps.forEach((p, i) => {
      const k = weights[i] / sum
      const o = (out[p.id] ??= { s1: 0, s2: 0, s3: 0, total: 0, gj: 0, steps: [] })
      o.s1 += c.s1 * k; o.s2 += c.s2 * k; o.s3 += c.s3 * k; o.total += c.total * k; o.gj += c.gj * k
      o.steps.push({ nodeId: n.id, name: n.name, kg: c.total * k })
    })
  }
  return out
}
