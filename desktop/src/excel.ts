import { T } from './dil'
import { en } from './dil/cevir'
import type ExcelJS from 'exceljs'
import { columnFormat } from './engine/bicim'
import type { RawRow } from './engine/importer'
import type { FormBook } from './engine/tedarikci'
import type { Template } from './engine/sablon'
import { saveFile } from './store'

type Cell = string | number | null | undefined
const lib = async () => (await import('exceljs')).default as unknown as typeof ExcelJS
export interface Sheet { name: string; head: string[]; rows: Cell[][]; intro?: string[] }

/** Ekran İngilizceyse sayfa adları, başlıklar ve hazır metinler de İngilizce yazılır; sözlükte olmayan şirket ve kayıt adları değişmez. raw: dili ayrıca seçilen çıktı olduğu gibi yazılır. */
const cell = (c: Cell): Cell => typeof c === 'string' ? T(c) : c ?? ''
export async function buildWorkbook(sheets: Sheet[], raw = false): Promise<Uint8Array> {
  const X = await lib(), wb = new X.Workbook(), tr = raw ? (t: string) => t : T
  wb.creator = 'Yaprak'
  for (const s of sheets) {
    const ws = wb.addWorksheet(tr(s.name).slice(0, 31)), head = s.head.map(tr), rows = s.rows.map(r => r.map(c => raw ? c ?? '' : cell(c)))
    for (const t of s.intro ?? []) ws.addRow([tr(t)]).font = { italic: true, color: { argb: 'FF4A6153' } }
    if (s.intro?.length) ws.addRow([])
    const h = ws.addRow(head)
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF146C3A' } } })
    // Formül enjeksiyonunu önle: metin her zaman metin olarak yazılır
    for (const r of rows) ws.addRow(r)
    s.head.forEach((t, i) => {
      const col = ws.getColumn(i + 1)
      col.width = Math.min(48, Math.max(head[i].length, ...rows.slice(0, 200).map(r => typeof r[i] === 'number' ? 12 : String(r[i] ?? '').length)) + 2)
      const fmt = columnFormat(t, s.rows.map(r => r[i]))
      if (fmt) col.eachCell(c => { if (typeof c.value === 'number') c.numFmt = fmt })
    })
    ws.views = [{ state: 'frozen', ySplit: (s.intro?.length ? s.intro.length + 1 : 0) + 1 }]
  }
  return new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer)
}
export const exportSheets = async (file: string, sheets: Sheet[], raw = false) => saveFile(file, await buildWorkbook(sheets, raw))
export const exportTable = (file: string, name: string, head: string[], rows: Cell[][]) => exportSheets(file, [{ name, head, rows }])

/** Tedarikçiye gönderilen form: doldurulacak hücreler sarı, hazır gelenler gri, seçimli sütunlar açılır listeli */
export async function formBytes(b: FormBook): Promise<Uint8Array> {
  const X = await lib(), wb = new X.Workbook(), fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } }), line = { style: 'thin' as const, color: { argb: 'FFC9D3CC' } }
  wb.creator = 'Yaprak'
  const g = wb.addWorksheet(b.guide.name); g.getColumn(1).width = 110
  b.guide.lines.forEach((t, i) => { const r = g.addRow([t]); r.alignment = { wrapText: true, vertical: 'top' }; if (!i) r.font = { bold: true, size: 14, color: { argb: 'FF146C3A' } } })
  for (const s of b.sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }] }), h = ws.addRow(s.head)
    h.height = 34; h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.alignment = { wrapText: true, vertical: 'middle' }
    h.eachCell(c => { c.fill = fill('FF146C3A') })
    s.cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width })
    for (const r of s.rows) {
      const row = ws.addRow(r)
      s.cols.forEach((c, i) => {
        const cell = row.getCell(i + 1)
        cell.fill = fill(c.input ? 'FFFFF8DC' : 'FFEDF1EE'); cell.border = { top: line, left: line, bottom: line, right: line }
        if (c.num) cell.numFmt = '#,##0.00####'
        if (c.date) cell.numFmt = 'dd.mm.yyyy'
        if (c.list) cell.dataValidation = { type: 'list', allowBlank: true, formulae: [`"${c.list.join(',')}"`] }
      })
    }
  }
  return new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer)
}
export const saveForm = async (file: string, b: FormBook) => saveFile(file, await formBytes(b))

