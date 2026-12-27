import type { Row, Totals } from './calc'
import { byCategory, reasonKey, type CategorySum } from './kapsam'
import type { Factor } from './types'

/** ISO 14064-1:2018'in altı kategorisi. Aynı kayıtlar GHG Protokolü kategorisi üzerinden buraya dizilir, toplam değişmez. */
export const ISO_CATEGORIES = [
  { no: 1, name: 'Doğrudan emisyonlar', hint: 'Kendi tesisinizde ve araçlarınızda çıkan', ghg: 'Kapsam 1' },
  { no: 2, name: 'Satın alınan enerjiden dolaylı emisyonlar', hint: 'Elektrik, ısı, buhar ve soğutma', ghg: 'Kapsam 2' },
  { no: 3, name: 'Taşımadan dolaylı emisyonlar', hint: 'Yük taşıması, iş seyahati, personel ulaşımı', ghg: 'Kapsam 3.4, 3.6, 3.7, 3.9' },
  { no: 4, name: 'Kullanılan ürün ve hizmetlerden dolaylı emisyonlar', hint: 'Hammadde, makine, yakıtın üretimi, atık', ghg: 'Kapsam 3.1, 3.2, 3.3, 3.5, 3.8' },
  { no: 5, name: 'Satılan ürünlerin kullanımından dolaylı emisyonlar', hint: 'İşleme, kullanım, ömür sonu, yatırımlar', ghg: 'Kapsam 3.10 – 3.15' },
  { no: 6, name: 'Diğer dolaylı emisyonlar', hint: 'Yukarıdakilere girmeyen', ghg: 'Karşılığı yok' },
] as const
export type IsoNo = typeof ISO_CATEGORIES[number]['no']

const S3: Record<string, IsoNo> = { 4: 3, 6: 3, 7: 3, 9: 3, 1: 4, 2: 4, 3: 4, 5: 4, 8: 4, 10: 5, 11: 5, 12: 5, 13: 5, 14: 5, 15: 5 }
/** GHG Protokolü kategorisinin ISO karşılığı. Kategorisi belirlenmemiş Kapsam 3 kaydı 6'ya düşer */
export const isoOf = (key: string): IsoNo => key.startsWith('1.') ? 1 : key.startsWith('2.') ? 2 : S3[key.slice(2)] ?? 6
/** Raporda yazan GHG Protokolü karşılığı */
export const ghgOf = (key: string) => { const [scope, cat] = key.split('.'); return scope !== '3' ? `Kapsam ${scope}` : cat === '0' ? 'Kapsam 3' : `Kapsam 3.${cat}` }
/** Tabloda kapsam 3 numarası ayrı sütunda durur */
export const plainName = (c: CategorySum) => c.category.scope === 3 ? c.category.name.replace(/^\d+\. /, '') : c.category.name

export interface IsoSum { no: IsoNo; name: string; hint: string; ghg: string; count: number; kg: number; marketKg: number; biogenicKg: number; list: CategorySum[] }
export function byIso(rows: Row[]): IsoSum[] {
  const cats = byCategory(rows), bio = [0, 0, 0, 0, 0, 0, 0], key = new Map<Factor, IsoNo>()
  for (const c of cats) for (const l of c.lines) key.set(l.factor, isoOf(c.category.key))
  for (const r of rows) bio[key.get(r.factor) ?? isoOf(r.scope === 3 ? `3.${r.factor.s3cat ?? 0}` : `${r.scope}.`)] += r.biogenicKg
  return ISO_CATEGORIES.map(i => { const list = cats.filter(c => isoOf(c.category.key) === i.no), sum = (k: 'count' | 'kg' | 'marketKg') => list.reduce((a, c) => a + c[k], 0); return { ...i, count: sum('count'), kg: sum('kg'), marketKg: sum('marketKg'), biogenicKg: bio[i.no], list } })
}

/** ISO'ya özgü seçim ve metinler rapor açıklamalarıyla aynı yerde, bu anahtarlarla durur */
export const isoKey = { limit: 'iso eşik', weight: (category: string) => `iso önem ${category}`, data: (factorId: string) => `iso veri ${factorId}`, text: (id: IsoText) => `iso ${id}` }
export type IsoText = 'sorumlu' | 'ölçüt' | 'giderim' | 'temel yıl' | 'belirsizlik' | 'doğrulama'
export type Notes = Record<string, string>

export const WEIGHTS = ['Önemli', 'Önemli değil'] as const
export const limitOf = (n: Notes): number | null => { const t = n[isoKey.limit]?.trim().replace(',', '.'), v = Number(t); return t && Number.isFinite(v) && v > 0 && v <= 100 ? v : null }
/** Dolaylı kategorinin önemliliği: önce kullanıcının seçimi, yoksa toplam içindeki payın eşikle karşılaştırması. Kaydı olmayanın payı bilinmez, eşik ona uygulanmaz. */
export function weightOf(c: CategorySum, total: number, n: Notes): { value: typeof WEIGHTS[number] | null; by: 'seçim' | 'eşik' | null } {
  const own = WEIGHTS.find(x => x === n[isoKey.weight(c.category.key)]), limit = limitOf(n)
  if (own) return { value: own, by: 'seçim' }
  return limit == null || !c.count || !total ? { value: null, by: null } : { value: c.kg / total * 100 >= limit ? 'Önemli' : 'Önemli değil', by: 'eşik' }
}

