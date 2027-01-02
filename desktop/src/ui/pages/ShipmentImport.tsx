import { useMemo, useState, type ReactNode } from 'react'
import { fold, type RawRow } from '../../engine/importer'
import { rowLimitHit } from '../../engine/sync'
import { applyShipments, DIRECTIONS, guessShipColumns, MODES, planShipments, SHIP_FIELDS, vehiclesOf, type ShipField, type ShipItem, type ShipMap, type ShipOptions } from '../../engine/tasima'
import { shipWrites } from '../../engine/tasimaCekme'
import type { Connection, Direction, RouteInfo } from '../../engine/types'
import type { SheetData } from '../../excel'
import { exact, nf, uid, update, useApp } from '../../store'
import { Button, LongTable, Notes, NumInput, Options, Page, Panel, Select } from '../kit'
import { dayLabel } from './Shipments'

// Aynı düzendeki dosyanın sütunları ve araç karşılıkları bu bilgisayarda hatırlanır
const KEY = 'yaprak-sevkiyat-esleme'
const stored = (): Record<string, ShipMap> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const start = (columns: string[]): ShipMap => stored()[columns.join('|')] ?? { cols: guessShipColumns(columns), fixed: {}, vehicles: {}, km: {} }
const keep = (columns: string[], m: ShipMap) => { try { const all = Object.entries(stored()).filter(([k]) => k !== columns.join('|')).slice(-19); localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...all, [columns.join('|'), { ...m, km: {} }]]))) } catch { /* hatırlanmazsa yeniden tahmin edilir */ } }
const STATUS: Record<ShipItem['status'], [string, string]> = { hata: ['hata', 'Eksik'], silinecek: ['tekrar', 'Kaynakta yok'], cakisma: ['tekrar', 'Başka kaynaktan var, atlanacak'], guncel: ['ok', 'Güncellenecek'], yeni: ['ok', 'Yeni'], ayni: ['ok', 'Aynı'] }
const ORDER = Object.keys(STATUS)

