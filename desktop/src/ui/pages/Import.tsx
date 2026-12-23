import { useState } from 'react'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { emptyMapping, guessFields, suggestValues } from '../../engine/importer'
import type { Mapping } from '../../engine/types'
import { exportTable, readWorkbook, type SheetData } from '../../excel'
import { factorMap, getState, nf, run, toast, uid, update, useApp } from '../../store'
import { Button, Page, Panel, Select } from '../kit'
import { Mapper, TARGETS } from './Mapper'

const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))

export function ImportPage() {
  const s = useApp()
  const [file, setFile] = useState(''), [sheets, setSheets] = useState<SheetData[]>([]), [at, setAt] = useState(0), [m, setM] = useState<Mapping | null>(null), [over, setOver] = useState(false)
  const pick = (sh: SheetData[], i: number) => {
    setAt(i)
    const st = getState(), saved = st.mappings.find(x => same(x.columns, sh[i].columns))
    if (saved) { setM(saved.mapping); toast(`"${saved.name}" eşlemesi uygulandı`); return }
    const score = TARGETS.map(t => ({ t: t.value, f: guessFields(sh[i].columns, t.value) }))
    const target = score.find(x => x.f.tag)?.t ?? score.find(x => x.t === 'uretim' && x.f.product && !guessFields(sh[i].columns, 'faaliyet').unit)?.t ?? 'faaliyet'
    const base = { ...emptyMapping(target), fields: guessFields(sh[i].columns, target) }
    setM({ ...base, values: suggestValues(sh[i].rows, base, st, [...factorMap(st).values()]) })
  }
  const open = async (f?: File) => { if (!f) return; const sh = await readWorkbook(f); setFile(f.name); setSheets(sh); pick(sh, 0) }
  const sheet = sheets[at]
  const done = () => {
    if (m && sheet) update(x => ({ ...x, mappings: [{ id: uid(), name: file, columns: sheet.columns, mapping: m }, ...x.mappings.filter(o => !same(o.columns, sheet.columns))].slice(0, 30) }))
    setSheets([]); setM(null)
  }
  const undoBatch = (id: string) => update(x => ({ ...x, activities: x.activities.filter(a => a.batchId !== id), readings: x.readings.filter(a => a.batchId !== id), batches: x.batches.filter(b => b.id !== id) }), 'Aktarım geri alındı', { src: 'Aktarımı silme' })
  const y = s.company.year, site = s.sites[0]?.code ?? '1000'
  return <Page title="Excel aktarımı" sub="Dosyanızın düzenini değiştirmeniz gerekmez. Sütunları bir kez eşlersiniz, aynı düzendeki dosyalar sonra kendiliğinden eşlenir."
    actions={sheet ? <Button onClick={() => { setSheets([]); setM(null) }}>Başka dosya seç</Button> : <Button onClick={() => run(exportTable('yaprak-sablon.xlsx', 'Faaliyet', ['Dönem', 'Enerji türü', 'Miktar', 'Birim', 'Tesis', 'Belge no'], [[`01.${y}`, 'Doğalgaz', 12500, 'Sm3', site, 'FTR-001'], [`01.${y}`, 'Elektrik', 250000, 'kWh', site, 'FTR-002'], [`01.${y}`, 'Motorin', 1800, 'L', site, '']]))}>Örnek şablon indir</Button>}>
    {!sheet || !m ? <>
      <label className={`drop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); run(open(e.dataTransfer.files[0])) }}>
        <Upload size={28} aria-hidden /><strong>Dosyayı buraya bırakın ya da seçin</strong><span>.xlsx ve .csv</span>
        <input type="file" accept=".xlsx,.csv,.txt" onChange={e => { run(open(e.target.files?.[0])); e.target.value = '' }} /></label>
      {!!s.batches.length && <Panel title="Aktarım geçmişi"><table><thead><tr><th>Tarih</th><th>Kaynak</th><th>Veri türü</th><th className="r">Aktarılan</th><th className="r">Atlanan</th><th /></tr></thead><tbody>{s.batches.map(b => <tr key={b.id}>
        <td>{new Date(b.at).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{b.name}</td><td>{TARGETS.find(t => t.value === b.target)?.label}</td><td className="r">{nf(b.rows)}</td><td className="r">{nf(b.skipped)}</td>
        <td className="r">{b.target !== 'uretim' && b.id !== 'b0' && <Button kind="ghost" onClick={() => undoBatch(b.id)}>Bu aktarımı sil</Button>}</td></tr>)}</tbody></table></Panel>}
    </> : <>
      <div className="filters"><span className="fileName"><FileSpreadsheet size={18} aria-hidden />{file}</span>{sheets.length > 1 && <Select label="Sayfa" value={String(at)} onChange={v => pick(sheets, +v)} options={sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${nf(x.rows.length)} satır)` }))} />}</div>
      <Mapper rows={sheet.rows} columns={sheet.columns} mapping={m} setMapping={setM} onDone={done} source="excel" name={file} />
    </>}
  </Page>
}
