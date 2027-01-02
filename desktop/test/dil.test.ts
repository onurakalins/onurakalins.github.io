import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ExcelJS from 'exceljs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { finishedSample } from '../src/data/ornek'
import { lang, setLang, setReportLang, T } from '../src/dil'
import EN from '../src/dil/en.json'
import { en } from '../src/dil/cevir'
import { jsx, jsxs } from '../src/dil/jsx-runtime'
import { gun, nf, parseTyped, pct } from '../src/engine/bicim'
import { computeRows, sumRows } from '../src/engine/calc'
import { applyParsed, emptyMapping, guessFields, guessTarget, parseRows, suggestValues, type RawRow } from '../src/engine/importer'
import { applyMaster, guessColumns, planMaster } from '../src/engine/master'
import { buildTemplate, isMaster, isTarget, kindOfSheet, TEMPLATE_KINDS } from '../src/engine/sablon'
import { applyShipments, guessShipColumns, planShipments } from '../src/engine/tasima'
import type { Factor } from '../src/engine/types'
import { buildWorkbook, readWorkbook, templateBytes } from '../src/excel'

vi.mock('../src/store', () => ({ saveFile: () => {} }))
afterEach(() => setLang('tr'))
const factors = new Map<string, Factor>(FACTORS.map(f => [f.id, f]))
const open = async (b: Uint8Array) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b.buffer as ArrayBuffer); return wb }

