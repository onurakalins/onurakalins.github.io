import { useMemo, useState } from 'react'
import { applyShipments, DIRECTIONS, guessShipColumns, MODES, planShipments, SHIP_FIELDS, vehiclesOf, type ShipField, type ShipItem, type ShipMap } from '../../engine/tasima'
import type { Direction } from '../../engine/types'
import type { SheetData } from '../../excel'
import { exact, nf, uid, update, useApp } from '../../store'
import { Button, LongTable, Notes, NumInput, Options, Page, Panel, Select } from '../kit'
import { dayLabel } from './Shipments'

// Aynı düzendeki dosyanın sütunları ve araç karşılıkları bu bilgisayarda hatırlanır
const KEY = 'yaprak-sevkiyat-esleme'
const stored = (): Record<string, ShipMap> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const start = (columns: string[]): ShipMap => stored()[columns.join('|')] ?? { cols: guessShipColumns(columns), fixed: {}, vehicles: {}, km: {} }
const keep = (columns: string[], m: ShipMap) => { try { const all = Object.entries(stored()).filter(([k]) => k !== columns.join('|')).slice(-19); localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...all, [columns.join('|'), { ...m, km: {} }]]))) } catch { /* hatırlanmazsa yeniden tahmin edilir */ } }
const STATUS: Record<ShipItem['status'], string> = { yeni: 'Yeni', guncel: 'Güncellenecek', ayni: 'Aynı', hata: 'Hatalı' }