/** Miktarın nereden geldiği. Kullanıcı seçer; seçmediyse belirtilmemiş sayılır, program tahmin etmez. */
export const DATA_KINDS = ['Ölçüm', 'Fatura ya da belge', 'Hesaplama', 'Tahmin'] as const
export const dataOf = (factorId: string, n: Notes) => DATA_KINDS.find(x => x === n[isoKey.data(factorId)]) ?? null
/** Emisyonun ne kadarı hangi tür miktar verisine dayanıyor, kg */
export function byData(rows: Row[], n: Notes): { kind: string; kg: number }[] {
  const m = new Map<string, number>(DATA_KINDS.map(k => [k, 0])), none = 'Belirtilmedi'
  for (const r of rows) { const k = dataOf(r.factor.id, n) ?? none; m.set(k, (m.get(k) ?? 0) + r.kg) }
  return [...m].map(([kind, kg]) => ({ kind, kg })).filter(x => x.kg)
}

export type ItemState = 'tam' | 'eksik'
export interface Item { title: string; where: number; ok: boolean; need: string }
/** Raporda bulunması beklenen bilgiler. Standardın metni değildir, neyin eksik kaldığını gösterir. */
export function checklist(o: { iso: IsoSum[]; totals: Totals; notes: Notes; company: { name: string; sector: string }; sites: number; base: boolean; factors: Factor[] }): Item[] {
  const { iso, totals: t, notes: n } = o, has = (id: IsoText) => !!n[isoKey.text(id)]?.trim(), indirect = iso.slice(1).flatMap(i => i.list), all = iso.flatMap(i => i.list)
  const open = indirect.filter(c => !weightOf(c, t.total, n).value).length, bare = all.filter(c => !c.count && !n[reasonKey(c.category.key)]?.trim()).length, unset = o.factors.filter(f => !dataOf(f.id, n)).length, weak = o.factors.filter(f => f.verification === 'ikincil').length
  return [
    { title: 'Kuruluşun tanımı', where: 2, ok: !!(o.company.name && o.company.sector), need: 'Kuruluş ayarlarında ad ve sektör' },
    { title: 'Rapordan sorumlu kişi', where: 2, ok: has('sorumlu'), need: 'Sorumlu kişinin adı' },
    { title: 'Raporlama dönemi', where: 2, ok: true, need: '' },
    { title: 'Kuruluş sınırı ve konsolidasyon yaklaşımı', where: 2, ok: o.sites > 0, need: 'Tesis kaydı' },
    { title: 'Önemlilik ölçütü ve değerlendirmesi', where: 3, ok: !open && (limitOf(n) != null || has('ölçüt')), need: limitOf(n) == null && !has('ölçüt') ? 'Önemlilik eşiği ya da ölçütü' : `${open} dolaylı kategori için seçim` },
    { title: 'Doğrudan emisyonların gazlara göre dağılımı', where: 4, ok: t.s1 > 0 && !t.gases1.CO2e, need: t.s1 > 0 ? 'Gaz ayrımı olan faktör' : 'Doğrudan emisyon kaydı' },
    { title: 'Biyojenik CO₂ ayrı gösterimi', where: 4, ok: true, need: '' },
    { title: 'Dolaylı emisyonların kategorilere göre toplamı', where: 4, ok: indirect.some(c => c.count), need: 'Dolaylı emisyon kaydı' },
    { title: 'Hesaba katılmayan kaynakların gerekçesi', where: 4, ok: !bare, need: `${bare} kategori için gerekçe` },
    { title: 'Giderimler', where: 7, ok: has('giderim'), need: 'Giderim olup olmadığı' },
    { title: 'Temel yıl ve karşılaştırma', where: 5, ok: o.base, need: 'Temel yıl verisi' },
    { title: 'Temel yılda yapılan değişiklikler', where: 7, ok: has('temel yıl'), need: 'Değişiklik olup olmadığı' },
    { title: 'Hesap yöntemi ve küresel ısınma potansiyeli', where: 8, ok: true, need: '' },
    { title: 'Emisyon faktörlerinin kaynağı', where: 8, ok: !weak, need: `${weak} faktörün resmi belgeyle karşılaştırılması` },
    { title: 'Veri türleri', where: 6, ok: !!o.factors.length && !unset, need: o.factors.length ? `${unset} kaynak için veri türü` : 'Emisyon kaydı' },
    { title: 'Belirsizlik değerlendirmesi', where: 7, ok: has('belirsizlik'), need: 'Belirsizlik açıklaması' },
    { title: 'Doğrulama durumu', where: 7, ok: has('doğrulama'), need: 'Doğrulama yapılıp yapılmadığı' },
  ]
}
