import { S3_CATEGORIES, type Row } from './calc'
import { fold } from './importer'
import type { Factor, Scope } from './types'

/** GHG Protokolü'ndeki sıra: kapsam, bölüm, kategori. Anahtarlar kayıt listesindeki süzgeçte de kullanılır. */
export interface Category { key: string; scope: Scope; name: string; hint: string; side?: 'Yukarı akış' | 'Aşağı akış' }

const S1: [string, string, string, string][] = [
  ['1.sabit', 'Sabit yanma', 'Kazan, fırın ve jeneratörde yakılan yakıt', 'Sabit yanma'],
  ['1.hareketli', 'Hareketli yanma', 'Şirket araçları ve forkliftlerin yakıtı', 'Hareketli yanma'],
  ['1.proses', 'Proses emisyonları', 'Üretimdeki kimyasal ya da fiziksel dönüşüm', 'Proses'],
  ['1.kacak', 'Kaçak (fugitif) emisyonlar', 'Soğutucu gaz ve şalt gazı kaçakları', 'Kaçak gazlar'],
]
const S3_HINT: Record<number, string> = {
  1: 'Hammadde, ambalaj, kimyasal, su', 2: 'Makine, bina, araç alımı', 3: 'Yakıt ve elektriğin size ulaşana kadarki emisyonu', 4: 'Tedarikçiden fabrikaya, tesisler arası ve navlununu sizin ödediğiniz sevkiyat', 5: 'Bertaraf edilen ve geri kazanılan atık',
  6: 'Uçak, tren, taksi, konaklama', 7: 'Personel servisi ve özel araç', 8: 'Kiraladığınız bina ve araçlar', 9: 'Navlununu müşterinin ödediği sevkiyat', 10: 'Yarı mamulün müşteride işlenmesi',
  11: 'Enerji tüketen ürünün kullanım ömrü', 12: 'Ürünün geri dönüşümü ya da depolanması', 13: 'Kiraya verdiğiniz bina ve araçlar', 14: 'Franchise işletmelerin emisyonu', 15: 'Ortaklık ve yatırımların emisyonu',
}
export const SCOPE_TITLE = { 1: 'Doğrudan emisyonlar', 2: 'Satın alınan enerjiden dolaylı emisyonlar', 3: 'Değer zincirindeki diğer dolaylı emisyonlar' } as const
export const SIDES = ['Yukarı akış', 'Aşağı akış'] as const
/** Kategorisi belirlenmemiş kayıtlar aşağı akışın sonunda durur */
export const onSide = (c: CategorySum, side: typeof SIDES[number]) => c.category.side === side || !c.category.side && side === 'Aşağı akış'
export const CATEGORIES: Category[] = [
  ...S1.map(([key, name, hint]) => ({ key, scope: 1 as const, name, hint })),
  { key: '1.diger', scope: 1, name: 'Türü belirlenmemiş', hint: 'Emisyon faktörünü açıp türünü seçin' },
  { key: '2.elektrik', scope: 2, name: 'Satın alınan elektrik', hint: 'Şebekeden ya da sözleşmeyle alınan elektrik' },
  { key: '2.isi', scope: 2, name: 'Satın alınan ısı, buhar ve soğutma', hint: 'Dışarıdan alınan buhar, sıcak su, soğutma' },
  ...Object.entries(S3_CATEGORIES).map(([n, name]) => ({ key: `3.${n}`, scope: 3 as const, name: `${n}. ${name}`, hint: S3_HINT[+n], side: +n <= 8 ? 'Yukarı akış' as const : 'Aşağı akış' as const })),
  { key: '3.0', scope: 3, name: 'Kategorisi belirlenmemiş', hint: 'Emisyon faktörünü açıp kategorisini seçin' },
]
/** Kapsam 1 türü faktörün grubunda durur; formda seçilen tür bu gruba yazılır */
export const S1_GROUPS = S1.map(([key, label, , group]) => ({ key, label, group }))

