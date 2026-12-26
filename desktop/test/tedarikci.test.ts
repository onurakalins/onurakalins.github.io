import { describe, expect, it } from 'vitest'
import { FACTORS } from '../src/data/factors'
import { emptyState } from '../src/data/demo'
import { computeRows, sumRows } from '../src/engine/calc'
import { applyMapping, mapTargets } from '../src/engine/pack'
import { applyParsed, emptyMapping, guessFactor, guessFields, parseRows, suggestValues } from '../src/engine/importer'
import { usage } from '../src/engine/master'
import { diffState } from '../src/engine/gunluk'
import { computePcf } from '../src/engine/product'
import { applySync, changes, planSync } from '../src/engine/sync'
import { approve, buildForm, checkDraft, effect, emptyDraft, expiring, footprintUnit, materialsOf, purchaseShare, readForm, relink, validity, withdraw, type Draft } from '../src/engine/tedarikci'
import type { Activity, AppState, Factor } from '../src/engine/types'

let n = 0
const id = () => `i${++n}`, AT = '2026-06-01T00:00:00Z', NOW = '2026-06'
const map = (s: AppState): Map<string, Factor> => new Map([...FACTORS, ...s.customFactors].map(f => [f.id, f]))
const base: AppState = {
  ...emptyState(), sites: [{ id: 's', code: '1010', name: 'Tesis', city: '', country: 'Türkiye', share: 100 }],
  partners: [{ id: 'a', code: '300010', name: 'A Çelik', country: 'Türkiye' }, { id: 'b', code: '300020', name: 'B Metal', country: 'Çin' }],
  materials: [{ id: 'sac', code: '000100200', name: 'Rulo sac', unit: 't', factorId: 'm-steel-primary', perUnit: null }, { id: 'karton', code: '200', name: 'Karton', unit: 'kg', factorId: 'm-board', perUnit: null, partnerId: 'b' }, { id: 'komur', code: '900', name: 'Kömür', unit: 't', factorId: 'coal-t', perUnit: null, partnerId: 'a' }],
}
const draft = (x: Partial<Draft> = {}): Draft => ({ ...emptyDraft(id(), 2026), partnerId: 'a', materialId: 'sac', value: 2100, per: 'kg CO2e / t', docType: 'EPD', docNo: 'S-1', verifier: 'V', to: '2026-12', transport: 'hayir', ...x })
const ok = (s: AppState, ...d: Draft[]) => approve(s, map(s), d.map(x => ({ draft: x, co2e: checkDraft(s, map(s), x, NOW).co2e! })), id, AT)
const rows = [{ Tarih: '15.01.2026', Malzeme: '100200', Miktar: 1800, Birim: 't', Tesis: '1010', 'Tedarikçi': '300010' }, { Tarih: '20.01.2026', Malzeme: '100200', Miktar: 740, Birim: 't', Tesis: '1010', 'Tedarikçi': '300020' }]
const parse = (s: AppState, r: Record<string, unknown>[] = rows) => { const m = { ...emptyMapping('faaliyet'), fields: guessFields(Object.keys(r[0]), 'faaliyet') }; return parseRows(r, { ...m, values: suggestValues(r, m, s, [...map(s).values()]) }, s, map(s)) }
const load = (s: AppState, r = rows) => applyParsed(s, parse(s, r), 'x', 'excel', 'faaliyet', id)
const total = (s: AppState, year = 2026) => sumRows(computeRows(s, map(s), { year })).s3 / 1000

