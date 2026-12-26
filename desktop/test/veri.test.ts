import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { finishedSample, results } from '../src/data/ornek'
import { TABLES, toTables } from '../src/engine/veritabani'
import type { AppState, Factor } from '../src/engine/types'
// @ts-expect-error düz JavaScript modülü
import { createServer } from '../supabase/functions/yaprak-veri/sunucu.js'
// @ts-expect-error düz JavaScript modülü
import { createData } from '../electron/veri.cjs'

const fmap = (s: AppState) => new Map<string, Factor>([...FACTORS, ...s.customFactors].map(f => [f.id, f])), tables = (s: AppState) => toTables(s, fmap(s))
const BOX = ['A', 'B'].map(c => c.repeat(43)), names = Object.keys(TABLES), logs: any[] = []
let db: PGlite, server: (r: Request) => Promise<Response>
const q = async (t: string, p?: unknown[]) => (await db.query(t, p as any)).rows as any[]
const raw = async (b: unknown) => { const r = await server(new Request('http://x', { method: 'POST', body: JSON.stringify(b) })); return { status: r.status, ...await r.json() } }
const pc = (box: string) => { let file: any = {}; const d = createData({ read: () => structuredClone(file), write: (x: any) => { file = structuredClone(x) }, url: () => 'https://x.supabase.co', remote: async (op: string, a: any) => { const r = await raw({ op, kutu: box, ...a }); if (r.hata) throw new Error(r.hata); return r.deger } }); return Object.assign(d, { file: () => file }) }

beforeAll(async () => {
  db = new PGlite(); await db.exec('create role anon; create role authenticated; alter default privileges in schema public grant all on tables to anon, authenticated')
  const dir = new URL('../supabase/migrations/', import.meta.url); for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
}, 60000)
afterAll(() => db.close())
beforeEach(async () => {
  logs.length = 0; await q('delete from public.sirketler'); await q('delete from yaprak.veri_sahipleri'); await q('delete from yaprak.form_kutulari')
  for (const b of BOX) await q(`insert into yaprak.form_kutulari (ozet, son_bakis) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), now())`, [b])
  server = createServer({ tx: (fn: any) => db.transaction(t => fn(async (a: string, b: any) => (await t.query(a, b)).rows)), log: (...a: unknown[]) => logs.push(a) })
})