describe('sözlük', () => {
  it('değişen yerlerin sayısı iki dilde aynıdır', () => {
    const count = (s: string, r: RegExp) => (s.match(r) ?? []).length
    expect(Object.entries(EN).filter(([a, b]) => !b.trim() || count(a, /\{[#\d]?\}/g) !== count(b, /\{[#\d]?\}/g) || count(a, /<\d>/g) !== count(b, /<\d>/g))).toEqual([])
  })
  it('bütün hazır faktör adları çevrilir', () => {
    expect(FACTORS.filter(f => /[çğışöüÇĞİŞÖÜ]/.test(en(f.name).replace(/Türkiye/g, ''))).map(f => en(f.name))).toEqual([])
  })
  it('kalıbı, sayıyı, ayı ve yüzdeyi doğru çevirir', () => {
    expect(en('12 kayıt')).toBe('12 records'); expect(en('1 kayıt')).toBe('1 record'); expect(en('Ara 2026')).toBe('Dec 2026')
    expect(en('Araç tipleri 17')).toBe('Vehicle types 17'); expect(en('%12,5')).toBe('12,5%'); expect(en('Kapsam 1')).toBe('Scope 1'); expect(en('2.665,00 (−%50)')).toBe('2.665,00 (−50%)'); expect(en('Elektrik, dağıtım hattı (Türkiye), 2024')).toBe('Electricity, distribution grid (Türkiye), 2024')
  })
  it('kullanıcının yazdığı adı değiştirmez', () => { for (const s of ['Örnek Yapı Malzemeleri Ltd.', 'KTH-GAZ-F1', 'Ayşe Yılmaz', '34 ABC 123', 'Çelikhane 2']) expect(en(s)).toBe(s) })
})
describe('dil seçimi', () => {
  it('sayıyı, yüzdeyi ve tarihi dilin düzeninde yazar ve okur', () => {
    expect([nf(1234.5, 2), pct(.125), parseTyped('1.234,56')]).toEqual(['1.234,50', '%12,5', 1234.56])
    setLang('en'); expect([nf(1234.5, 2), pct(.125), parseTyped('1,234.56'), parseTyped('12.5')]).toEqual(['1,234.50', '12.5%', 1234.56, 12.5]); expect(gun('2026-04-03')).toMatch(/Apr/)
  })
  it('rapor dili yalnızca rapor açıkken geçerlidir', () => { setReportLang('en'); expect(T('Kapsam 1')).toBe('Scope 1'); setReportLang(null); expect(lang()).toBe('tr') })
  it('öğelerin metnini çevirir, Türkçede olduğu gibi bırakır', () => {
    const el = () => renderToStaticMarkup(createElement(Fragment, null, jsxs('p', { title: 'Kaydet', children: [3, ' kayıt'] }), jsx('b', { children: 'Örnek Yapı Ltd.' })))
    expect(el()).toBe('<p title="Kaydet">3 kayıt</p><b>Örnek Yapı Ltd.</b>'); setLang('en'); expect(el()).toBe('<p title="Save">3 records</p><b>Örnek Yapı Ltd.</b>')
  })
  it('dil hesabı değiştirmez', () => {
    const total = () => { const s = finishedSample('http://x'), f = new Map([...FACTORS, ...s.customFactors].map(x => [x.id, x])); return sumRows(computeRows(s, f, { year: 2026 })).total }, tr = total(); setLang('en'); expect(total()).toBe(tr)
  })
})
describe('İngilizce Excel', () => {
  it('İngilizce şablonlar Türkçeleriyle aynı kaydı üretir', async () => {
    const run = async (l: 'tr' | 'en', reader = l) => {
      let s = emptyState(), n = 0; const uid = () => `id${++n}`
      for (const k of TEMPLATE_KINDS) {
        setLang(l); const t = buildTemplate(s, FACTORS, k), wb = await open(await templateBytes(t)), ws = wb.worksheets[0]
        expect(ws.name).toBe(T(t.title)); expect(kindOfSheet(ws.name)).toBe(k)
        const rows = [0, 1].map(i => t.cols.map(c => c.examples[i])).filter(r => r.some(x => x !== ''))
        // Listeden seçilen değer ekranın dilinde, adlar iki dosyada da aynı yazılır
        rows.forEach((r, i) => r.forEach((v, j) => { if (v !== '') ws.getCell(i + 2, j + 1).value = t.cols[j].list && typeof v === 'string' ? T(v) : v }))
        const sh = (await readWorkbook(new File([new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer) as BlobPart], 'a.xlsx')))[0]; setLang(reader)
        if (isMaster(k)) { const plan = planMaster(s, factors, k, sh.rows, guessColumns(k, sh.columns)); expect(plan.map(p => p.message ?? p.status), `${l} ${k}`).toEqual(rows.map(() => 'yeni')); s = applyMaster(s, k, plan, uid) }
        else if (isTarget(k)) {
          if (k !== 'faaliyet') expect(guessTarget(sh.columns, sh.rows, s), `${l} ${k}`).toBe(k)
          const base = { ...emptyMapping(k), fields: guessFields(sh.columns, k) }, m = { ...base, values: suggestValues(sh.rows as RawRow[], base, s, FACTORS) }, parsed = parseRows(sh.rows, m, s, factors)
          expect(parsed.map(p => p.message ?? p.status), `${l} ${k}`).toEqual(rows.map(() => 'ok')); s = applyParsed(s, parsed, 'x', 'excel', k, uid)
        } else { const plan = planShipments(s, sh.rows, { cols: guessShipColumns(sh.columns), fixed: {}, vehicles: {}, km: {} }); expect(plan.items.map(i => i.message ?? i.status), l).toEqual(['yeni', 'yeni']); s = applyShipments(s, plan, uid) }
      }
      return JSON.parse(JSON.stringify(s, (k, v) => k === 'at' ? 0 : v))
    }
    const tr = await run('tr'); expect(await run('en')).toEqual(tr); expect(await run('en', 'tr')).toEqual(tr)
  })
  it('dili ayrıca seçilen çıktı çevrilmez', async () => {
    setLang('en'); const sheets = [{ name: 'Mallar', head: ['Malzeme'], rows: [['Evet']] }]
    expect((await open(await buildWorkbook(sheets))).worksheets[0].getCell('A1').value).toBe('Material'); expect((await open(await buildWorkbook(sheets, true))).worksheets[0].getCell('A1').value).toBe('Malzeme')
  })
})