describe('tedarikçiye göre faktör', () => {
  it('A belgeli, B ortalama: 5.897,57 t ve 2.321,88 kg/t', () => {
    const s = load(ok(base, draft()))
    expect(total(s)).toBeCloseTo(3780 + 740 * 2.86158251, 6); expect(total(s)).toBeCloseTo(5897.57, 2)
    expect(s.activities.map(a => a.partnerId)).toEqual(['a', 'b'])
    expect(purchaseShare(computeRows(s, map(s))).share).toBeCloseTo(3780 / 5897.571, 5)
    const p = { id: 'u', sku: 'U', name: 'U', unit: 't', massKg: 1000, siteId: 's', production: {}, lines: [{ id: 'l', stage: 'hammadde' as const, name: 'Sac', qty: 1.1, factorId: '', materialId: 'sac' }] }
    const r = computePcf(s, map(s), p, 2026); expect(r.gate / 1.1).toBeCloseTo(2321.88, 2); expect(r.real).toBeCloseTo(0.641, 3); expect(r.items[0].factor!.source).toContain('S-1')
    // Belgenin olmadığı yıl ortalamaya döner
    expect(computePcf(s, map(s), p, 2025).gate / 1.1).toBeCloseTo(2861.58, 2)
  })
  it('önce aktarılan kayıtlar onayla bağlanır, geçerlilikten önceki aylar değişmez, geri alınınca ortalamaya döner', () => {
    const s = load(base, [...rows, { ...rows[0], Tarih: '10.12.2025' }, { ...rows[0], Tarih: '10.03.2026', Miktar: 10 }]), t = ok(s, draft({ to: '2026-02' }))
    expect(t.activities.map(a => map(t).get(a.factorId)!.supplier?.partnerId)).toEqual(['a', undefined, undefined, undefined])
    expect(total(t, 2025)).toBe(total(s, 2025)); expect(effect(s, t, map(s), map(t))).toMatchObject({ count: 1, after: 3780000 })
    const fid = t.customFactors[0].id, back = withdraw(t, map(t), fid)!; expect(total(back)).toBeCloseTo(total(s), 6); expect(back.customFactors).toEqual([])
    expect(withdraw({ ...t, materials: t.materials.map(m => ({ ...m, factorId: '' })) }, map(t), fid)).toBeNull()
    // Tedarikçi yazmayan kayıt tahmin edilmez; malzemenin tedarikçisi seçilince uygulanır
    const bare = ok({ ...s, activities: s.activities.map(({ partnerId: _, ...a }) => a) }, draft()); expect(bare.activities.every(a => a.factorId === 'm-steel-primary')).toBe(true); expect(relink(bare, map(bare)).count).toBe(0); expect(materialsOf(bare, map(bare), 'a').map(m => m.id)).toEqual(['sac'])
    const set = { ...bare, materials: bare.materials.map(m => ({ ...m, partnerId: 'a' })) }, done = relink(set, map(set)); expect(done.count).toBe(3); expect(relink(done.state, map(set)).count).toBe(0)
    // Yeni belge geçerli olduğu aydan başlar, ocak eski değerinde kalır
    const v2 = ok(t, draft({ from: '2026-03', to: '', value: 1900, docNo: 'S-2' })); expect(v2.activities.map(a => map(v2).get(a.factorId)!.source)).toMatchObject([/S-1/, /DEFRA/, /DEFRA/, /S-2/].map(x => expect.stringMatching(x)))
    expect(expiring(map(t), '2026-06')).toHaveLength(1); expect(expiring(map(v2), '2026-06')).toHaveLength(0); expect(validity(t.customFactors[0], '2026-01')).toBe('doluyor')
  })
  it('aynı dosya onaydan sonra ya da tedarikçi sütunu eklenince ikinci kez yazılmaz, iki tedarikçinin eşit alımı ayrı kalır', () => {
    const bare = rows.map(({ 'Tedarikçi': _, ...r }) => r), s = ok(load(base), draft())
    expect(parse(s).map(x => x.status)).toEqual(['tekrar', 'tekrar'])
    expect(parse(ok(load(base, bare as typeof rows), draft())).map(x => x.status)).toEqual(['tekrar', 'tekrar'])
    const twin = rows.map(r => ({ ...r, Miktar: 50, Tarih: '01.01.2026' })); expect(parse(base, twin).map(x => x.status)).toEqual(['ok', 'ok']); expect(parse(load(base, [twin[0]]), twin).map(x => x.status)).toEqual(['tekrar', 'ok'])
  })
  it('tedarikçisi yazılmayan satır ana verideki tek tedarikçiyi kullanır; bilinmeyen kod kullanmaz', () => {
    const one = { ...base, materials: base.materials.map(m => ({ ...m, partnerId: 'a' })) }, s = ok(one, draft()), bare = [{ ...rows[0], 'Tedarikçi': '' }], who = (x: AppState, r: typeof rows) => map(x).get(parse(x, r)[0].activity!.factorId)!.supplier?.partnerId
    expect(who(s, bare)).toBe('a'); expect(who(s, [{ ...rows[0], 'Tedarikçi': '999' }])).toBeUndefined(); expect(parse(s, [{ ...rows[0], 'Tedarikçi': '999' }])[0].activity!.partnerId).toBe('')
    // İkinci tedarikçinin de değeri varsa tahmin edilmez
    expect(who(ok(s, draft({ partnerId: 'b', docNo: 'S-9' })), bare)).toBeUndefined()
  })
  it('bağlantı eşitlemesi onaydan sonra aynı kayıtları tanır, tedarikçiler ayrı durur', () => {
    const conn = { id: 'c', name: 'c' }, day = new Date(2026, 5, 1), sync = (s: AppState) => planSync(s, parse(s), 'c', 'faaliyet', day, false)
    const s = applySync(base, sync(base), conn, 'faaliyet', id); expect(s.activities).toHaveLength(2)
    const t = ok(s, draft()); expect(sync(t).map(i => i.status)).toEqual(['ayni', 'ayni']); expect(changes(sync(t))).toBe(0)
  })
  it('yakıtta uygulanmaz, ortalama eşleme tedarikçi kaydını ezmez, listelerde ayrı faktör gibi bulunmaz', () => {
    expect(checkDraft(base, map(base), draft({ materialId: 'komur' }), NOW)).toMatchObject({ status: 'hata' }); expect(materialsOf(base, map(base), 'a')).toEqual([])
    const s = ok(load(base), draft()), f = map(s), t = mapTargets(s, f, 'malzeme', 2026).find(x => x.key === 'sac')!, r = applyMapping(s, f, [{ target: t, factorId: 'm-steel-recycled' }], 2026, true, id)
    expect(r.activities.map(a => a.factorId)).toEqual([s.customFactors[0].id, 'm-steel-recycled']); expect(guessFactor('Rulo sac, A Çelik', 't', s.customFactors)).toBeNull()
    expect(usage(s, 'tedarikci', { id: 'a' })).toContain('1 onaylı değer'); expect(usage(s, 'malzeme', { id: 'sac' })).toContain('1 tedarikçi değeri')
  })
  it('işlem günlüğü belgeyi Türkçe alan adlarıyla yazar', () => {
    const t = JSON.stringify(diffState(load(base), ok(load(base), draft({ seeDirect: 1.9 }))).flatMap(x => x.ch)); expect(t).toContain('Geçerlilik başlangıcı'); expect(t).toContain('A Çelik'); expect(t).not.toMatch(/"(supplier|docNo|from|method|partnerId)|undefined|\[object/)
  })
})

describe('tedarikçi formu', () => {
  const s: AppState = { ...base, materials: base.materials.map(m => m.id === 'sac' ? { ...m, partnerId: 'a' } : m) }, F = map(s)
  /** Formu doldurup dosyadan okunmuş hâline çevirir */
  const fill = (lang: 'tr' | 'en', at: number, x: Record<string, unknown>, st = s, partner = 'a') => { const b = buildForm(st, partner, materialsOf(st, F, partner), 2026, lang); return b.sheets.map((h, i) => ({ columns: h.head, rows: h.rows.map(r => Object.fromEntries(h.head.map((c, k) => [c, (i === at ? x[c] : undefined) ?? r[k] ?? '']))) })) }
  it('hazır gelen satırlar ve boş form', () => {
    const b = buildForm(s, 'a', materialsOf(s, F, 'a'), 2026, 'tr'); expect(b.sheets[0].rows).toHaveLength(1); expect(b.sheets[0].rows[0].slice(0, 7)).toEqual(['300010', '000100200', 'Rulo sac', 't', 2026, null, 'kg CO2e / t'])
    expect(b.sheets.every(x => new Set(x.head).size === x.head.length && x.cols.every(c => (c.list?.join(',').length ?? 0) < 250))).toBe(true)
    expect(readForm(fill('tr', 0, {}), s, F, id)).toMatchObject({ drafts: [], blank: ['000100200 Rulo sac'] })
    expect(() => readForm([{ columns: ['a'], rows: [] }], s, F, id)).toThrow('tedarikçi formu değil')
  })
  it('Türkçe ve İngilizce doldurulan değer aynı okunur', () => {
    const tr = readForm(fill('tr', 0, { 'Karbon ayak izi': 2.1, 'Değerin birimi': 't CO2e / t', 'Beşikten kapıya mı?': 'Evet', 'Bize nakliye dahil mi?': 'Hayır', 'Belge türü': 'ISO 14067 raporu', 'Belge no': 'X1', 'Geçerlilik başlangıcı': new Date(Date.UTC(2026, 1, 10)), 'Geçerlilik bitişi': '31.12.2027', 'Doğrulayan kuruluş': 'V' }), s, F, id).drafts[0]
    const en = readForm(fill('en', 0, { 'Carbon footprint': '2.1', 'Footprint unit': 't CO2e / t', 'Cradle-to-gate?': 'Yes', 'Delivery to us included?': 'No', 'Document type': 'ISO 14067 report', 'Document no.': 'X1', 'Valid from': '10.02.2026', 'Valid until': '31.12.2027', 'Verified by': 'V' }), s, F, id).drafts[0]
    expect({ ...en, key: '' }).toEqual({ ...tr, key: '' }); expect(tr).toMatchObject({ partnerId: 'a', materialId: 'sac', from: '2026-02', to: '2027-12', boundary: 'kapi', transport: 'hayir' })
    expect(checkDraft(s, F, tr, NOW)).toMatchObject({ status: 'hazir', co2e: 2100 })
  })
  it('sapma, birim, süre ve belirsiz sayı denetimi', () => {
    const st = (x: Partial<Draft>) => checkDraft(s, F, draft(x), NOW).status
    expect(st({})).toBe('hazir'); expect(st({ value: 2.1 })).toBe('kontrol'); expect(st({ value: 6000 })).toBe('kontrol'); expect(st({ boundary: 'kismi' })).toBe('kontrol'); expect(st({ docNo: '' })).toBe('kontrol'); expect(st({ to: '2026-03' })).toBe('kontrol')
    expect(st({ per: 'kg CO2e / m³' })).toBe('hata'); expect(st({ value: 0 })).toBe('hata'); expect(st({ to: '2025-01' })).toBe('hata'); expect(st({ partnerId: '' })).toBe('hata')
    expect(readForm(fill('tr', 0, { 'Karbon ayak izi': '2.100' }), s, F, id).drafts[0].problems[0]).toContain('iki türlü'); expect(checkDraft(ok(s, draft()), map(ok(s, draft())), draft(), NOW).status).toBe('kontrol'.replace('kontrol', 'ayni'))
    expect([footprintUnit('kg CO₂e/kg', 't'), footprintUnit('t CO2e / t', 'kg'), footprintUnit('g CO2e / kg', 'kg'), footprintUnit('2100', 't')]).toEqual([1000, 1, .001, null])
  })
  it('nakliye iki kez sayılacaksa uyarır', () => {
    const tr: Activity = { id: 'n', siteId: 's', period: '2026-02', factorId: 'f-hgv-up', quantity: 5, source: 'elle' }, w = (x: AppState) => checkDraft(x, F, draft({ transport: 'evet' }), NOW).notes.some(k => k.text.includes('iki kez'))
    expect(w(s)).toBe(false); expect(w({ ...s, activities: [tr] })).toBe(true)
  })
  it('üretim verisinden hesap: yakıt, elektrik, hammadde, proses', () => {
    const d = readForm(fill('tr', 1, { 'Üretim miktarı': 1000, 'Doğal gaz, m³': 100000, 'Elektrik, kWh': 500000, 'Hammadde 1': 'Çelik, geri dönüştürülmüş', 'Hammadde 1 miktarı, t': 1050, 'Proses emisyonu, t CO2': 20 }), s, F, id).drafts[0], c = checkDraft(s, F, d, NOW)
    const gas = 100000 * (0.03454 * (56.1 + (1 * 27.9 + .1 * 273) / 1000)), up = 100000 * .3366, el = 500 * 462, raw = 1050 * 1821.58251
    expect(d.to).toBe('2026-12'); expect(c.status).toBe('hazir'); expect(Math.abs(c.co2e! / ((gas + up + el + raw + 20000) / 1000) - 1)).toBeLessThan(1e-3)
    expect(ok(s, d).customFactors[0]).toMatchObject({ verification: 'tedarikci', supplier: { method: 'hesap', calc: expect.stringContaining('Doğal gaz 100.000 m³') } })
    // Hammaddesiz hesap ortalamanın yerine kendiliğinden geçmez; yurt dışında Türkiye elektriği kullanılmaz
    expect(checkDraft(s, F, { ...d, boundary: 'kismi', prod: { ...d.prod!, inputs: d.prod!.inputs.slice(0, 2) } }, NOW).status).toBe('kontrol')
    expect(checkDraft(s, F, { ...d, country: 'Çin' }, NOW).status).toBe('hata'); expect(checkDraft(s, F, { ...d, country: 'Çin', prod: { ...d.prod!, grid: .58 } }, NOW).status).toBe('hazir')
    expect(checkDraft(s, F, { ...d, prod: { ...d.prod!, inputs: d.prod!.inputs.map(i => i.key === 'raw1' ? { ...i, factorId: '' } : i) } }, NOW).status).toBe('hata')
  })
})