export function ShipmentImport({ file, onClose, tools }: { tools?: ReactNode; file: { name: string; sheets: SheetData[] }; onClose: () => void }) {
  const [at, setAt] = useState(0), sheet = file.sheets[at], [m, setM] = useState(() => start(sheet.columns))
  return <Page title="Sevkiyatlar: Excel'den al" sub={`${file.name}, ${nf(sheet.rows.length)} satır`} actions={<Button onClick={onClose}>Vazgeç</Button>}>
    {(tools || file.sheets.length > 1) && <div className="filters">{tools}{file.sheets.length > 1 && <Select label="Sayfa" value={String(at)} onChange={v => { setAt(+v); setM(start(file.sheets[+v].columns)) }} options={file.sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${nf(x.rows.length)} satır)` }))} />}</div>}
    <ShipmentMapper key={at} rows={sheet.rows} columns={sheet.columns} value={m} onChange={setM} name={file.name} onDone={() => { keep(sheet.columns, m); onClose() }} /></Page>
}

/** Sütun eşleme, eksik bilgiler ve önizleme. conn verilirse sevkiyatlar bağlantının önceki kayıtlarıyla eşitlenir. */
export function ShipmentMapper({ rows, columns, value: m, onChange: setM, name, conn, options = {}, onDone }: { rows: RawRow[]; columns: string[]; value: ShipMap; onChange: (m: ShipMap) => void; name: string; conn?: Connection; options?: ShipOptions; onDone: (n: number) => void }) {
  const s = useApp(), [take, setTake] = useState(false), [drop, setDrop] = useState(true), vehicles = useMemo(() => vehiclesOf(s).map(v => ({ value: v.id, label: v.name, group: MODES[v.mode] })), [s.vehicles]), opt = useMemo(() => ({ ...options, take }), [options, take])
  const need = SHIP_FIELDS.filter(f => f.required && !m.cols[f.key]).map(f => f.label.toLocaleLowerCase('tr')), plan = useMemo(() => need.length ? null : planShipments(s, rows, m, opt), [s, rows, m, opt, need.length])
  // Doldurulan satır listeden kalkmasın: ilk hâli gösterilir
  const bare = useMemo(() => need.length ? null : planShipments(s, rows, { ...m, routes: {}, km: {} }, opt), [s, rows, m.cols, m.fixed, m.vehicles, opt, need.length]), codes = bare?.codes ?? []
  const missing = useMemo(() => need.length ? [] : planShipments(s, rows, { ...m, km: {} }, opt).missing, [s, rows, m.cols, m.fixed, m.vehicles, m.routes, opt, need.length])
  const unknown = useMemo(() => [...new Set([...(plan?.unknown ?? []), ...Object.keys(m.vehicles)])], [plan, m.vehicles])
  const items = plan?.items ?? [], c = (x: ShipItem['status']) => items.filter(i => i.status === x).length, n = plan ? shipWrites(plan) : 0, limit = conn ? rowLimitHit(conn, rows.length) : null, from = conn ? 'Kaynakta' : 'Dosyada'
  const reasons = [...items.filter(i => i.status === 'hata').reduce((a, i) => a.set(i.message!, [...(a.get(i.message!) ?? []), ...i.rows.slice(0, 1)]), new Map<string, number[]>())].slice(0, 8)
  const col = (k: ShipField, v: string) => { const cols = { ...m.cols }; if (v) cols[k] = v; else delete cols[k]; setM({ ...m, cols }) }, fix = (p: ShipMap['fixed']) => setM({ ...m, fixed: { ...m.fixed, ...p } })
  const route = (code: string, p: RouteInfo) => setM({ ...m, routes: { ...m.routes, [fold(code)]: { ...m.routes?.[fold(code)], ...p } } })
  const fixed: Partial<Record<ShipField, { value: string; set: (v: string) => void; empty: string; options: { value: string; label: string; group?: string }[] }>> = {
    direction: { value: m.fixed.direction ?? '', set: v => fix({ direction: v as Direction || undefined }), empty: 'Yerlerden bulunsun', options: Object.entries(DIRECTIONS).map(([value, label]) => ({ value, label: `Hepsi ${label.toLocaleLowerCase('tr')}` })) },
    site: { value: m.fixed.site ?? '', set: v => fix({ site: v || undefined }), empty: 'Yerlerden bulunsun', options: s.sites.map(x => ({ value: x.id, label: `${x.code} ${x.name}` })) },
    unit: { value: m.fixed.unit ?? '', set: v => fix({ unit: v || undefined }), empty: 'Başlıktan bulunsun', options: [{ value: 't', label: 'Ton' }, { value: 'kg', label: 'Kilogram' }] },
    vehicle: { value: m.fixed.vehicle ?? '', set: v => fix({ vehicle: v || undefined }), empty: 'Güzergâhın taşıma yolundan bulunsun', options: vehicles },
  }
  const save = () => { if (plan && n) update(x => applyShipments(x, plan, uid, !drop), `${nf(n)} sevkiyat aktarıldı`, { src: name }); onDone(n) }
  const names = new Map(vehicles.map(v => [v.value, v.label]))
  const home = (x: { site?: string; inbound?: boolean }): RouteInfo => x.site ? x.inbound ? { destination: x.site } : { origin: x.site } : {}
  return <>
    <Panel title="Sütunları eşleyin" sub={`Sevkiyat numarası aynı olan satırlar tek sevkiyatın ayakları ya da kalemleridir. Programda olan numara güncellenir, iki kez eklenmez.${conn ? ' Eşlemediğiniz alanlarda burada yazdığınız değer korunur.' : ''}`}><div className="maprows">{SHIP_FIELDS.map(f => <div key={f.key} className={f.required && !m.cols[f.key] ? 'todo' : ''}><label htmlFor={`v-${f.key}`}>{f.label}{f.required && <abbr title="Zorunlu">*</abbr>}{f.hint && <small>{f.hint}</small>}</label>
      <select id={`v-${f.key}`} value={m.cols[f.key] ?? ''} onChange={e => col(f.key, e.target.value)}><option value="">{from} yok</option>{columns.map(o => <option key={o} value={o}>{o}</option>)}</select>
      {fixed[f.key] && !m.cols[f.key] ? <select aria-label={`${f.label} sütunu yoksa`} value={fixed[f.key]!.value} onChange={e => fixed[f.key]!.set(e.target.value)}><option value="">{fixed[f.key]!.empty}</option><Options options={fixed[f.key]!.options} /></select>
        : <span className="sample">{m.cols[f.key] && rows.slice(0, 3).map(r => { const v = r[m.cols[f.key]!], d = String(v ?? '').match(/^\/Date\((\d+)/); return v instanceof Date || d ? dayLabel(new Date(d ? +d[1] : +(v as Date)).toISOString().slice(0, 10)) : String(v ?? '') }).filter(Boolean).join(', ')}</span>}</div>)}</div></Panel>
    {!!unknown.length && <Panel title="Araç tiplerini eşleyin" sub={`${from}ki bu adlar tanınmadı. Bir kez seçin, sonra hatırlanır.`}><div className="maprows">{unknown.map(t => <div key={t} className={m.vehicles[t] ? '' : 'todo'}><label htmlFor={`a-${t}`}>{t}</label><select id={`a-${t}`} value={m.vehicles[t] ?? ''} onChange={e => { const v = { ...m.vehicles }; if (e.target.value) v[t] = e.target.value; else delete v[t]; setM({ ...m, vehicles: v }) }}><option value="">Seçin</option><Options options={vehicles} /></select><span /></div>)}</div></Panel>}
    {!!codes.length && <Panel title="Güzergâh kodlarını tanıtın" sub="Bu kodlar ana veride yok. Nereden, nereye ve mesafeyi yazın; ana veriye bu kodla eklenir. Kodlar çoksa Güzergâhlar sayfasından SAP ya da Excel ile topluca alın."><div className="scroll"><table className="edit"><thead><tr><th>Kod</th><th>Nereden</th><th>Nereye</th><th>Taşıma yolu</th><th>Mesafe</th></tr></thead><tbody>{codes.slice(0, 100).map(x => { const v = { ...home(x), ...m.routes?.[fold(x.code)] }, put = (p: RouteInfo) => route(x.code, { ...home(x), ...p }); return <tr key={x.code}><td>{x.code}<small>{nf(x.count)} satır</small></td>
      <td><input aria-label={`${x.code} nereden`} value={v.origin ?? ''} onChange={e => put({ origin: e.target.value })} /></td><td><input aria-label={`${x.code} nereye`} value={v.destination ?? ''} onChange={e => put({ destination: e.target.value })} /></td>
      <td><select aria-label={`${x.code} taşıma yolu`} value={v.mode ?? 'kara'} onChange={e => put({ mode: e.target.value as RouteInfo['mode'] })}>{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td><td><NumInput aria-label={`${x.code} mesafe`} unit="km" nullable value={v.km} onChange={km => put({ km: km || undefined })} /></td></tr> })}</tbody></table></div>{codes.length > 100 && <p className="muted">İlk 100 kod gösteriliyor, toplam {nf(codes.length)}.</p>}</Panel>}
    {!!missing.length && <Panel title="Mesafeleri girin" sub="Bu güzergâhlar ilk kez geçiyor. Girdiğiniz mesafe ana veriye yazılır, bir daha sorulmaz."><div className="maprows">{missing.slice(0, 100).map(x => <div key={x.key} className={m.km[x.key] ? '' : 'todo'}><label htmlFor={`k-${x.key}`}>{x.origin} → {x.destination}<small>{MODES[x.mode]}, {nf(x.count)} satır</small></label><NumInput id={`k-${x.key}`} unit="km" nullable value={m.km[x.key]} onChange={v => { const km = { ...m.km }; if (v) km[x.key] = v; else delete km[x.key]; setM({ ...m, km }) }} /><span /></div>)}</div>{missing.length > 100 && <p className="muted">İlk 100 güzergâh gösteriliyor, toplam {nf(missing.length)}. Hepsini Güzergâhlar sayfasına Excel ile de yükleyebilirsiniz.</p>}</Panel>}
    <Panel title="Önizleme" sub={need.length ? `Şu sütunları seçin: ${need.join(', ')}` : [`${nf(c('yeni'))} yeni`, `${nf(c('guncel'))} güncellenecek`, `${nf(c('ayni'))} aynı`, ...(c('silinecek') ? [`${nf(c('silinecek'))} kaynakta yok`] : []), ...(c('cakisma') ? [`${nf(c('cakisma'))} başka kaynaktan`] : []), `${nf(c('hata'))} eksik sevkiyat`].join(', ')} actions={<Button kind="primary" disabled={!plan || !n && !conn} onClick={save}>{n ? `${nf(n)} sevkiyatı aktar` : conn ? 'Eşlemeyi kaydet' : 'Aktar'}</Button>}>
      <Notes items={[...(limit ? [{ level: 'uyari' as const, text: `Yanıt ${nf(limit)} satırlık sınıra dayandı, eksik olabilir. Bağlantının parametrelerine daha büyük bir RowCount ekleyin.` }] : []),
        ...reasons.map(([text, r]) => ({ level: 'hata' as const, text: `${text} (satır ${r.slice(0, 5).join(', ')}${r.length > 5 ? ` ve ${nf(r.length - 5)} sevkiyat daha` : ''})` })), ...(plan?.repeated ? [{ level: 'uyari' as const, text: `${nf(plan.repeated)} satır birebir yineleniyor, bir kez alındı.` }] : []),
        ...(plan?.flat ? [{ level: 'uyari' as const, text: `${nf(plan.flat)} sevkiyatın bütün kalemlerinde aynı ağırlık yazıyor. Sütun sevkiyatın toplam ağırlığıysa kalem ağırlığını seçin, yoksa ağırlık katlanır.` }] : []),
        ...(plan?.carriers.length ? [{ level: 'bilgi' as const, text: `${nf(plan.carriers.length)} yeni nakliyeci ana veriye eklenecek: ${plan.carriers.slice(0, 5).join(', ')}${plan.carriers.length > 5 ? ' ve diğerleri' : ''}.` }] : [])]} />
      {(!!c('cakisma') || take) && <label className="check"><input type="checkbox" checked={take} onChange={e => setTake(e.target.checked)} />Elle ya da Excel'den girilmiş aynı numaralı sevkiyatları da bu bağlantı güncellesin</label>}
      {!!c('silinecek') && <label className="check"><input type="checkbox" checked={drop} onChange={e => setDrop(e.target.checked)} />Kaynakta artık olmayan {nf(c('silinecek'))} sevkiyatı sil. İşaretlemezseniz elle girilmiş gibi kalırlar.</label>}
      {!!items.length && <LongTable label="Önizleme" rows={[...items].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.rows[0] ?? 0) - (b.rows[0] ?? 0))} head={<><th>Durum</th><th>Sevkiyat no</th><th>Tarih</th><th>Yön</th><th>Yol</th><th className="r">Ağırlık, t</th><th className="r">km</th></>} row={i => <tr key={`${i.no}-${i.rows[0]}`}><td><span className={`state ${STATUS[i.status][0]}`}>{STATUS[i.status][1]}</span>{i.jump && <small>Büyük fark</small>}</td><td>{i.no}</td>
        {i.draft ? <><td className="nowrap">{dayLabel(i.draft.date)}</td><td>{DIRECTIONS[i.draft.direction]}{i.draft.payer && <small>Navlun müşteride</small>}</td><td>{i.draft.legs.map((l, k) => <div key={k}>{l.origin} → {l.destination}<small>{names.get(l.vehicleId)}{l.own ? ', kendi aracınız' : ''}</small></div>)}</td><td className="r">{exact(i.draft.tons)}</td><td className="r">{exact(i.draft.legs.reduce((a, l) => a + (l.km ?? 0), 0))}</td></> : <td colSpan={5}>{i.message}</td>}</tr>} />}</Panel>
  </>
}
