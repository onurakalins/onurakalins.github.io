import { describe, expect, it } from 'vitest'
import { parseTyped } from '../src/engine/bicim'
import { computeRows, sumRows } from '../src/engine/calc'
import { accept, checkData, coverage, digest, foreignGrid, keepLocked, lastMonth, lockDiff, lockOf, makeLock, uncertainty, uncKey, withLock } from '../src/engine/guven'
import { diffState } from '../src/engine/gunluk'
import { parseNumber } from '../src/engine/importer'
import { emptyState } from '../src/data/bos'
import { finishedSample } from '../src/data/ornek'
import { FACTORS } from '../src/data/factors'
import type { Activity, AppState } from '../src/engine/types'

const F = new Map(FACTORS.map(f => [f.id, f])), NOW = '2026-07'
let n = 0
const act = (p: Partial<Activity>): Activity => ({ id: `a${++n}`, siteId: 's', period: '2026-01', factorId: 'ng-m3', quantity: 100, source: 'elle', ref: `F${n}`, ...p })
const make = (activities: Activity[], more: Partial<AppState> = {}): AppState => { const e = emptyState(); return { ...e, company: { ...e.company, year: 2026 }, sites: [{ id: 's', code: '1', name: 'Gebze', city: '', country: 'Türkiye', share: 100 }], activities, ...more } }
const find = (s: AppState, key: string, now = NOW) => checkData(s, F, 2026, now).find(x => x.key === key)
const months = (k: number, f: (m: number) => Partial<Activity> = () => ({})) => Array.from({ length: k }, (_, i) => act({ period: `2026-${String(i + 1).padStart(2, '0')}`, ...f(i + 1) }))

describe('veri kontrolü', () => {
  it('toplama girmeyen kaydı bulur', () => {
    const s = make([act({ factorId: 'silinmiş' }), act({ siteId: 'yok' })])
    expect(find(s, 'faktör yok')).toMatchObject({ level: 'hata', count: 1 }); expect(find(s, 'tesis yok')).toMatchObject({ level: 'hata', count: 1 })
    expect(sumRows(computeRows(s, F, { year: 2026 })).total).toBe(0)
  })
  it('çift, eksi ve gelecek aya yazılmış kaydı bulur', () => {
    const s = make([act({ ref: 'X' }), act({ ref: 'X' }), act({ quantity: -5 }), act({ period: '2026-09' })])
    expect(find(s, 'çift kayıt')?.count).toBe(1); expect(find(s, 'eksi miktar')?.count).toBe(1); expect(find(s, 'gelecek ay')?.count).toBe(1)
    expect(find(make([act({}), act({})]), 'çift kayıt')).toBeUndefined() // belge numaraları ayrı
  })
  it('bin kat sapan ayı bulur, olağan dalgalanmayı bulmaz', () => {
    expect(find(make(months(6, m => ({ quantity: m === 4 ? 100000 : 100 + m }))), 'sapma')?.items[0].text).toContain('Nis 2026')
    expect(find(make(months(6, m => ({ quantity: 60 + m * 20 }))), 'sapma')).toBeUndefined()
  })
  it('eksik ayı bulur, bitmemiş ayı eksik saymaz', () => {
    const s = make(months(5).filter(a => a.period !== '2026-03'))
    expect(coverage(s, computeRows(s, F, { year: 2026 }), 2026, NOW)[0]).toMatchObject({ months: [1, 2, 4, 5], missing: [3, 6] })
    expect(find(make(months(6)), 'eksik ay')).toBeUndefined(); expect([lastMonth(2025, NOW), lastMonth(2026, NOW), lastMonth(2027, NOW), lastMonth(2026, '2026-01')]).toEqual([12, 6, 0, 0])
  })
  it('yurt dışı tesiste Türkiye şebekesini yakalar', () => {
    for (const c of ['Türkiye', 'TÜRKİYE', 'TR', 'turkey', '', undefined]) expect(foreignGrid(c, 'el-dist')).toBe(false)
    expect(foreignGrid('Almanya', 'el-dist')).toBe(true); expect(foreignGrid('Almanya', 'ng-m3')).toBe(false)
  })
  it('gerekçeyle kabul edilen madde sona iner, gerekçe silinince geri gelir', () => {
    const s = make([act({ quantity: -5 })]), a = accept(s, 2026, 'eksi miktar', ' İade faturası ')
    expect(find(a, 'eksi miktar')?.accepted).toBe('İade faturası'); expect(checkData(a, F, 2026, NOW).at(-1)?.key).toBe('eksi miktar')
    expect(accept(a, 2026, 'eksi miktar', '').gri.notes).toEqual(s.gri.notes)
  })
})

describe('belirsizlik', () => {
  it('hata yayılımı elle yapılan hesapla aynıdır', () => {
    const s = make([act({ factorId: 'ng-m3', quantity: 1000 }), act({ factorId: 'el-dist', quantity: 10 })]), rows = computeRows(s, F), [a, b] = rows.map(r => r.kg)
    const notes = { [uncKey('miktar', 'ng-m3')]: '3', [uncKey('faktör', 'ng-m3')]: '4', [uncKey('miktar', 'el-dist')]: '0', [uncKey('faktör', 'el-dist')]: '10' }
    expect(uncertainty(rows, notes).pct).toBeCloseTo(Math.sqrt((5 * a) ** 2 + (10 * b) ** 2) / (a + b), 10); expect(uncertainty(rows, notes).covered).toBe(1)
  })
  it('oranı eksik kaynak hesaba girmez ve söylenir', () => {
    const rows = computeRows(make([act({}), act({ factorId: 'el-dist' })]), F), u = uncertainty(rows, { [uncKey('miktar', 'ng-m3')]: '3', [uncKey('faktör', 'ng-m3')]: '4' })
    expect(u.pct).toBeCloseTo(5); expect(u.covered).toBeCloseTo(rows[0].kg / (rows[0].kg + rows[1].kg)); expect(uncertainty(rows, {}).pct).toBeNull()
  })
})

