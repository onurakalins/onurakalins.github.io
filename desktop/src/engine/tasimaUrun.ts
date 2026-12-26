import { materialRate } from './master'
import { freightCalculator } from './tasima'
import { supplierFactor } from './tedarikci'
import { convert, normUnit } from './units'
import type { AppState, Factor, Material, Product } from './types'

/** Bir malzemenin ya da ürünün bir yıldaki sevkiyatları. kg: kendi araçlar dahil, ortaklık payı uygulanmadan */
export interface Haul { count: number; tons: number; kg: number; /** Mesafesi, aracı ya da ağırlığı eksik olduğu için katılmayan sevkiyat */ missing: number }
export interface HaulLine extends Haul { name: string; /** Bir ürün birimine düşen ağırlık, t */ perUnit: number }
/** Ürünün bir aşamasında gerçek sevkiyatların payı */
export interface Hauled {
  lines: HaulLine[]
  /** Reçetedeki taşıma satırlarının geçerli kalan payı, 0..1. 0: satırların yerini sevkiyatlar aldı */
  keep: number
}

interface Index { factors: Map<string, Factor>; by: Map<string, Haul>; loose: Map<string, { gelen: number; giden: number }> }
const cache = new WeakMap<AppState, Index>()
const blank = (): Haul => ({ count: 0, tons: 0, kg: 0, missing: 0 })
function indexOf(s: AppState, factors: Map<string, Factor>): Index {
  const old = cache.get(s); if (old?.factors === factors) return old
  const calc = freightCalculator(s, factors, true), by: Index['by'] = new Map(), loose: Index['loose'] = new Map(), mats = new Map(s.materials.map(m => [m.id, m])), prods = new Set(s.products.map(p => p.id))
  for (const x of s.shipments) {
    const year = x.date.slice(0, 4), inbound = x.direction === 'gelen', m = x.materialId ? mats.get(x.materialId) : undefined
    // Gelen yük malzemeye, giden yük ürüne yazılır; tesisler arası yük neyi taşıyorsa ona eklenir
    const id = m && x.direction !== 'giden' ? `m:${m.id}` : x.productId && prods.has(x.productId) && !inbound ? `u:${x.productId}` : ''
    if (!id) { if (x.direction !== 'tesisler') { const o = loose.get(year) ?? { gelen: 0, giden: 0 }; o[x.direction]++; loose.set(year, o) } continue }
    const key = `${year}|${id}`; let h = by.get(key); if (!h) by.set(key, h = blank())
    const r = calc(x)
    if (r.error || !(x.tons > 0)) { h.missing++; continue }
    const partner = x.partnerId ?? m?.partnerId, delivered = inbound && m && partner && supplierFactor(factors, m.id, partner, x.date.slice(0, 7))?.supplier!.transport
    h.count++; if (!delivered) h.kg += r.kg + r.ownKg
    // Tesisler arası yük aynı tonun ikinci yoludur, tonu yeniden sayılmaz
    if (x.direction !== 'tesisler') h.tons += x.tons
  }
  const made = { factors, by, loose }; cache.set(s, made); return made
}
/** Malzemesi ya da ürünü yazmadığı için ürünlere dağıtılamayan sevkiyatlar */
export const looseHauls = (s: AppState, factors: Map<string, Factor>, year: number) => indexOf(s, factors).loose.get(String(year)) ?? { gelen: 0, giden: 0 }

export const isFreightFactor = (f: Factor) => f.s3cat === 4 || f.s3cat === 9 || ['t.km', 'kg.km'].includes(normUnit(f.unit) ?? '')
/** Malzeme miktarının ağırlığı, t. Birimi ağırlık değilse emisyon faktörünün biriminden bulunur; bulunamazsa null */
function tonsOf(m: Material | undefined, qty: number, factor: Factor | undefined): number | null {
  if (!m) return factor ? convert(qty, factor.unit, 't') : null
  const f = factor, rate = f && materialRate(m, f)
  return convert(qty, m.unit, 't') ?? (f && rate != null ? convert(qty * rate, f.unit, 't') : null)
}

/** Bir birim ürüne düşen gelen malzeme taşıması. Sevkiyatı olmayan malzemenin ağırlık payı kadar reçete geçerli kalır. */
export function inboundOf(s: AppState, factors: Map<string, Factor>, p: Product, year: number, warnings: string[]): Hauled {
  const { by } = indexOf(s, factors), lines: HaulLine[] = []; let all = 0, covered = 0
  for (const l of p.lines) {
    if (l.stage !== 'hammadde' || !(l.qty > 0)) continue
    const m = l.materialId ? s.materials.find(x => x.id === l.materialId) : undefined, h = m && by.get(`${year}|m:${m.id}`), t = tonsOf(m, l.qty, factors.get(m ? m.factorId : l.factorId))
    if (t != null) all += t
    if (h?.missing) warnings.push(`${m!.name}: ${h.missing} gelen sevkiyatta mesafe, araç ya da ağırlık eksik; ürün hesabına katılmadı.`)
    if (!h || !(h.tons > 0)) continue
    if (t == null) { warnings.push(`${m!.name}: birimi (${m!.unit}) ağırlığa çevrilemediği için gelen sevkiyatları ürüne dağıtılamadı.`); continue }
    covered += t; lines.push({ ...h, name: m!.name, perUnit: t })
  }
  return { lines, keep: lines.length ? Math.max(0, 1 - covered / all) : 1 }
}
/** Bir birim ürünün müşteriye taşınması */
export function outboundOf(s: AppState, factors: Map<string, Factor>, p: Product, year: number, warnings: string[]): Hauled {
  const h = indexOf(s, factors).by.get(`${year}|u:${p.id}`)
  if (h?.missing) warnings.push(`${h.missing} giden sevkiyatta mesafe, araç ya da ağırlık eksik; ürün hesabına katılmadı.`)
  if (!h || !(h.tons > 0)) return { lines: [], keep: 1 }
  if (!(p.massKg > 0)) { warnings.push('Birim kütlesi girilmedi; giden sevkiyatlar ürüne dağıtılamadı.'); return { lines: [], keep: 1 } }
  return { lines: [{ ...h, name: 'Müşteriye giden sevkiyatlar', perUnit: p.massKg / 1000 }], keep: 0 }
}
