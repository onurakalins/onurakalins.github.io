import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FACTORS } from '../src/data/factors'
import { emptyState } from './demo'
import { checkDraft, cleanAnswer, readAnswer, sentState, webForm, type SentForm, type WebForm } from '../src/engine/tedarikci'
import type { AppState, Factor } from '../src/engine/types'
// @ts-expect-error düz JavaScript modülü
import { apiParts, createForms, parts, seal, unseal } from '../electron/form.cjs'
// @ts-expect-error düz JavaScript modülü
import { createApi } from '../supabase/functions/yaprak-tedarikci/sunucu.js'
// @ts-expect-error düz JavaScript modülü
import { createServer } from '../supabase/functions/yaprak-form/sunucu.js'

type Q = (t: string, p?: unknown[]) => Promise<any[]>
let db: PGlite, now = 0, down = false, server: (r: Request) => Promise<Response>, supplier: (r: Request) => Promise<Response>
const URL0 = 'http://127.0.0.1:8000', logs: unknown[] = []
const tx = (fn: (q: Q) => Promise<unknown>) => db.transaction(t => fn(async (a, b) => (await t.query(a, b as any)).rows as any)) as Promise<any>
const q: Q = async (t, p) => (await db.query(t, p as any)).rows as any
const raw = async (b: unknown) => { const r = await server(new Request('http://x', { method: 'POST', body: JSON.stringify(b) })); return { status: r.status, ...await r.json() } }
const code = async () => { const k = (await q('select yaprak.form_kodu() as k'))[0].k; await q('update yaprak.form_kodu set bitis = $1::text::timestamptz', [new Date(now + 864e5).toISOString()]); return k }
const pc = () => {
  let file: any = {}; const secrets = new Map<string, string>(), news: any[] = []
  const f = createForms({ read: () => structuredClone(file), write: (x: any) => { file = structuredClone(x) }, getSecret: (k: string) => secrets.get(k) ?? null, setSecret: (k: string, v: string | null) => { v ? secrets.set(k, v) : secrets.delete(k) }, page: 'https://ornek/form/', now: () => now, onNews: (l: any[]) => news.push(...l), fetch: async (u: string, o: any) => { if (down) throw new TypeError('fetch failed'); return server(new Request(u, { method: o.method, headers: o.headers, body: o.body })) } })
  return Object.assign(f, { file: () => file, news, secrets })
}
const joined = async () => { const p = pc(); await p.connect(URL0, await code()); return p }
const factors = new Map<string, Factor>(FACTORS.map(f => [f.id, f]))
const steel = FACTORS.find(f => f.scope === 3 && f.s3cat === 1 && f.unit === 't')!
const state = (): AppState => ({ ...emptyState(), company: { ...emptyState().company, name: 'Demo A.Ş.', year: 2026 }, partners: [{ id: 'a', code: '300010', name: 'Örnek Haddecilik', country: 'Türkiye' }] as any, materials: [{ id: 'sac', code: '100200', name: 'Rulo sac', unit: 't', factorId: steel.id, partnerId: 'a' }, { id: 'lev', code: '100300', name: 'Levha', unit: 't', factorId: steel.id }] as any })
const form = (): WebForm => webForm(state(), 'a', state().materials, 2026, 'tr', 'not')
const secretOf = (link: string) => link.split('.').at(-1)!
/** Tedarikçinin tarayıcısı */
const reply = async (link: string, answer: unknown) => { const { id, key } = parts(secretOf(link)); return raw({ op: 'yanit', kimlik: id, yanit: seal(key, 'yanit', answer) }) }
const good = { v: 1, by: 'Ayşe', items: [{ mode: 'value', f: { value: 2100, per: 'kg CO2e / t', boundary: 'Evet', transport: 'Hayır', docType: 'EPD', docNo: 'EPD-1', from: '2026-01', to: '2026-12', verifier: 'Örnek' } }, { mode: 'skip', f: {} }] }