describe('yıl onayı', () => {
  const s0 = make([...months(3), act({ period: '2025-05' })])
  it('onaylı yılın kaydı değişmez, silinmez, eklenmez; diğer yıl serbesttir', async () => {
    const s = withLock(s0, 2026, await makeLock(s0, F, 2026, 'Ayşe', '2027-01-01T10:00:00Z')), list = s.activities
    const change = (activities: Activity[]) => keepLocked(s, { ...s, activities })
    for (const next of [list.map(a => a === list[0] ? { ...a, quantity: 1 } : a), list.slice(1), [...list, act({ period: '2026-04' })], list.map(a => a === list[0] ? { ...a, period: '2025-01' } : a), list.map(a => a.period === '2025-05' ? { ...a, period: '2026-05' } : a)]) {
      const r = change(next); expect(r.kept).toEqual(['2026'])
      expect(await digest(r.state, F, 2026)).toBe(lockOf(s, 2026)!.hash)
    }
    const r = change(list.map(a => a.period === '2025-05' ? { ...a, quantity: 7 } : a)); expect(r.kept).toEqual([]); expect(r.state.activities.at(-1)!.quantity).toBe(7)
    expect(change(list.map(a => ({ ...a }))).kept).toEqual([])
  })
  it('karışık değişikliğin serbest kısmı geçer, onay kalkınca hepsi geçer', async () => {
    const s = withLock(s0, 2026, await makeLock(s0, F, 2026, '', '2027-01-01T10:00:00Z')), next = { ...s, activities: [...s.activities.slice(1), act({ period: '2027-01' })] }
    expect(keepLocked(s, next).state.activities.map(a => a.period).sort()).toEqual(['2025-05', '2026-01', '2026-02', '2026-03', '2027-01'])
    expect(keepLocked(s, withLock(next, 2026, null)).state.activities).toHaveLength(4)
  })
  it('faktör ya da ısınma potansiyeli değişince fark görünür', async () => {
    const lock = await makeLock(s0, F, 2026, '', '2027-01-01T10:00:00Z'), s = withLock(s0, 2026, lock), ng = F.get('ng-m3')!
    expect(await digest(s, F, 2026)).toBe(lock.hash); expect(lockDiff(lock, s, F, 2026).lines).toEqual([])
    const G = new Map(F).set('ng-m3', { ...ng, basis: { kind: 'direct', co2e: 5 } }), d = lockDiff(lock, s, G, 2026)
    expect(await digest(s, G, 2026)).not.toBe(lock.hash); expect(d.total).toBe(1500); expect(d.lines).toMatchObject([{ now: 1500, unit: true }])
    expect(await digest({ ...s, company: { ...s.company, gwp: 'AR5' } }, F, 2026)).not.toBe(lock.hash)
  })
  it('örnek şirkette gelen ve giden taşıma aynı adı taşısa da fark çıkmaz', async () => {
    const s = finishedSample('http://127.0.0.1'), G = new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f])), lock = await makeLock(s, G, 2026, '', '2027-01-01T10:00:00Z'), d = lockDiff(lock, s, G, 2026)
    expect(d.lines).toEqual([]); expect(d.total).toBeCloseTo(d.was, 1); expect(checkData(s, G, 2026, '2027-01').filter(x => x.level === 'hata')).toEqual([])
  })
  it('onay günlükte okunur yazılır', async () => {
    const s = withLock(s0, 2026, await makeLock(s0, F, 2026, 'Ayşe', '2027-01-01T10:00:00Z')), ch = diffState(s0, s)[0].ch[0]
    expect(ch[0]).toContain('2026 yılı onayı'); expect(ch[2]).toMatch(/^01\.01\.2027, Ayşe, .+ t CO₂e, özet [0-9a-f]{12}$/)
  })
})

describe('yazılan sayı', () => {
  it('nokta ondalık yazılınca değer on katına çıkmaz', () => {
    for (const [t, v] of [['12.5', 12.5], ['12,5', 12.5], ['1.234', 1234], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['0.125', .125], ['1234.567', 1234.567], ['1.234.567', 1234567], ['-3.5', -3.5], ['', null]] as const) expect(parseTyped(t)).toBe(v)
    expect(parseTyped('abc')).toBeNaN()
  })
  it('sütunun düzenine uymayan sayı okunmaz, yanlış okunmaz', () => {
    expect(parseNumber('12.5', ',')).toBeNull(); expect(parseNumber('12,5', '.')).toBeNull(); expect(parseNumber('1.234,56', ',')).toBe(1234.56); expect(parseNumber('1.234', ',')).toBe(1234); expect(parseNumber('1,234,567.8', '.')).toBe(1234567.8); expect(parseNumber('1.234,5-', ',')).toBe(-1234.5)
  })
})