describe('Supabase kopyası', () => {
  it('örnek şirketin bütün kayıtları tablolara girer, toplamlar programdakiyle aynı', async () => {
    const s = finishedSample('http://127.0.0.1'), t = tables(s), p = pc(BOX[0]); p.turn(true); expect(await p.save(t)).toBe(true); expect(logs).toEqual([])
    expect(p.info().counts).toEqual(Object.fromEntries(names.map(n => [n, t[n as 'urunler'].length])))
    const r = Object.fromEntries(results(s, fmap(s)).map(x => [x.key, x.value])), [y] = await q('select * from public.yillik_emisyonlar')
    expect([y.kapsam1_ton, y.kapsam2_ton, y.kapsam3_ton, y.toplam_ton].map(Number)).toEqual([r.s1, r.s2, r.s3, r.toplam].map(v => +v.toFixed(2)))
    expect(await q('select distinct ay from public.aylik_emisyonlar')).toHaveLength(12)
    expect(+(await q(`select besikten_kapiya_kg v from public.urun_ayak_izleri a join public.urunler u using (sirket_id) where u.id = a.urun_id and u.kod = 'PRF-6063'`))[0].v).toBeCloseTo(r.profil, 6)
    // Sütun adları tablodakilerle aynı: fazla ya da eksik alan sessizce kaybolmasın
    for (const n of names) { const cols = (await q(`select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1`, [n])).map(x => x.c).filter(c => c !== 'sirket_id').sort(); for (const row of t[n as 'urunler']) expect(Object.keys(row).sort(), n).toEqual(cols) }
  })
  it('yalnızca değişen satır yazılır; silinen kayıt tablodan da kalkar', async () => {
    const s = finishedSample('x'), p = pc(BOX[0]); p.turn(true); await p.save(tables(s)); const xmin = () => q('select id, xmin::text x from public.faaliyetler order by id'), before = await xmin()
    expect(await p.save(tables(s))).toBe(false); expect(await p.save(tables(s), true)).toBe(true); expect(await xmin()).toEqual(before)
    const [a, b, ...rest] = s.activities; await p.save(tables({ ...s, activities: [{ ...a, quantity: a.quantity + 1 }, ...rest] })); const after = await xmin()
    expect(after).toHaveLength(before.length - 1); expect(after.some(x => x.id === b.id)).toBe(false); expect(after.filter(x => !before.some(o => o.id === x.id && o.x === x.x)).map(x => x.id)).toEqual([a.id])
    expect(await p.save(tables({ ...s, flows: [], sites: s.sites.slice(1), company: { ...s.company, name: 'Yeni ad' } }))).toBe(true); expect(await q('select ad from public.sirketler')).toEqual([{ ad: 'Yeni ad' }]); expect(p.info().counts).toMatchObject({ tesisler: 1, akis_adimlari: 0, akis_baglantilari: 0 })
  })
  it('hata olursa tablolar önceki hâlinde kalır', async () => {
    const s = finishedSample('x'), t = tables(s), p = pc(BOX[0]); p.turn(true); await p.save(t)
    await expect(p.save({ ...t, tesisler: [], urunler: [] })).rejects.toThrow('önceki hâlinde'); expect((await q('select count(*)::int n from public.tesisler'))[0].n).toBe(2); expect(p.info().error).toContain('önceki')
    const { faaliyetler: _, ...eksik } = t; await expect(p.save(eksik)).rejects.toThrow('önceki'); expect((await q('select count(*)::int n from public.faaliyetler'))[0].n).toBe(253)
    await p.save(t, true); expect(p.info().error).toBe(null)
  })
  it('başka programın kopyasına yazılamaz, silinemez; sahipsiz kalan sürdürülür', async () => {
    const t = tables(finishedSample('x')), a = pc(BOX[0]); a.turn(true); await a.save(t); const id = a.file().sirket
    expect((await raw({ op: 'yaz', kutu: BOX[1], sirket: id, veri: t })).deger).toEqual({ sahip: false }); await raw({ op: 'sil', kutu: BOX[1], sirket: id }); expect(await q('select 1 from public.sirketler')).toHaveLength(1)
    expect((await raw({ op: 'yaz', kutu: 'C'.repeat(43), sirket: id, veri: t })).hata).toContain('bağlantısı geçersiz'); expect((await raw({ op: 'yaz', kutu: BOX[1], sirket: "x'; drop", veri: t })).hata).toBe('Geçersiz istek.')
    const b = pc(BOX[1]); b.turn(true); await b.save(t); expect(await q('select 1 from public.sirketler')).toHaveLength(2); await b.remove(); expect(await q('select sirket_id from public.sirketler')).toEqual([{ sirket_id: id }]); expect(b.info()).toMatchObject({ on: false, stored: false })
    await q('delete from yaprak.form_kutulari'); await q(`insert into yaprak.form_kutulari (ozet, son_bakis) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), now())`, [BOX[1]]); expect((await raw({ op: 'yaz', kutu: BOX[1], sirket: id, veri: t })).deger.sahip).toBe(true)
  })
  it('kapalıyken hiçbir şey gönderilmez; internet anahtarlarının tablolara yetkisi yok', async () => {
    const p = pc(BOX[0]); expect(await p.save(tables(finishedSample('x')), true)).toBe(false); expect(await q('select 1 from public.sirketler')).toHaveLength(0)
    for (const r of ['anon', 'authenticated']) for (const n of [...names, 'yillik_emisyonlar', 'aylik_emisyonlar']) expect((await q(`select has_table_privilege($1, $2, 'select,insert,update,delete') v`, [r, `public.${n}`]))[0].v, `${r} ${n}`).toBe(false)
    expect((await q(`select count(*)::int n from pg_tables where schemaname = 'public' and not rowsecurity`))[0].n).toBe(0)
    expect((await q(`select has_function_privilege('anon', 'yaprak.veri_yaz(uuid, jsonb)', 'execute') v`))[0].v).toBe(false)
  })
  it('yaprak şemasındaki görünümler public ile aynı satırları ve sütunları gösterir, dışarı kapalıdır', async () => {
    const p = pc(BOX[0]); p.turn(true); await p.save(tables(finishedSample('x')))
    for (const n of [...names, 'yillik_emisyonlar', 'aylik_emisyonlar']) {
      const rows = (sch: string) => q(`select to_jsonb(x) j from ${sch}.${n} x order by to_jsonb(x)::text`), a = await rows('public'); expect(a.length, n).toBeGreaterThan(0); expect(await rows('yaprak'), n).toEqual(a)
      expect((await q(`select has_table_privilege('anon', $1, 'select') or has_table_privilege('authenticated', $1, 'select') v`, [`yaprak.${n}`]))[0].v, n).toBe(false)
    }
    await p.remove(); expect(await q('select 1 from yaprak.faaliyetler')).toHaveLength(0)
  })
  it('olmayan kayda bakan kimlik boş yazılır, boş şirket de geçerlidir', async () => {
    const s = finishedSample('x'), bozuk: AppState = { ...s, partners: [], materials: [], meters: [], assets: [], sites: [] }, p = pc(BOX[0]); p.turn(true); expect(await p.save(tables(bozuk))).toBe(true); expect(await p.save(tables(emptyState()))).toBe(true)
    expect(JSON.stringify(tables({ ...s, partners: s.partners.map(x => ({ ...x, email: 'gizli@ornek.invalid' })) }))).not.toContain('gizli@')
  })
})