export function ShipmentImport({ file, onClose }: { file: { name: string; sheets: SheetData[] }; onClose: () => void }) {
  const s = useApp(), [at, setAt] = useState(0), sheet = file.sheets[at], [m, setM] = useState(() => start(sheet.columns)), vehicles = useMemo(() => vehiclesOf(s).map(v => ({ value: v.id, label: v.name, group: MODES[v.mode] })), [s.vehicles])
  const need = SHIP_FIELDS.filter(f => f.required && !m.cols[f.key]).map(f => f.label.toLocaleLowerCase('tr')), plan = useMemo(() => need.length ? null : planShipments(s, sheet.rows, m), [s, sheet, m, need.length])
  // Mesafesi yazılan güzergâh listeden kalkmasın: ilk hâli gösterilir
  const missing = useMemo(() => need.length ? [] : planShipments(s, sheet.rows, { ...m, km: {} }).missing, [s, sheet, m.cols, m.fixed, m.vehicles, need.length])
  const unknown = useMemo(() => [...new Set([...(plan?.unknown ?? []), ...Object.keys(m.vehicles)])], [plan, m.vehicles])
  const items = plan?.items ?? [], c = (x: ShipItem['status']) => items.filter(i => i.status === x).length, n = c('yeni') + c('guncel'), order = { hata: 0, guncel: 1, yeni: 2, ayni: 3 }
  const reasons = [...items.filter(i => i.status === 'hata').reduce((a, i) => a.set(i.message!, [...(a.get(i.message!) ?? []), ...i.rows.slice(0, 1)]), new Map<string, number[]>())].slice(0, 8)
  const col = (k: ShipField, v: string) => { const cols = { ...m.cols }; if (v) cols[k] = v; else delete cols[k]; setM({ ...m, cols }) }, fix = (p: ShipMap['fixed']) => setM({ ...m, fixed: { ...m.fixed, ...p } })
  const fixed: Partial<Record<ShipField, { value: string; set: (v: string) => void; empty: string; options: { value: string; label: string; group?: string }[] }>> = {
    direction: { value: m.fixed.direction ?? '', set: v => fix({ direction: v as Direction || undefined }), empty: 'Yerlerden bulunsun', options: Object.entries(DIRECTIONS).map(([value, label]) => ({ value, label: `Hepsi ${label.toLocaleLowerCase('tr')}` })) },
    site: { value: m.fixed.site ?? '', set: v => fix({ site: v || undefined }), empty: 'Yerlerden bulunsun', options: s.sites.map(x => ({ value: x.id, label: `${x.code} ${x.name}` })) },
    unit: { value: m.fixed.unit ?? '', set: v => fix({ unit: v || undefined }), empty: 'Başlıktan bulunsun', options: [{ value: 't', label: 'Ton' }, { value: 'kg', label: 'Kilogram' }] },
    vehicle: { value: m.fixed.vehicle ?? '', set: v => fix({ vehicle: v || undefined }), empty: 'Hepsi için seçin', options: vehicles },
  }
  const save = () => { if (!plan) return; keep(sheet.columns, m); update(x => applyShipments(x, plan, uid), `${nf(n)} sevkiyat aktarıldı`, { src: file.name }); onClose() }
  const names = new Map(vehicles.map(v => [v.value, v.label]))
  return <Page title="Sevkiyatlar: Excel'den al" sub={`${file.name}, ${nf(sheet.rows.length)} satır`} actions={<Button onClick={onClose}>Vazgeç</Button>}>
    {file.sheets.length > 1 && <div className="filters"><Select label="Sayfa" value={String(at)} onChange={v => { setAt(+v); setM(start(file.sheets[+v].columns)) }} options={file.sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${nf(x.rows.length)} satır)` }))} /></div>}
    <Panel title="Sütunları eşleyin" sub="Sevkiyat numarası aynı olan satırlar tek sevkiyatın ayaklarıdır. Programda olan numara güncellenir, iki kez eklenmez."><div className="maprows">{SHIP_FIELDS.map(f => <div key={f.key} className={f.required && !m.cols[f.key] ? 'todo' : ''}><label htmlFor={`v-${f.key}`}>{f.label}{f.required && <abbr title="Zorunlu">*</abbr>}{f.hint && <small>{f.hint}</small>}</label>
      <select id={`v-${f.key}`} value={m.cols[f.key] ?? ''} onChange={e => col(f.key, e.target.value)}><option value="">Dosyada yok</option>{sheet.columns.map(o => <option key={o}>{o}</option>)}</select>
      {fixed[f.key] && !m.cols[f.key] ? <select aria-label={`${f.label} sütunu yoksa`} value={fixed[f.key]!.value} onChange={e => fixed[f.key]!.set(e.target.value)}><option value="">{fixed[f.key]!.empty}</option><Options options={fixed[f.key]!.options} /></select>
        : <span className="sample">{m.cols[f.key] && sheet.rows.slice(0, 3).map(r => { const v = r[m.cols[f.key]!]; return v instanceof Date ? dayLabel(v.toISOString().slice(0, 10)) : String(v ?? '') }).filter(Boolean).join(', ')}</span>}</div>)}</div></Panel>
    {!!unknown.length && <Panel title="Araç tiplerini eşleyin" sub="Dosyadaki bu adlar tanınmadı. Bir kez seçin, aynı düzendeki dosyada hatırlanır."><div className="maprows">{unknown.map(t => <div key={t} className={m.vehicles[t] ? '' : 'todo'}><label htmlFor={`a-${t}`}>{t}</label><select id={`a-${t}`} value={m.vehicles[t] ?? ''} onChange={e => { const v = { ...m.vehicles }; if (e.target.value) v[t] = e.target.value; else delete v[t]; setM({ ...m, vehicles: v }) }}><option value="">Seçin</option><Options options={vehicles} /></select><span /></div>)}</div></Panel>}
    {!!missing.length && <Panel title="Mesafeleri girin" sub="Bu güzergâhlar ilk kez geçiyor. Girdiğiniz mesafe ana veriye yazılır, bir daha sorulmaz."><div className="maprows">{missing.slice(0, 100).map(x => <div key={x.key} className={m.km[x.key] ? '' : 'todo'}><label htmlFor={`k-${x.key}`}>{x.origin} → {x.destination}<small>{MODES[x.mode]}, {nf(x.count)} satır</small></label><NumInput id={`k-${x.key}`} unit="km" nullable value={m.km[x.key]} onChange={v => { const km = { ...m.km }; if (v) km[x.key] = v; else delete km[x.key]; setM({ ...m, km }) }} /><span /></div>)}</div>{missing.length > 100 && <p className="muted">İlk 100 güzergâh gösteriliyor, toplam {nf(missing.length)}. Hepsini Ana veri kayıtları, Güzergâhlar sayfasına Excel ile de yükleyebilirsiniz.</p>}</Panel>}
    <Panel title="Önizleme" sub={need.length ? `Şu sütunları seçin: ${need.join(', ')}` : `${nf(c('yeni'))} yeni, ${nf(c('guncel'))} güncellenecek, ${nf(c('ayni'))} aynı, ${nf(c('hata'))} hatalı sevkiyat`} actions={<Button kind="primary" disabled={!n} onClick={save}>{n ? `${nf(n)} sevkiyatı aktar` : 'Aktar'}</Button>}>
      <Notes items={[...reasons.map(([text, r]) => ({ level: 'hata' as const, text: `${text} (satır ${r.slice(0, 5).join(', ')}${r.length > 5 ? ` ve ${nf(r.length - 5)} sevkiyat daha` : ''})` })), ...(plan?.repeated ? [{ level: 'uyari' as const, text: `${nf(plan.repeated)} satır birebir yineleniyor, bir kez alındı.` }] : [])]} />
      {!!items.length && <LongTable label="Önizleme" rows={[...items].sort((a, b) => order[a.status] - order[b.status] || a.rows[0] - b.rows[0])} head={<><th>Durum</th><th>Sevkiyat no</th><th>Tarih</th><th>Yön</th><th>Yol</th><th className="r">Ağırlık, t</th><th className="r">km</th></>} row={i => <tr key={`${i.no}-${i.rows[0]}`}><td><span className={`state ${i.status === 'hata' ? 'hata' : 'ok'}`}>{STATUS[i.status]}</span></td><td>{i.no}</td>
        {i.draft ? <><td className="nowrap">{dayLabel(i.draft.date)}</td><td>{DIRECTIONS[i.draft.direction]}{i.draft.payer && <small>Navlun müşteride</small>}</td><td>{i.draft.legs.map((l, k) => <div key={k}>{l.origin} → {l.destination}<small>{names.get(l.vehicleId)}{l.own ? ', kendi aracınız' : ''}</small></div>)}</td><td className="r">{exact(i.draft.tons)}</td><td className="r">{exact(i.draft.legs.reduce((a, l) => a + (l.km ?? 0), 0))}</td></> : <td colSpan={5}>{i.message}</td>}</tr>} />}</Panel>
  </Page>
}