const GUIDE = 'Nasıl doldurulur', LISTS = 'Listeler'
/** Boş şablon: ilk sayfa doldurulur, ikincisi sütunları örnekle anlatır. Açılır listeler programdaki kayıtlardan gelir, listede olmayan değer de yazılabilir. */
export async function templateBytes(t: Template): Promise<Uint8Array> {
  const X = await lib(), wb = new X.Workbook(), fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } }), name = 'Calibri', guide = T(GUIDE), lists = T(LISTS), title = T(t.title), white = { name, bold: true, color: { argb: 'FFFFFFFF' } }
  wb.creator = 'Yaprak'
  const ws = wb.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] }), g = wb.addWorksheet(guide), l = wb.addWorksheet(lists)
  const h = ws.addRow(t.cols.map(c => T(c.head))); h.height = 24
  t.cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1), head = h.getCell(i + 1)
    col.width = Math.min(34, Math.max(T(c.head).length, ...c.examples.map(x => String(x).length)) + 4); col.numFmt = c.text ? '@' : '#,##0.00####'
    head.numFmt = '@'; head.font = white; head.fill = fill(c.required ? 'FF146C3A' : 'FF7A8F82'); head.alignment = { vertical: 'middle' }
    if (!c.list) return
    c.list.forEach((x, r) => { const cell = l.getCell(r + 1, i + 1); cell.numFmt = '@'; cell.value = T(x) })
    const a = ws.getColumn(i + 1).letter
    for (let r = 2; r <= 501; r++) ws.getCell(r, i + 1).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [`${lists}!$${a}$1:$${a}$${c.list.length}`] }
  })
  l.state = 'veryHidden'
  const lines = [`${t.title}: bu dosya nasıl doldurulur?`, `1. "${t.title}" sayfasına geçin, başlıkların altına her satıra bir kayıt yazın ya da kendi listenizden yapıştırın.`, '2. Koyu yeşil sütunlar zorunlu, gri sütunlar isteğe bağlı. Bilmediğiniz hücreyi boş bırakın.', '3. Dosyayı kaydedip programda Excel aktarımı sayfasına bırakın. Aşağıdaki örnekler programa alınmaz.']
  lines.forEach((x, i) => { g.addRow([T(x)]).font = i ? { name } : { name, bold: true, size: 14, color: { argb: 'FF146C3A' } } }); g.addRow([])
  const gh = g.addRow(['Sütun', 'Zorunlu mu?', 'Ne yazılır?', 'Örnek 1', 'Örnek 2'].map(T)); gh.eachCell(c => { c.font = white; c.fill = fill('FF146C3A') })
  for (const c of t.cols) { const r = g.addRow([T(c.head), T(c.required ? 'Evet' : 'Hayır'), T(c.note), ...c.examples.map(cell)]); r.alignment = { wrapText: true, vertical: 'top' }; r.getCell(1).font = { name, bold: c.required } }
  ;[30, 13, 70, 34, 34].forEach((w, i) => { g.getColumn(i + 1).width = w })
  return new Uint8Array(await wb.xlsx.writeBuffer() as ArrayBuffer)
}
export const saveTemplate = async (t: Template) => saveFile(t.file, await templateBytes(t))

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
  // Programın kendi açıklama ve liste sayfaları veri değildir
  const sheets = wb.worksheets.filter(ws => ws.name !== GUIDE && ws.name !== en(GUIDE) && ws.state !== 'veryHidden').map(ws => {
    const grid: unknown[][] = []
    ws.eachRow(r => { const a: unknown[] = []; r.eachCell({ includeEmpty: true }, (c, i) => { a[i - 1] = plain(c.value) }); grid.push(a) })
    return toSheet(ws.name, grid)
  }).filter(s => s.rows.length)
  if (!sheets.length) throw new Error('Dosyada veri satırı bulunamadı.')
  return sheets
}
