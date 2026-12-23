import type ExcelJS from 'exceljs'
import { columnFormat } from './engine/bicim'
import type { RawRow } from './engine/importer'
import { saveFile } from './store'

type Cell = string | number | null | undefined
const lib = async () => (await import('exceljs')).default as unknown as typeof ExcelJS
export interface Sheet { name: string; head: string[]; rows: Cell[][]; intro?: string[] }

export async function buildWorkbook(sheets: Sheet[]): Promise<Uint8Array> {
  const X = await lib(), wb = new X.Workbook()
  wb.creator = 'Yaprak'
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31))
    for (const t of s.intro ?? []) ws.addRow([t]).font = { italic: true, color: { argb: 'FF4A6153' } }
    if (s.intro?.length) ws.addRow([])
    const h = ws.addRow(s.head)
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF146C3A' } } })
    // Formül enjeksiyonunu önle: metin her zaman metin olarak yazılır
    for (const r of s.rows) ws.addRow(r.map(c => c ?? ''))
    s.head.forEach((t, i) => {
      const col = ws.getColumn(i + 1)
      col.width = Math.min(48, Math.max(t.length, ...s.rows.slice(0, 200).map(r => typeof r[i] === 'number' ? 12 : String(r[i] ?? '').length)) + 2)
      const fmt = columnFormat(t, s.rows.map(r => r[i]))
      if (fmt) col.eachCell(c => { if (typeof c.value === 'number') c.numFmt = fmt })
    })
    ws.views = [{ state: 'frozen', ySplit: (s.intro?.length ? s.intro.length + 1 : 0) + 1 }]
  }
  return new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer)
}
export const exportSheets = async (file: string, sheets: Sheet[]) => saveFile(file, await buildWorkbook(sheets))
export const exportTable = (file: string, name: string, head: string[], rows: Cell[][]) => exportSheets(file, [{ name, head, rows }])

export interface SheetData { name: string; columns: string[]; rows: RawRow[] }

function toSheet(name: string, grid: unknown[][]): SheetData {
  // Başlık satırı: ilk 15 satırda en çok farklı metin olan. Birleştirilmiş başlıklar aynı metni yineler.
  let hi = 0, best = -1
  grid.slice(0, 15).forEach((r, i) => { const n = new Set(r.filter(c => typeof c === 'string' && c.trim())).size; if (n > best) { best = n; hi = i } })
  const seen = new Map<string, number>()
  const columns = Array.from(grid[hi] ?? [], (c, i) => {
    const t = String(c ?? '').trim() || `Sütun ${i + 1}`, k = seen.get(t) ?? 0
    seen.set(t, k + 1)
    return k ? `${t} (${k + 1})` : t
  })
  const rows = grid.slice(hi + 1).filter(r => r.some(c => c != null && String(c).trim() !== '')).map(r => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? ''])))
  return { name, columns, rows }
}
const plain = (v: ExcelJS.CellValue): unknown => {
  if (v == null || typeof v !== 'object' || v instanceof Date) return v
  if ('result' in v) return plain(v.result as ExcelJS.CellValue)
  if ('richText' in v) return v.richText.map(t => t.text).join('')
  if ('text' in v) return plain(v.text as ExcelJS.CellValue)
  return ''
}
/** Tırnaklı alanları ve ; , sekme ayraçlarını destekler. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, ''), first = t.slice(0, t.search(/\r?\n|$/))
  const sep = [';', '\t', ','].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const out: string[][] = []; let row: string[] = [], cell = '', q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); out.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out
}
export async function readWorkbook(file: File): Promise<SheetData[]> {
  if (/\.(csv|txt)$/i.test(file.name)) {
    const buf = await file.arrayBuffer()
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { text = new TextDecoder('windows-1254').decode(buf) }
    return [toSheet(file.name, parseCsv(text))]
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Desteklenen dosyalar: .xlsx ve .csv. Eski .xls dosyasını Excel ile .xlsx olarak kaydedin.')
  const X = await lib(), wb = new X.Workbook()
  try { await wb.xlsx.load(await file.arrayBuffer()) } catch { throw new Error('Dosya açılamadı. Bozuk ya da parola korumalı olabilir.') }
  const sheets = wb.worksheets.map(ws => {
    const grid: unknown[][] = []
    ws.eachRow(r => { const a: unknown[] = []; r.eachCell({ includeEmpty: true }, (c, i) => { a[i - 1] = plain(c.value) }); grid.push(a) })
    return toSheet(ws.name, grid)
  }).filter(s => s.rows.length)
  if (!sheets.length) throw new Error('Dosyada veri satırı bulunamadı.')
  return sheets
}
