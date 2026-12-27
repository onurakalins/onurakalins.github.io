import { describe, expect, it } from 'vitest'
import { FACTORS } from '../src/data/factors'
import { finishedSample } from '../src/data/ornek'
import { baseTotals, computeRows, sumRows } from '../src/engine/calc'
import { diffState } from '../src/engine/gunluk'
import { byData, byIso, checklist, dataOf, isoKey, isoOf, limitOf, weightOf } from '../src/engine/iso'
import { CATEGORIES, reasonKey } from '../src/engine/kapsam'

const s = finishedSample('http://x'), F = new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f])), rows = computeRows(s, F, { year: 2026 }), t = sumRows(rows), iso = byIso(rows)
const used = [...new Map(rows.map(r => [r.factor.id, r.factor])).values()], check = (notes: Record<string, string>) => checklist({ iso, totals: t, notes, company: s.company, sites: 2, base: !!baseTotals(s, F), factors: used })
describe('ISO 14064-1 kategorileri', () => {
  it('her GHG Protokolü kategorisi tek bir ISO kategorisine gider', () => {
    expect(Object.fromEntries(CATEGORIES.map(c => [c.key, isoOf(c.key)]))).toEqual({ '1.sabit': 1, '1.hareketli': 1, '1.proses': 1, '1.kacak': 1, '1.diger': 1, '2.elektrik': 2, '2.isi': 2, '3.1': 4, '3.2': 4, '3.3': 4, '3.4': 3, '3.5': 4, '3.6': 3, '3.7': 3, '3.8': 4, '3.9': 3, '3.10': 5, '3.11': 5, '3.12': 5, '3.13': 5, '3.14': 5, '3.15': 5, '3.0': 6 })
  })
  it('toplam ve kayıt sayısı kapsamlara göre toplamla aynıdır', () => {
    expect(iso.reduce((a, i) => a + i.kg, 0)).toBeCloseTo(t.total, 6); expect(iso.reduce((a, i) => a + i.marketKg, 0)).toBeCloseTo(t.totalMarket, 6); expect(iso.reduce((a, i) => a + i.biogenicKg, 0)).toBeCloseTo(t.biogenic, 6); expect(iso.reduce((a, i) => a + i.count, 0)).toBe(rows.length)
    expect(iso.map(i => (i.kg / 1000).toFixed(2))).toEqual(['2011.42', '2830.21', '1347.40', '22164.46', '0.00', '0.00'])
  })
  it('kategorisi belirlenmemiş kayıt 6. kategoride görünür', () => {
    const r = rows.find(x => x.scope === 3)!, bare = { ...r, factor: { ...r.factor, id: 'yeni', s3cat: undefined } }
    expect(byIso([bare])[5].kg).toBeCloseTo(r.kg); expect(byIso([])).toHaveLength(6)
  })
  it('önemlilik önce seçimden, sonra eşikten gelir; kaydı olmayana eşik uygulanmaz', () => {
    const c = (k: string) => iso.flatMap(i => i.list).find(x => x.category.key === k)!, w = (k: string, n = {}) => weightOf(c(k), t.total, { [isoKey.limit]: '1', ...n })
    expect(weightOf(c('3.1'), t.total, {}).value).toBeNull(); expect(w('3.1')).toEqual({ value: 'Önemli', by: 'eşik' }); expect(w('3.6').value).toBe('Önemli değil'); expect(w('3.14').value).toBeNull()
    expect(w('3.6', { [isoKey.weight('3.6')]: 'Önemli' })).toEqual({ value: 'Önemli', by: 'seçim' }); expect(['1', '0,5', '2.5', '', 'x', '0', '101'].map(v => limitOf({ [isoKey.limit]: v }))).toEqual([1, .5, 2.5, null, null, null, null])
  })
  it('seçilmeyen veri türü tahmin edilmez, belirtilmedi olarak kalır', () => {
    const el = rows.find(r => r.scope === 2)!.factor.id, n = { [isoKey.data(el)]: 'Fatura ya da belge' }, d = byData(rows, n)
    expect(dataOf('yok', n)).toBeNull(); expect(d.map(x => x.kind)).toEqual(['Fatura ya da belge', 'Belirtilmedi']); expect(d.reduce((a, x) => a + x.kg, 0)).toBeCloseTo(t.total, 6)
  })
  it('içerik kontrolü eksikleri söyler, tamamlanınca biter', () => {
    const open = check({}).filter(i => !i.ok).map(i => i.title); expect(open).toContain('Önemlilik ölçütü ve değerlendirmesi'); expect(open).toContain('Doğrulama durumu'); expect(open).not.toContain('Temel yıl ve karşılaştırma')
    const n: Record<string, string> = { [isoKey.limit]: '1' }; for (const c of iso.flatMap(i => i.list)) if (!c.count) { n[reasonKey(c.category.key)] = 'Yok'; if (c.category.scope > 1) n[isoKey.weight(c.category.key)] = 'Önemli değil' }
    for (const f of used) n[isoKey.data(f.id)] = 'Ölçüm'; for (const k of ['sorumlu', 'giderim', 'temel yıl', 'belirsizlik', 'doğrulama'] as const) n[isoKey.text(k)] = 'Yazıldı'
    expect(check(n).filter(i => !i.ok).map(i => i.title)).toEqual([])
  })
  it('işlem günlüğünde anlaşılır adla durur', () => {
    const el = rows.find(r => r.scope === 2)!.factor, log = (notes: Record<string, string>) => diffState(s, { ...s, gri: { ...s.gri, notes } })[0]
    const l = log({ [isoKey.data(el.id)]: 'Ölçüm' }); expect(l.kind).toBe('ISO 14064-1 raporu'); expect(l.ch).toEqual([[`Not: veri türü, ${el.name}`, '', 'Ölçüm']])
    expect(log({ [isoKey.weight('3.6')]: 'Önemli' }).ch[0][0]).toBe('Not: önemlilik, kategori 3.6'); expect(log({ 'kategori 3.6': 'x' }).kind).toBe('GRI raporu'); expect(log({ 'kategori 3.6': 'x', [isoKey.limit]: '1' }).kind).toBe('GRI ve ISO raporları')
  })
})