const MOBILE = /hareketli|\barac|\btasit|filo|forklift|mobile|vehicle|fleet/, FUGITIVE = /kacak|kacag|sogutucu|fugitive|refrigerant/, PROCESS = /proses|process/, STATIONARY = /sabit|stationary|yakit|fuel/
const cache = new WeakMap<Factor, string>()
/** Faktörün GHG Protokolü kategorisi. Önce grubun adı, sonra hesap türü, en son faktörün adı okunur. */
export function categoryOf(f: Factor): string {
  let k = cache.get(f)
  if (!k) cache.set(f, k = find(f))
  return k
}
function find(f: Factor): string {
  if (f.scope === 2) return f.energy === 'heat' ? '2.isi' : '2.elektrik'
  if (f.scope === 3) return S3_CATEGORIES[f.s3cat ?? 0] ? `3.${f.s3cat}` : '3.0'
  const g = fold(f.group), n = fold(f.name)
  if (FUGITIVE.test(g)) return '1.kacak'
  if (MOBILE.test(g)) return '1.hareketli'
  if (PROCESS.test(g)) return '1.proses'
  if (f.basis.kind === 'gas' || FUGITIVE.test(n)) return '1.kacak'
  if (MOBILE.test(n)) return '1.hareketli'
  if (f.basis.kind === 'fuel' || f.energy === 'fuel' || STATIONARY.test(g)) return '1.sabit'
  return PROCESS.test(n) ? '1.proses' : '1.diger'
}

/** share: konsolidasyon payı, 0-1. kg = miktar × birim değer × pay */
export interface Line { factor: Factor; count: number; quantity: number; unitKg: number; share: number; kg: number; marketKg: number }
export interface CategorySum { category: Category; count: number; kg: number; marketKg: number; lines: Line[] }
/** Bütün kategoriler, kaydı olmayanlar da: eksik kalan yer görünsün. Belirlenmemişler yalnızca kayıt varsa gelir. */
export function byCategory(rows: Row[]): CategorySum[] {
  const m = new Map(CATEGORIES.map(category => [category.key, { category, count: 0, kg: 0, marketKg: 0, lines: new Map<string, Line>() }]))
  for (const r of rows) {
    const c = m.get(categoryOf(r.factor))!
    let l = c.lines.get(r.factor.id)
    if (!l) c.lines.set(r.factor.id, l = { factor: r.factor, count: 0, quantity: 0, unitKg: r.unitKg, share: 1, kg: 0, marketKg: 0 })
    for (const o of [c, l]) { o.count++; o.kg += r.kg; o.marketKg += r.marketKg }
    l.quantity += r.activity.quantity
  }
  return [...m.values()].filter(c => c.count || !/^(1\.diger|3\.0)$/.test(c.category.key)).map(c => ({ ...c, lines: [...c.lines.values()].map(l => ({ ...l, share: l.quantity * l.unitKg ? l.kg / (l.quantity * l.unitKg) : 1 })).sort((a, b) => b.kg - a.kg) }))
}

/** Kaydı olmayan kategorinin gerekçesi GRI açıklamalarıyla aynı yerde, bu anahtarla durur */
export const reasonKey = (category: string) => `kategori ${category}`
/** Excel'e giden kapsam özeti; empty verilirse kaydı olmayan kategoriler gerekçeleriyle yazılır */
export const categorySheet = (rows: Row[], empty: boolean, notes: Record<string, string> = {}) => ({ name: 'Kapsam özeti', head: ['Kapsam', 'Bölüm', 'Kategori', 'Kaynak', 'Kayıt', 'Miktar', 'Birim', 'Birim değer, kg CO2e', 't CO2e', 'Piyasa bazlı t CO2e', ...(empty ? ['Gerekçe'] : [])],
  rows: byCategory(rows).flatMap(({ category: c, count, lines }) => { const h = [c.scope, c.side ?? '', c.name]; return count ? lines.map(l => [...h, l.factor.name, l.count, l.quantity, l.factor.unit, l.unitKg, l.kg / 1000, l.marketKg / 1000]) : empty ? [[...h, 'Kayıt yok', 0, '', '', '', '', '', notes[reasonKey(c.key)]?.trim() ?? '']] : [] }) })
