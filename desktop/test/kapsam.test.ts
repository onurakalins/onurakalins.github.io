import { describe, expect, it } from 'vitest'
import { computeRows, sumRows } from '../src/engine/calc'
import { exact, unitValue } from '../src/engine/bicim'
import { byCategory, CATEGORIES, categoryOf, categorySheet, onSide, reasonKey, SIDES } from '../src/engine/kapsam'
import type { Factor } from '../src/engine/types'
import { FACTORS } from '../src/data/factors'
import { finishedSample } from '../src/data/ornek'

const f = (x: Partial<Factor>): Factor => ({ id: 'x', name: 'X', group: 'Kuruluşa özel', scope: 1, unit: 'kg', basis: { kind: 'direct', co2e: 1 }, source: 's', year: 2026, verification: 'kullanici', ...x })
const lib = (id: string) => categoryOf(FACTORS.find(x => x.id === id)!)

describe('GHG Protokolü kategorileri', () => {
  it('kütüphanedeki her faktörün kategorisi bellidir', () => {
    const keys = new Set(CATEGORIES.map(c => c.key))
    for (const x of FACTORS) { expect(keys.has(categoryOf(x)), x.id).toBe(true); expect(['1.diger', '3.0'], x.id).not.toContain(categoryOf(x)) }
    expect(['ng-m3', 'diesel-l', 'diesel-car', 'limestone', 'cf4', 'r134a', 'sf6', 'el-dist', 'steam', 'm-pp', 'f-hgv-down'].map(lib)).toEqual(['1.sabit', '1.sabit', '1.hareketli', '1.proses', '1.proses', '1.kacak', '1.kacak', '2.elektrik', '2.isi', '3.1', '3.9'])
  })
  it('paketten gelen İngilizce ve Türkçe gruplar tanınır, bilinmeyen gizlenmez', () => {
    const c = (group: string, x: Partial<Factor> = {}) => categoryOf(f({ group, ...x }))
    expect([c('Fuels'), c('Passenger vehicles'), c('Refrigerant & other'), c('Proses'), c('Araç yakıtları'), c('Kaçak emisyonlar')]).toEqual(['1.sabit', '1.hareketli', '1.kacak', '1.proses', '1.hareketli', '1.kacak'])
    expect(c('Kuruluşa özel')).toBe('1.diger'); expect(c('Kuruluşa özel', { name: 'Proses buharı kazanı', energy: 'fuel' })).toBe('1.sabit'); expect(categoryOf(f({ scope: 3 }))).toBe('3.0')
  })
  it('kategorilerin toplamı kapsam toplamlarını verir, boş kategoriler de listelenir', () => {
    const s = finishedSample('http://x'), rows = computeRows(s, new Map([...FACTORS, ...s.customFactors].map(x => [x.id, x])), { year: 2026 }), t = sumRows(rows), by = byCategory(rows)
    const sum = (k: number, m: 'kg' | 'marketKg' = 'kg') => by.filter(c => c.category.scope === k).reduce((a, c) => a + c[m], 0)
    expect(sum(1)).toBeCloseTo(t.s1, 6); expect(sum(2)).toBeCloseTo(t.s2, 6); expect(sum(2, 'marketKg')).toBeCloseTo(t.s2m, 6); expect(sum(3)).toBeCloseTo(t.s3, 6)
    expect(by.reduce((a, c) => a + c.count, 0)).toBe(rows.length); expect(by).toHaveLength(4 + 2 + 15); expect(by.some(c => !c.count)).toBe(true)
    const s3 = by.filter(c => c.category.scope === 3); expect(SIDES.map(x => s3.filter(c => onSide(c, x)).length)).toEqual([8, 7])
    const book = categorySheet(rows, true), sheet = book.rows, at = (h: string) => book.head.indexOf(h); expect(sheet.reduce((a, r) => a + (Number(r[at('t CO2e')]) || 0), 0)).toBeCloseTo(t.total / 1000, 6); expect(categorySheet(rows, false).rows.some(r => r[3] === 'Kayıt yok')).toBe(false); expect(sheet.some(r => r[3] === 'Kayıt yok')).toBe(true)
    const why = categorySheet(rows, true, { [reasonKey('3.14')]: ' Franchise yok ' }); expect(why.rows.find(r => r[2] === '14. Franchise')![why.head.indexOf('Gerekçe')]).toBe('Franchise yok')
    for (const r of sheet) { if (r[at('Kayıt')]) expect(Number(r[at('Miktar')]) * Number(r[at('Birim değer, kg CO2e')]) / 1000).toBeCloseTo(Number(r[at('t CO2e')]), 6) }
    // Ekranda yazan miktar ile birim değer çarpılınca yanındaki toplam çıkar
    const read = (t: string) => Number(t.replace(/\./g, '').replace(',', '.')); for (const l of by.flatMap(c => c.lines)) expect(exact(read(exact(l.quantity)) * read(unitValue(l.unitKg)) / 1000)).toBe(exact(l.kg / 1000))
    // Sermaye payında birim değer aynı kalır, pay ayrı durur
    const half = { ...s, company: { ...s.company, consolidation: 'sermaye' as const }, sites: s.sites.map(x => ({ ...x, share: 60 })) }, h = byCategory(computeRows(half, new Map([...FACTORS, ...s.customFactors].map(x => [x.id, x])), { year: 2026 })).flatMap(c => c.lines), full = by.flatMap(c => c.lines); expect(h.map(l => l.unitKg)).toEqual(full.map(l => l.unitKg)); expect(h.every(l => Math.abs(l.share - .6) < 1e-9)).toBe(true); expect(full.every(l => Math.abs(l.share - 1) < 1e-9)).toBe(true)
    for (const c of by) expect(c.lines.reduce((a, l) => a + l.kg, 0)).toBeCloseTo(c.kg, 6)
  })
})
