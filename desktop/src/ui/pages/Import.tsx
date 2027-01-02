import { loc } from '../../engine/bicim'
import { useState } from 'react'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { emptyMapping, guessFields, guessTarget, suggestValues } from '../../engine/importer'
import { isMaster, isTarget, kindOfSheet, type SheetKind } from '../../engine/sablon'
import { looksShipped } from '../../engine/tasimaCekme'
import type { ImportTarget, Mapping } from '../../engine/types'
import { readWorkbook, type SheetData } from '../../excel'
import { factorMap, getState, nf, run, toast, uid, update, useApp } from '../../store'
import { Button, Page, Panel, Select } from '../kit'
import { KindSelect, TemplateList } from '../Sablon'
import { Mapper, TARGETS } from './Mapper'
import { MasterImport } from './Master'
import { ShipmentImport } from './ShipmentImport'

const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))

export function ImportPage() {
  const s = useApp()
  const [file, setFile] = useState(''), [sheets, setSheets] = useState<SheetData[]>([]), [at, setAt] = useState(0), [m, setM] = useState<Mapping | null>(null), [over, setOver] = useState(false), [kind, setKind] = useState<SheetKind | null>(null)
  const pick = (sh: SheetData[], i: number, told?: ImportTarget) => {
    setAt(i)
    const st = getState(), saved = st.mappings.find(x => same(x.columns, sh[i].columns))
    if (saved) { setM(saved.mapping); toast(`"${saved.name}" eşlemesi uygulandı`); return }
    const target = told ?? guessTarget(sh[i].columns, sh[i].rows, st)
    const base = { ...emptyMapping(target), fields: guessFields(sh[i].columns, target) }
    setM({ ...base, values: suggestValues(sh[i].rows, base, st, [...factorMap(st).values()]) })
  }
  /** Tüketim, okuma ve üretim bu sayfada eşlenir; ana veri ve sevkiyat kendi aktarım ekranında */
  const choose = (k: SheetKind) => {
    setKind(k)
    if (!isTarget(k)) return
    const base = { ...emptyMapping(k), fields: guessFields(sheets[at].columns, k) }, st = getState()
    setM({ ...base, values: suggestValues(sheets[at].rows, base, st, [...factorMap(st).values()]) })
  }
  const open = async (f?: File) => {
    if (!f) return
    const sh = await readWorkbook(f), k = kindOfSheet(sh[0].name) ?? (looksShipped(sh[0].columns) ? 'sevkiyat' : undefined); setFile(f.name); setSheets(sh); setKind(null)
    if (k && !isTarget(k)) setKind(k); else pick(sh, 0, k)
  }
  const reset = () => { setSheets([]); setM(null); setKind(null) }
  const sheet = sheets[at]
  const done = () => {
    if (m && sheet) update(x => ({ ...x, mappings: [{ id: uid(), name: file, columns: sheet.columns, mapping: m }, ...x.mappings.filter(o => !same(o.columns, sheet.columns))].slice(0, 30) }))
    reset()
  }
  const undoBatch = (id: string) => update(x => ({ ...x, activities: x.activities.filter(a => a.batchId !== id), readings: x.readings.filter(a => a.batchId !== id), batches: x.batches.filter(b => b.id !== id) }), 'Aktarım geri alındı', { src: 'Aktarımı silme' })
  if (sheet && kind && !isTarget(kind)) { const p = { file: { name: file, sheets }, onClose: reset, tools: <KindSelect value={kind} onChange={choose} /> }; return isMaster(kind) ? <MasterImport key={file + kind} kind={kind} {...p} /> : <ShipmentImport key={file} {...p} /> }
  return <Page db={['veri_aktarimlari', 'sutun_eslemeleri']} title="Excel aktarımı" sub="Dosyanızın düzenini değiştirmeniz gerekmez. Sütunları bir kez eşlersiniz, aynı düzendeki dosyalar sonra kendiliğinden eşlenir."
    actions={sheet && <Button onClick={reset}>Başka dosya seç</Button>}>
    {!sheet || !m ? <>
      <label className={`drop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); run(open(e.dataTransfer.files[0])) }}>
        <Upload size={28} aria-hidden /><strong>Dosyayı buraya bırakın ya da seçin</strong><span>.xlsx ve .csv. Hangi veri olduğunu program tanır</span>
        <input type="file" accept=".xlsx,.csv,.txt" onChange={e => { run(open(e.target.files?.[0])); e.target.value = '' }} /></label>
      <TemplateList />
      {!!s.batches.length && <Panel title="Aktarım geçmişi" sub="Excel'den alınan ve SAP'den çekilen kayıtlar. Bir aktarımı silerseniz onunla gelen kayıtlar da silinir."><table><thead><tr><th>Tarih</th><th>Kaynak</th><th>Veri türü</th><th className="r">Aktarılan</th><th className="r">Atlanan</th><th /></tr></thead><tbody>{s.batches.map(b => <tr key={b.id}>
        <td>{new Date(b.at).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{b.name}</td><td>{TARGETS.find(t => t.value === b.target)?.label}</td><td className="r">{nf(b.rows)}</td><td className="r">{nf(b.skipped)}</td>
        <td className="r">{b.target !== 'uretim' && b.id !== 'b0' && <Button kind="ghost" onClick={() => undoBatch(b.id)}>Bu aktarımı sil</Button>}</td></tr>)}</tbody></table></Panel>}
    </> : <>
      <div className="filters"><span className="fileName"><FileSpreadsheet size={18} aria-hidden />{file}</span><KindSelect value={m.target} onChange={choose} />{sheets.length > 1 && <Select label="Sayfa" value={String(at)} onChange={v => pick(sheets, +v)} options={sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${nf(x.rows.length)} satır)` }))} />}</div>
      <Mapper rows={sheet.rows} columns={sheet.columns} mapping={m} setMapping={setM} onDone={done} source="excel" name={file} />
    </>}
  </Page>
}
