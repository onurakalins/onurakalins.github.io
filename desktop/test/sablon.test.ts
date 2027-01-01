import ExcelJS from 'exceljs'
import { describe, expect, it, vi } from 'vitest'
import { emptyState } from '../src/data/bos'
import { FACTORS } from '../src/data/factors'
import { emptyMapping, guessFields, guessTarget, parseRows, applyParsed, suggestValues, type RawRow } from '../src/engine/importer'
import { applyMaster, guessColumns, planMaster } from '../src/engine/master'
import { buildTemplate, isMaster, isTarget, kindOfSheet, TEMPLATE_KINDS } from '../src/engine/sablon'
import { applyShipments, freightCalculator, guessShipColumns, planShipments, SHIP_FIELDS } from '../src/engine/tasima'
import type { Factor } from '../src/engine/types'
import { readWorkbook, templateBytes } from '../src/excel'

vi.mock('../src/store', () => ({ saveFile: () => {} }))

const factors = new Map<string, Factor>(FACTORS.map(f => [f.id, f]))
let n = 0; const uid = () => `id${++n}`
const open = async (b: Uint8Array) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b.buffer as ArrayBuffer); return wb }
const file = (b: Uint8Array) => new File([b as BlobPart], 'sablon.xlsx')

describe('Excel şablonları', () => {
  it('her veri türünün bir şablonu var ve sayfa adından tanınıyor', () => {
    expect(new Set(TEMPLATE_KINDS).size).toBe(15)
    const all = TEMPLATE_KINDS.map(k => buildTemplate(emptyState(), FACTORS, k))
    expect(new Set(all.map(t => t.file)).size).toBe(15)
    for (const t of all) { expect(kindOfSheet(t.title)).toBe(t.kind); expect(t.title.length).toBeLessThan(32); for (const c of t.cols.filter(c => c.required)) expect(c.examples[0], `${t.kind}.${c.key}`).not.toBe('') }
    expect(kindOfSheet('Sayfa1')).toBeUndefined()
  })
  it('bütün sütunlar kendiliğinden eşlenir', () => {
    for (const k of TEMPLATE_KINDS) {
      const t = buildTemplate(emptyState(), FACTORS, k), heads = t.cols.map(c => c.head), got: Record<string, string | undefined> = isMaster(k) ? guessColumns(k, heads) : k === 'sevkiyat' ? guessShipColumns(heads) : guessFields(heads, k)
      expect(got, k).toEqual(Object.fromEntries(t.cols.map(c => [c.key, c.head])))
    }
    expect(SHIP_FIELDS.length).toBe(23)
  })
  it('boş şablon veri sayılmaz', async () => { await expect(readWorkbook(file(await templateBytes(buildTemplate(emptyState(), FACTORS, 'plaka'))))).rejects.toThrow('veri satırı') })
  it('örnekler sırayla boş programa hatasız girer ve birbirine bağlanır', async () => {
    let s = emptyState(); const year = s.company.year
    for (const k of TEMPLATE_KINDS) {
      const t = buildTemplate(s, FACTORS, k), wb = await open(await templateBytes(t)), ws = wb.worksheets[0]
      expect(ws.name).toBe(t.title)
      const rows = [0, 1].map(i => t.cols.map(c => c.examples[i])).filter(r => r.some(x => x !== ''))
      rows.forEach((r, i) => r.forEach((v, j) => { if (v !== '') ws.getCell(i + 2, j + 1).value = v }))
      const sheets = await readWorkbook(file(new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer)))
      expect(sheets.length, k).toBe(1); const sh = sheets[0]; expect(sh.rows.length, k).toBe(rows.length)
      if (isMaster(k)) { const plan = planMaster(s, factors, k, sh.rows, guessColumns(k, sh.columns)); expect(plan.map(p => p.message ?? p.status), k).toEqual(rows.map(() => 'yeni')); s = applyMaster(s, k, plan, uid) }
      else if (isTarget(k)) {
        if (k !== 'faaliyet') expect(guessTarget(sh.columns, sh.rows, s)).toBe(k)
        const base = { ...emptyMapping(k), fields: guessFields(sh.columns, k) }, m = { ...base, values: suggestValues(sh.rows as RawRow[], base, s, FACTORS) }, parsed = parseRows(sh.rows, m, s, factors)
        expect(parsed.map(p => p.message ?? p.status), k).toEqual(rows.map(() => 'ok')); s = applyParsed(s, parsed, 'x', 'excel', k, uid)
      } else { const plan = planShipments(s, sh.rows, { cols: guessShipColumns(sh.columns), fixed: {}, vehicles: {}, km: {} }); expect(plan.items.map(i => i.message ?? i.status)).toEqual(['yeni', 'yeni']); s = applyShipments(s, plan, uid) }
    }
    const [a, b] = s.shipments.map(freightCalculator(s, factors))
    expect([a.legs[0].ours, b.legs[0].ours].map(Boolean)).toEqual([false, true]); expect(a.tkm).toBe(24 * 610); expect(b.tkm).toBe(18 * 450)
    expect(s.trucks.find(x => x.plate === '34 ORN 103')?.from).toBe(`${year}-07-01`); expect(s.fuelLogs.map(x => x.quantity)).toEqual([1850, 1790]); expect(s.products[0].production[year]).toBe(625)
  })
  it('açılır listeler programdaki kayıtlardan gelir, liste sayfası gizlidir', async () => {
    const wb = await open(await templateBytes(buildTemplate(emptyState(), FACTORS, 'malzeme')))
    expect(wb.worksheets.map(w => w.state)).toEqual(['visible', 'visible', 'veryHidden'])
    const c = wb.worksheets[0].getCell('D2').dataValidation; expect(c.type).toBe('list'); expect(c.formulae[0]).toContain('Listeler!$D$1:$D$71')
    expect(wb.worksheets[0].getColumn(1).numFmt).toBe('@')
  })
})
