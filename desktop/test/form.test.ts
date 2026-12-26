import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FACTORS } from '../src/data/factors'
import { emptyState } from '../src/data/demo'
import { checkDraft, cleanAnswer, readAnswer, sentState, webForm, type SentForm, type WebForm } from '../src/engine/tedarikci'
import type { AppState, Factor } from '../src/engine/types'
// @ts-expect-error düz JavaScript modülü
import { createForms, parts, seal, unseal } from '../electron/form.cjs'
// @ts-expect-error düz JavaScript modülü
import { createServer } from '../supabase/functions/yaprak-form/sunucu.js'

type Q = (t: string, p?: unknown[]) => Promise<any[]>
let db: PGlite, now = 0, down = false, server: (r: Request) => Promise<Response>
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

beforeAll(async () => { db = new PGlite(); for (const f of ['20261223110000_yaprak_hesaplar', '20261223130000_yaprak_kurtarma_oturumu', '20261226130000_yaprak_formlar']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')) }, 60000)
afterAll(() => db.close())
beforeEach(async () => { now = Date.parse('2026-12-26T12:00:00Z'); down = false; logs.length = 0; await q('delete from yaprak.form_kutulari'); await q('delete from yaprak.form_kodu'); server = createServer({ tx, now: () => now, log: (...a: unknown[]) => logs.push(a) }) })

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