beforeAll(async () => { db = new PGlite(); for (const f of ['20261223110000_yaprak_hesaplar', '20261223130000_yaprak_kurtarma_oturumu', '20261226130000_yaprak_formlar', '20261226150000_yaprak_tedarikci_api']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')) }, 60000)
afterAll(() => db.close())
beforeEach(async () => { now = Date.parse('2026-12-26T12:00:00Z'); down = false; logs.length = 0; await q('delete from yaprak.form_kutulari'); await q('delete from yaprak.form_kodu'); server = createServer({ tx, now: () => now, log: (...a: unknown[]) => logs.push(a) }); supplier = createApi({ tx, now: () => now, log: (...a: unknown[]) => logs.push(a) }) })

describe('internet formu servisi', () => {
  it('bağlantı kodu tek kullanımlıktır, süresi dolar', async () => {
    const k = await code(); await expect(pc().connect(URL0, 'AAAA')).rejects.toThrow('Bağlantı kodu'); now += 2 * 864e5; await expect(pc().connect(URL0, k)).rejects.toThrow('Bağlantı kodu'); now -= 2 * 864e5
    await pc().connect(URL0, k.toLowerCase()); await expect(pc().connect(URL0, k)).rejects.toThrow('Bağlantı kodu'); await expect(pc().connect('https://kotu.com', k)).rejects.toThrow('Proje adresini')
  })
  it('form gider, tedarikçi açar, cevap gelir, sunucudaki kopya silinir', async () => {
    const p = await joined(), id = await p.send(form(), 30), link = p.link(id); expect(link).toMatch(/^https:\/\/ornek\/form\/#yerel-8000\.[\w-]{43}$/)
    const { id: kimlik, key } = parts(secretOf(link)), a = await raw({ op: 'ac', kimlik }); expect(a.deger.durum).toBe('acik'); expect(unseal(key, 'form', a.deger.icerik)).toMatchObject({ co: 'Demo A.Ş.', mats: [{ name: 'Rulo sac' }, { name: 'Levha' }] })
    expect(await p.check()).toBe(0); expect(sentState(p.info().items[0], now)).toBe('acildi')
    expect((await reply(link, good)).deger.durum).toBe('tamam'); expect((await reply(link, good)).deger.durum).toBe('yanitlandi')
    expect(await p.check()).toBe(1); expect(p.news).toHaveLength(1); expect(p.info().items[0].answer).toEqual(good); expect(await p.check()).toBe(0)
    expect(await q('select icerik, yanit from yaprak.formlar')).toEqual([{ icerik: null, yanit: null }]); expect((await raw({ op: 'ac', kimlik })).deger).toEqual({ durum: 'yanitlandi' }); expect(() => p.link(id)).toThrow('açılmıyor')
  })
  it('sunucuda okunabilir bilgi ve anahtar durmaz', async () => {
    const p = await joined(), link = p.link(await p.send(form(), 30)); await reply(link, good); const dump = JSON.stringify([await q('select * from yaprak.formlar'), await q('select * from yaprak.form_kutulari')])
    for (const x of ['Rulo', 'Demo', 'Haddecilik', '100200', 'EPD-1', secretOf(link), p.secrets.get('form-kutu')!]) expect(dump).not.toContain(x)
    expect(JSON.stringify(p.file())).not.toContain(secretOf(link))
  })
  it('cevap diske yazılmadan silinmez, kesilen denetim tekrarlanınca iki kez sayılmaz', async () => {
    const p = await joined(), link = p.link(await p.send(form(), 30)); await reply(link, good); down = true; await expect(p.check()).rejects.toThrow('ulaşılamadı'); down = false
    const real = server; server = async r => { const b = await r.clone().json(); if (b.op === 'alindi') throw new TypeError('kesildi'); return real(r) }; await expect(p.check()).rejects.toThrow(); expect(p.info().items[0].answered).toBeTruthy(); expect((await q('select yanit from yaprak.formlar'))[0].yanit).toBeTruthy()
    server = real; expect(await p.check()).toBe(0); expect((await q('select yanit from yaprak.formlar'))[0].yanit).toBeNull(); expect(p.news).toHaveLength(0)
  })
  it('bir bilgisayar diğerinin formunu göremez, anahtarsız istek reddedilir', async () => {
    const a = await joined(), b = await joined(), link = a.link(await a.send(form(), 30)), { id: kimlik } = parts(secretOf(link)); await reply(link, good)
    expect(await b.check()).toBe(0); const kutu = b.secrets.get('form-kutu')
    await raw({ op: 'iptal', kutu, kimlikler: [kimlik] }); await raw({ op: 'alindi', kutu, kimlikler: [kimlik] }); expect(await a.check()).toBe(1)
    for (const k of [undefined, '', 'x', 'A'.repeat(43), "' or 1=1 --"]) for (const op of ['al', 'ekle', 'alindi', 'iptal', 'ayir']) expect((await raw({ op, kutu: k, kimlikler: [kimlik] })).hata).toContain('geçersiz')
    for (const op of ['constructor', '__proto__', 'toString', 5]) expect((await raw({ op })).status).toBe(400)
    expect((await raw({ op: 'yanit', kimlik, yanit: 'x'.repeat(400000) })).hata).toContain('büyük'); expect((await raw({ op: 'ac', kimlik: 'B'.repeat(43) })).deger).toEqual({ durum: 'yok' }); expect(logs).toEqual([])
  })
  it('bozuk cevap programı durdurmaz, okunamadı diye görünür', async () => { const p = await joined(), link = p.link(await p.send(form(), 30)); await raw({ op: 'yanit', kimlik: parts(secretOf(link)).id, yanit: 'A'.repeat(80) }); expect(await p.check()).toBe(1); expect(sentState(p.info().items[0], now)).toBe('okunamadi') })
  it('süresi dolan form açılmaz ve silinir, kaldırılan bağlantı kapanır', async () => {
    const p = await joined(), a = p.link(await p.send(form(), 14)), id = await p.send(form(), 60), b = p.link(id); await p.remove(id); expect((await raw({ op: 'ac', kimlik: parts(secretOf(b)).id })).deger.durum).toBe('yok'); expect(p.info().items).toHaveLength(1)
    now += 15 * 864e5; expect((await reply(a, good)).deger.durum).toBe('yok'); expect(await q('select 1 from yaprak.formlar')).toHaveLength(0); expect(sentState(p.info().items[0], now)).toBe('doldu'); down = true; expect(await p.poll()).toBe(0)
  })
  it('bağlantı kaldırılınca açık formlar kapanır, gelen cevaplar kalır', async () => { const p = await joined(), a = p.link(await p.send(form(), 30)); await p.send(form(), 30); await reply(a, good); await p.check(); expect(await p.disconnect()).toBe(true); expect(p.info()).toMatchObject({ url: null, items: [{ answer: good }] }); expect(await q('select 1 from yaprak.form_kutulari')).toHaveLength(0); await expect(p.send(form(), 30)).rejects.toThrow('bağlı değil') })
})

/** Tedarikçinin sistemi */
const api = async (key: string | null, body?: unknown, h: Record<string, string> = {}) => { const r = await supplier(new Request('http://x', { method: body === undefined ? 'GET' : 'POST', headers: { ...(key && { authorization: `Bearer ${key}` }), ...h }, ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }) })); return { status: r.status, ...await r.json() } }
const val = { material: '100200', value: 2100, unit: 'kgCO₂e/t', cradleToGate: true, validFrom: '2026-01-01', validUntil: '2026-12', documentType: 'ISO_14067', documentNo: 'R-1' }
const prod = { material: '100300', production: { year: 2025, output: 1000, country: 'TR', naturalGasM3: 100000, electricityKWh: 500000, rawMaterials: [{ name: 'Scrap', quantityT: 1050 }] } }
const opened = async () => { const p = await joined(), { id } = await p.apiSave(form(), 365); return { p, id, ...p.apiShow(id) as { key: string; address: string; guide: string } } }
describe("tedarikçi API'si", () => {
  let n = 0; const uid = () => `a${n++}`
  it('malzemeler okunur, değer gelir, form gibi onaya düşer, sunucudaki kopya silinir', async () => {
    const { p, key, address, guide } = await opened(); expect(address).toBe(`${URL0}/functions/v1/yaprak-tedarikci`); expect(guide).toBe('https://ornek/form/api/')
    expect(await api(key)).toMatchObject({ status: 200, customer: 'Demo A.Ş.', lastReceivedAt: null, materials: [{ material: '100200', unit: 't' }, { material: '100300' }] }); expect(await api(null, undefined, { 'x-api-key': key })).toMatchObject({ status: 200 })
    expect(await p.check()).toBe(0); expect(await api(key, { preparedBy: 'Ayşe', items: [val, prod] })).toMatchObject({ status: 202, items: 2 })
    expect(await p.poll()).toBe(1); expect(p.news[0]).toMatchObject({ api: true }); const x = p.info().items[0]; expect(sentState(x, now)).toBe('geldi'); expect(await p.check()).toBe(0); expect(p.info().keys[0]).toMatchObject({ count: 1 }); expect(await q('select icerik from yaprak.api_gonderimleri')).toEqual([{ icerik: null }])
    const r = readAnswer(x, state(), factors, uid); expect(r).toMatchObject({ by: 'Ayşe', blank: [], drafts: [{ materialId: 'sac', partnerId: 'a', value: 2100, per: 'kg CO2e / t', boundary: 'kapi', docType: 'ISO 14067 raporu', from: '2026-01', to: '2026-12', problems: [], file: 'Örnek Haddecilik, API' }, { materialId: 'lev', from: '2025-01', to: '2025-12', docNo: '2025', prod: { output: 1000 } }] }); expect(r.drafts[1].prod!.inputs.map(i => i.key)).toEqual(['ng', 'el', 'raw1'])
    expect(checkDraft(state(), factors, r.drafts[0], '2026-12').co2e).toBeCloseTo(2100)
  })
  it('sunucuda okunabilir veri ve anahtar durmaz', async () => {
    const { p, key } = await opened(); await api(key, { items: [{ ...val, documentNo: 'BELGE-NO-4711' }] }); const dump = JSON.stringify([await q('select * from yaprak.api_anahtarlari'), await q('select * from yaprak.api_gonderimleri')])
    for (const x of ['Rulo', 'Demo', '100200', 'BELGE-NO-4711', key.slice(7)]) { expect(dump).not.toContain(x) } expect(JSON.stringify(p.file())).not.toContain(key.slice(7)); expect(dump).not.toContain(apiParts(key.slice(7)).key.toString('base64url'))
  })
  it('hatalı veri alan alan söylenir ve hiçbir satır kaydedilmez', async () => {
    const { key } = await opened(), bad = async (it: unknown) => { const r = await api(key, { items: [val, it] }); expect(r.status).toBe(422); return r.problems.map((x: { path: string }) => x.path) }, v = { ...val, validFrom: '2025-01', validUntil: '2025-12' }
    expect(await bad({ ...v, value: '2.100' })).toEqual(['items[1].value']); expect(await bad({ ...v, value: 0 })).toEqual(['items[1].value']); expect(await bad({ ...v, unit: 'lb' })).toEqual(['items[1].unit']); expect(await bad({ ...v, cradleToGate: 'evet' })).toEqual(['items[1].cradleToGate']); expect(await bad({ ...v, validFrom: '2026-13' })).toEqual(['items[1].validFrom']); expect(await bad({ ...v, validUntil: '2024-12' })).toEqual(['items[1].validUntil'])
    expect(await bad({ ...v, valeu: 1 })).toEqual(['items[1].valeu']); expect(await bad({ ...v, documentType: 'x' })).toEqual(['items[1].documentType']); expect(await bad({ ...v, material: 'yok' })).toEqual(['items[1].material']); expect(await bad(val)).toEqual(['items[1].material']); expect(await bad(5)).toEqual(['items[1]']); expect(await bad({ ...v, production: {} })).toEqual(['items[1].production']); expect(await bad({ material: '100200' })).toEqual(['value', 'unit', 'cradleToGate', 'validFrom'].map(k => `items[1].${k}`))
    expect(await bad({ material: '100300', production: { year: 2026, output: 5, country: 'TR' } })).toEqual(['items[1].production']); expect(await bad({ material: '100300', production: { ...prod.production, naturalGasM3: -1, rawMaterials: [{ name: 'a' }] } })).toEqual(['items[1].production.naturalGasM3', 'items[1].production.rawMaterials[0].quantityT']); expect(await bad(JSON.parse('{"material":"100300","__proto__":{"value":1},"constructor":1}'))).toContain('items[1].constructor')
    for (const b of ['', 'x', '[]', 'null']) expect((await api(key, b)).status).toBe(400); for (const b of [{}, { items: [] }, { items: Array(501).fill(val) }]) expect((await api(key, b)).status).toBe(422); expect((await api(key, 'x'.repeat(300000))).status).toBe(413); expect(await q('select 1 from yaprak.api_gonderimleri')).toHaveLength(0); expect(logs).toEqual([])
    expect((await api(key, { items: [val, v] })).status).toBe(202)
  })
  it('yanlış, silinen ve süresi dolan anahtar reddedilir', async () => {
    const { p, id, key } = await opened(); for (const k of [null, '', 'x', 'yaprak_' + 'A'.repeat(43), key + 'x', "' or 1=1"]) expect((await api(k, { items: [val] })).status).toBe(401)
    now += 366 * 864e5; expect((await api(key)).status).toBe(401); now -= 366 * 864e5; expect((await api(key)).status).toBe(200); await p.apiRemove(id); expect((await api(key)).status).toBe(401); expect(p.info().keys).toHaveLength(0)
    expect((await supplier(new Request('http://x', { method: 'DELETE' }))).status).toBe(405)
  })
  it('yinelenen istek bir kez kaydedilir, eşzamanlı olsa da; sık gönderim sınırlanır', async () => {
    const { p, key } = await opened(), all = await Promise.all([1, 2, 3].map(() => api(key, { items: [val] }))); expect(all.map(r => r.status).sort()).toEqual([200, 200, 202]); expect(new Set(all.map(r => r.reference)).size).toBe(1); expect(await p.check()).toBe(1); expect(await api(key, { items: [val] })).toMatchObject({ status: 200, duplicate: true }); expect(await p.check()).toBe(0)
    for (let i = 1; i < 60; i++) { now += 1000; expect((await api(key, { items: [{ ...val, value: i }] })).status).toBe(202) } expect((await api(key, { items: [{ ...val, value: 99 }] })).status).toBe(429); expect(await p.check()).toBe(59); now += 2 * 36e5; expect((await api(key, { items: [{ ...val, value: 99 }] })).status).toBe(202)
  })
  it('anahtar yenilenince aynı kalır, liste ve süre değişir', async () => {
    const { p, id, key } = await opened(), s = state(); expect(await p.apiSave(webForm(s, 'a', s.materials.slice(0, 1), 2026, 'en'), 90)).toEqual({ id, fresh: false }); expect(p.apiShow(id)).toMatchObject({ key, guide: 'https://ornek/form/api/en.html' }); expect((await api(key)).materials).toHaveLength(1); expect((await api(key, { items: [prod] })).problems[0].message).toContain('requested materials')
  })
  it('bir bilgisayar diğerinin anahtarına ve verisine ulaşamaz', async () => {
    const { p, key } = await opened(), b = await joined(); await api(key, { items: [val] }); expect(await b.check()).toBe(0); const kutu = b.secrets.get('form-kutu'), kimlik = apiParts(key.slice(7)).id, [{ id }] = await q('select id from yaprak.api_gonderimleri')
    expect((await raw({ op: 'apiAl', kutu })).deger).toEqual({ anahtarlar: [], gonderimler: [] }); await raw({ op: 'apiAlindi', kutu, idler: [id] }); await raw({ op: 'apiSil', kutu, kimlik }); expect((await raw({ op: 'apiYaz', kutu, kimlik, icerik: 'A'.repeat(50), bitis: new Date(now + 864e5).toISOString() })).hata).toBeTruthy()
    for (const op of ['apiYaz', 'apiAl', 'apiAlindi', 'apiSil']) expect((await raw({ op, kimlik, idler: [id] })).hata).toContain('geçersiz'); expect(await p.check()).toBe(1)
  })
  it('kesilen alma iki kez saymaz, bozuk kayıt programı durdurmaz, bağlantı kalkınca anahtar da kalkar', async () => {
    const { p, key } = await opened(); await api(key, { items: [val] }); const real = server; server = async r => { if ((await r.clone().json()).op === 'apiAlindi') throw new TypeError('kesildi'); return real(r) }; await expect(p.check()).rejects.toThrow(); expect(p.info().items).toHaveLength(1); server = real; expect(await p.check()).toBe(0); expect(p.info().items).toHaveLength(1)
    now += 1000; await api(key, { items: [prod] }); await q("update yaprak.api_gonderimleri set icerik = repeat('A', 60) where icerik is not null"); expect(await p.check()).toBe(1); expect(sentState(p.info().items[0], now)).toBe('okunamadi')
    await p.disconnect(); expect((await api(key)).status).toBe(401); expect(p.info()).toMatchObject({ url: null, keys: [] }); expect(p.info().items).toHaveLength(2); expect([...p.secrets.keys()].some(k => k.startsWith('form-api:'))).toBe(false)
  })
})

describe('internet formunun cevabı', () => {
  const sent = (answer: unknown, f = form()): SentForm => ({ id: '1', form: f, created: '', expires: '', answer }); let n = 0; const uid = () => `u${n++}`
  it('Excel formuyla aynı taslağa döner', () => {
    const r = readAnswer(sent(good), state(), factors, uid); expect(r).toMatchObject({ by: 'Ayşe', drafts: [{ partnerId: 'a', materialId: 'sac', value: 2100, per: 'kg CO2e / t', boundary: 'kapi', transport: 'hayir', docType: 'EPD', docNo: 'EPD-1', from: '2026-01', to: '2026-12', problems: [] }] }); expect(r.blank).toEqual(['100300 Levha'])
    expect(checkDraft(state(), factors, r.drafts[0], '2026-12').co2e).toBeCloseTo(2100)
  })
  it('üretim verisi hesaplanır, İngilizce form da okunur', () => {
    const r = readAnswer(sent({ v: 1, by: '', items: [{ mode: 'skip', f: {} }, { mode: 'prod', f: { output: 1000, ng: 100000, el: 500000, raw1: 'Scrap', raw1q: 1050, country: 'Türkiye' } }] }), state(), factors, uid); expect(r.drafts).toHaveLength(1); expect(r.drafts[0].prod).toMatchObject({ output: 1000 }); expect(r.drafts[0].prod!.inputs.map(i => i.key)).toEqual(['ng', 'el', 'raw1'])
    const en = webForm(state(), 'a', state().materials, 2026, 'en'), e = readAnswer(sent({ v: 1, items: [{ mode: 'value', f: { value: 2.1, per: 't CO2e / t', boundary: 'Yes', docType: 'Own calculation' } }] }, en), state(), factors, uid); expect(e.drafts[0]).toMatchObject({ value: 2.1, boundary: 'kapi', docType: 'Kendi hesabımız' }); expect(checkDraft(state(), factors, e.drafts[0], '2026-12').co2e).toBeCloseTo(2100)
  })
  it('beklenmeyen cevap içeri giremez', () => {
    for (const x of [null, undefined, 5, 'a', {}, { items: 'x' }]) expect(cleanAnswer(form(), x)).toBeNull()
    const c = cleanAnswer(form(), { by: 'a\u202eb'.padEnd(900, 'x'), items: [{ mode: 'value', f: { value: '2100', per: 'uydurma', docNo: 'x\ny', partner: '999', code: '1', from: '2026-13', verifier: { a: 1 }, seeDirect: Infinity, __proto__: { value: 1 } } }, { mode: 'constructor', f: {} }, { mode: 'value', f: { value: 1 } }] })!
    expect(c.by).toHaveLength(200); expect(c.by).not.toContain('\u202e'); expect(c.items).toEqual([{ mode: 'value', f: { docNo: 'x y' } }, { mode: 'skip', f: {} }])
  })
})
