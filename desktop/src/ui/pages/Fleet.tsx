import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { FUELS, FUEL_BY, fuelPlan, isOurs, oddFuel, OWNERS, per100, plateKey, setOwner, showPlate, unknownPlates, type FuelResult, type Unknown } from '../../engine/arac'
import { computeRows, sumRows } from '../../engine/calc'
import { MASTER, type Rec } from '../../engine/master'
import { DIRECTIONS, freightCalculator, LEVELS, MODES, vehiclesOf, type LegResult } from '../../engine/tasima'
import type { Ownership, Shipment, Term, Truck } from '../../engine/types'
import { exportTable, readWorkbook, type SheetData } from '../../excel'
import { exact, go, monthName, nf, periodLabel, run, uid, update, useApp, useFactors } from '../../store'
import { Alv, type Col, type Status } from '../Alv'
import { Button, Empty, Modal, Notes, Page, ScopeTag, Segmented, Text } from '../kit'
import { MasterImport, RecordForm } from './Master'

type Tab = 'sefer' | 'yakit' | 'plaka'
interface Trip { key: string; x: Shipment; l: LegResult; category: 4 | 9 }
interface Log { key: string; r: FuelResult }
interface Car { key: string; t: Truck; litre: number; trips: number; /** Yakıt kayıtlarının hepsi elektrik */ el?: boolean }
const carScope = (x: Car) => !isOurs(x.t) ? 3 : x.el ? 2 : 1
const day = (d?: string) => d ? d.split('-').reverse().join('.') : '', OK: Status = { light: 'ok', text: 'Tamam' }

export function Fleet({ id }: { id?: string }) {
  const s = useApp(), factors = useFactors(), year = s.company.year, [tab, setTab] = useState<Tab>(id === 'yakit' || id === 'plaka' ? id : 'sefer')
  const [site, setSite] = useState(''), [from, setFrom] = useState(1), [to, setTo] = useState(12), [plate, setPlate] = useState(''), [carrier, setCarrier] = useState(''), [own, setOwn] = useState(''), [wrong, setWrong] = useState(false)
  const [edit, setEdit] = useState<{ kind: 'plaka' | 'yakit'; rec: Rec } | null>(null), [file, setFile] = useState<{ kind: 'plaka' | 'yakit'; name: string; sheets: SheetData[] } | null>(null), waiting = useMemo(() => unknownPlates(s, factors, year), [s, factors, year]), [ask, setAsk] = useState<string[] | null>(id === 'sor' && waiting.length ? [] : null)
  const names = useMemo(() => new Map([...s.carriers, ...s.sites, ...s.partners, ...vehiclesOf(s)].map(x => [x.id, x.name])), [s]), odd = useMemo(() => oddFuel(s.fuelLogs), [s.fuelLogs])
  const inside = (period: string) => period.startsWith(String(year)) && +period.slice(5, 7) >= from && +period.slice(5, 7) <= to, key = plateKey(plate)
  const allTrips = useMemo(() => { const calc = freightCalculator(s, factors); return s.shipments.filter(x => x.date.startsWith(String(year))).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no, 'tr')).flatMap(x => { const r = calc(x); return r.legs.map((l): Trip => ({ key: `${x.id}|${l.leg.id}`, x, l, category: r.category })) }) }, [s, factors, year])
  const logs = useMemo(() => fuelPlan(s, factors).list.map((r): Log => ({ key: r.log.id, r })).sort((a, b) => b.r.log.period.localeCompare(a.r.log.period) || a.r.log.name.localeCompare(b.r.log.name, 'tr')), [s, factors])

  const tripStatus = (t: Trip): Status => t.l.error ? { light: 'hata', text: t.l.error } : t.l.ours && t.l.leg.plate && !t.l.burned ? { light: 'uyari', text: 'Bu ay yakıt kaydı yok' } : OK
  const logStatus = ({ r }: Log): Status => r.status === 'sahipsiz' ? { light: 'hata', text: 'Aracın sahipliği bilinmiyor' } : r.status === 'celiski' ? { light: 'hata', text: 'Mazotu kim alıyor?' } : r.status === 'tesis' ? { light: 'hata', text: 'Aracın tesisi seçilmedi' } : r.status === 'faktor' ? { light: 'hata', text: 'Yakıt türü tanınmadı' } : odd.has(r.log.id) ? { light: 'uyari', text: `Öteki aylarda ${exact(odd.get(r.log.id)!)} / 100 km` } : OK
  const ownerText = (o?: Ownership | null) => o ? OWNERS[o] : 'Bilinmiyor'
  const trips = allTrips.filter(t => inside(t.x.date.slice(0, 7)) && (!site || t.x.siteId === site) && (!key || plateKey(t.l.leg.plate).includes(key)) && (!carrier || t.l.leg.carrierId === carrier) && (!own || (t.l.owner.own ?? 'yok') === own) && (!wrong || tripStatus(t).light !== 'ok'))
  const fuels = logs.filter(({ r }) => inside(r.log.period) && (!site || r.siteId === site) && (!key || plateKey(r.log.plate).includes(key)) && (!carrier || r.truck?.carrierId === carrier) && (!own || (r.term?.own ?? 'yok') === own) && (!wrong || logStatus({ key: '', r }).light !== 'ok'))
  const cars = useMemo(() => { const m = new Map(s.trucks.map(t => [plateKey(t.plate), { key: t.id, t, litre: 0, trips: 0 } as Car])); for (const { r } of logs) if (r.log.period.startsWith(String(year))) { const c = m.get(plateKey(r.log.plate)); if (c) { c.litre += r.log.quantity; c.el = c.el !== false && r.log.fuelId === 'el-dist' } } for (const t of allTrips) if (t.l.leg.plate) { const c = m.get(plateKey(t.l.leg.plate)); if (c) c.trips++ } return [...m.values()] }, [s.trucks, logs, allTrips, year])
  const fleet = cars.filter(({ t }) => (!site || t.siteId === site) && (!key || plateKey(t.plate).includes(key)) && (!carrier || t.carrierId === carrier) && (!own || t.own === own))

  const ours = fuels.filter(x => x.r.term && isOurs(x.r.term) && x.r.status === 'ok'), litre = (l: Log[]) => l.reduce((a, x) => a + (FUELS.find(f => f.id === x.r.log.fuelId)?.unit === 'L' ? x.r.log.quantity : 0), 0), kg1 = ours.reduce((a, x) => a + x.r.kg, 0), kg3 = trips.reduce((a, t) => a + (t.l.scope === 3 ? t.l.kg : 0), 0)
  // Aynı seferdeki ikinci teslimatın yolu yeniden sayılmaz
  const driven = new Map(trips.filter(t => t.l.ours && t.l.leg.plate).map(t => [t.l.leg.trip ? `${t.l.leg.trip}|${t.l.leg.routeId}` : t.key, t.l.km])), road = [...driven.values()].reduce((a, v) => a + v, 0), meter = ours.reduce((a, x) => a + (x.r.log.km ?? 0), 0)
  const kgCell = (kg: number, scope: number | null) => scope == null ? '' : exact(kg / 1000)

  const tripCols: Col<Trip>[] = [
    { key: 'ay', label: 'Ay', get: t => t.x.date.slice(0, 7), show: t => periodLabel(t.x.date.slice(0, 7)), group: true }, { key: 'tarih', label: 'Tarih', get: t => t.x.date, show: t => day(t.x.date) }, { key: 'sefer', label: 'Sefer no', get: t => t.l.leg.trip ?? '' },
    { key: 'no', label: 'Teslimat', get: t => t.x.no, cell: t => <button type="button" className="linkish" onClick={() => go('sevkiyat', t.x.id)}>{t.x.no}</button> }, { key: 'yon', label: 'Yön', get: t => DIRECTIONS[t.x.direction], group: true },
    { key: 'plaka', label: 'Plaka', get: t => t.l.leg.plate ? showPlate(t.l.leg.plate) : '', cell: t => t.l.leg.plate ? showPlate(t.l.leg.plate) : t.l.vehicle && t.l.vehicle.mode !== 'kara' ? <span className="muted">{MODES[t.l.vehicle.mode]}</span> : '', tip: 'Gemi, tren ve uçakta plaka olmaz', group: true }, { key: 'sahip', label: 'Sahiplik', get: t => ownerText(t.l.owner.own), group: true }, { key: 'nak', label: 'Nakliyeci', get: t => names.get(t.l.leg.carrierId ?? t.l.owner.truck?.carrierId ?? '') ?? '', group: true },
    { key: 'yol', label: 'Güzergâh', get: t => t.l.route?.name ?? '', group: true }, { key: 'km', label: 'km', get: t => t.l.km, num: true }, { key: 'ton', label: 't', get: t => t.x.tons, num: true }, { key: 'tkm', label: 't.km', get: t => t.l.tkm, num: true, sum: true },
    { key: 'yakit', label: 'Yakıt', get: t => t.l.burned?.quantity, num: true, sum: true, tip: 'Seferin yakıtı ya da aylık yakıttan yük ve km oranında düşen pay. Litre, elektrikte kWh' }, { key: 'kg', label: 't CO₂e', get: t => t.l.error ? null : t.l.kg / 1000, num: true, sum: true },
    { key: 'kapsam', label: 'Kapsam', get: t => t.l.scope === 3 ? `Kapsam 3, kategori ${t.category}` : t.l.scope ? `Kapsam ${t.l.scope}` : '', cell: t => t.l.scope ? <><ScopeTag scope={t.l.scope} /><small className="nowrap">{t.l.scope === 3 ? `${t.category}. kategori` : 'yakıt listesinde sayılır'}</small></> : '', group: true }, { key: 'dayanak', label: 'Dayanak', get: t => t.l.error ? '' : LEVELS[t.l.level], group: true },
  ]
  const logCols: Col<Log>[] = [
    { key: 'ay', label: 'Ay', get: x => x.r.log.period, show: x => periodLabel(x.r.log.period), group: true }, { key: 'plaka', label: 'Plaka', get: x => showPlate(x.r.log.plate), cell: x => <button type="button" className="linkish nowrap" onClick={() => setEdit({ kind: 'yakit', rec: x.r.log as unknown as Rec })}>{showPlate(x.r.log.plate)}</button>, group: true },
    { key: 'sahip', label: 'Sahiplik', get: x => ownerText(x.r.term?.own), group: true }, { key: 'alan', label: 'Yakıtı alan', get: x => x.r.term ? FUEL_BY[isOurs(x.r.term) ? 'biz' : x.r.term.fuelBy ?? 'nakliyeci'] : '', group: true }, { key: 'tesis', label: 'Tesis', get: x => names.get(x.r.siteId) ?? '', group: true },
    { key: 'tur', label: 'Yakıt', get: x => FUELS.find(f => f.id === x.r.log.fuelId)?.label ?? x.r.log.fuelId, group: true }, { key: 'litre', label: 'Litre ya da kWh', get: x => x.r.log.quantity, num: true, sum: true }, { key: 'km', label: 'km', get: x => x.r.log.km, num: true, sum: true },
    { key: 'yuz', label: '100 km\'de', get: x => per100(x.r.log), num: true, tip: '100 km\'de tüketilen litre ya da kWh', sum: l => { const k = l.filter(x => x.r.log.km), km = k.reduce((a, x) => a + x.r.log.km!, 0); return km ? k.reduce((a, x) => a + x.r.log.quantity, 0) / km * 100 : null } },
    { key: 'kg', label: 't CO₂e', get: x => x.r.status === 'ok' ? x.r.kg / 1000 : null, cell: x => x.r.status === 'ok' ? kgCell(x.r.kg, x.r.scope) : '', num: true, sum: true }, { key: 'kapsam', label: 'Kapsam', get: x => x.r.status === 'ok' ? `Kapsam ${x.r.scope}` : '', cell: x => x.r.status === 'ok' && x.r.scope ? <><ScopeTag scope={x.r.scope} />{x.r.scope === 3 && !x.r.counted && <small className="nowrap">seferlere dağıtıldı</small>}</> : '', group: true },
  ]
  const carCols: Col<Car>[] = [
    { key: 'plaka', label: 'Plaka', get: x => showPlate(x.t.plate), cell: x => <button type="button" className="linkish nowrap" onClick={() => setEdit({ kind: 'plaka', rec: x.t as unknown as Rec })}>{showPlate(x.t.plate)}</button> }, { key: 'sahip', label: 'Sahiplik', get: x => OWNERS[x.t.own], cell: x => <>{OWNERS[x.t.own]}{x.t.past?.map((p, i) => <small key={i} className="nowrap">{day(p.to)} tarihine kadar {OWNERS[p.own].toLocaleLowerCase('tr')}</small>)}</>, group: true },
    { key: 'alan', label: 'Yakıtı alan', get: x => FUEL_BY[isOurs(x.t) ? 'biz' : x.t.fuelBy ?? 'nakliyeci'], group: true }, { key: 'bas', label: 'Başlangıç', get: x => x.t.from ?? '', show: x => day(x.t.from) }, { key: 'bit', label: 'Bitiş', get: x => x.t.to ?? '', show: x => day(x.t.to) },
    { key: 'tip', label: 'Araç tipi', get: x => names.get(x.t.vehicleId ?? '') ?? '', group: true }, { key: 'tesis', label: 'Tesis', get: x => names.get(x.t.siteId ?? '') ?? '', group: true }, { key: 'nak', label: 'Nakliyeci', get: x => names.get(x.t.carrierId ?? '') ?? '', group: true },
    { key: 'sefer', label: `Sefer, ${year}`, get: x => x.trips, show: x => nf(x.trips), num: true, sum: true }, { key: 'litre', label: `Yakıt, ${year}`, get: x => x.litre, num: true, sum: true }, { key: 'kapsam', label: 'Kapsam', get: x => `Kapsam ${carScope(x)}`, cell: x => <ScopeTag scope={carScope(x)} />, group: true },
  ]
  const carStatus = ({ t }: Car): Status => waiting.some(w => plateKey(w.plate) === plateKey(t.plate)) ? { light: 'hata', text: 'Mazotu kim alıyor?' } : !t.siteId && s.sites.length > 1 && isOurs(t) ? { light: 'uyari', text: 'Tesisi seçilmedi' } : t.to && t.to < `${year}-12-31` && !t.past?.length ? { light: 'uyari', text: `Dönemi ${day(t.to)} tarihinde bitiyor` } : OK
  const openCar = (p: string) => { const t = s.trucks.find(x => plateKey(x.plate) === plateKey(p)); if (t) setEdit({ kind: 'plaka', rec: t as unknown as Rec }); else setAsk([p]) }
  const fixTrip = (t: Trip) => t.l.leg.plate && !t.l.owner.own ? setAsk([t.l.leg.plate]) : t.l.error ? go('sevkiyat', t.x.id) : setEdit({ kind: 'yakit', rec: { ...structuredClone(MASTER.yakit.blank), id: '', plate: t.l.leg.plate, period: t.x.date.slice(0, 7) } })
  const fixLog = ({ r }: Log) => r.status === 'sahipsiz' || r.status === 'celiski' ? setAsk([r.log.plate]) : r.status === 'tesis' ? openCar(r.log.plate) : setEdit({ kind: 'yakit', rec: r.log as unknown as Rec })
  const blank = (kind: 'plaka' | 'yakit') => setEdit({ kind, rec: { ...structuredClone(MASTER[kind].blank), id: '', ...(kind === 'plaka' ? { siteId: site || (s.sites[0]?.id ?? '') } : { period: `${year}-${String(from).padStart(2, '0')}` }) } })
  const read = (kind: 'plaka' | 'yakit', f?: File) => f && run(readWorkbook(f).then(sheets => setFile({ kind, name: f.name, sheets })))
  const template = (kind: 'plaka' | 'yakit') => run(kind === 'plaka'
    ? exportTable('yaprak-arac-sablonu.xlsx', 'Araçlar', ['Plaka', 'Sahiplik', 'Yakıtı alan', 'Başlangıç', 'Bitiş', 'Araç tipi', 'Tesis'], [['34 ABC 123', 'Öz mal', '', '', '', 'Tır', s.sites[0]?.code ?? ''], ['34 ABC 124', 'Kiralık', '', `01.07.${year}`, `30.06.${year + 1}`, 'Tır', s.sites[0]?.code ?? ''], ['34 ABC 125', 'Nakliyeci', 'Biz', '', '', 'Tır', s.sites[0]?.code ?? '']])
    : exportTable('yaprak-arac-yakiti-sablonu.xlsx', 'Araç yakıtı', ['Plaka', 'Ay', 'Yakıt türü', 'Litre', 'km'], [['34 ABC 123', `01.${year}`, 'Motorin', 1850, 6100], ['34 ABC 123', `02.${year}`, 'Motorin', 1790, 5900]]))
  const tools = (kind: 'plaka' | 'yakit') => <><Button onClick={() => { const c = s.connections.find(x => x.master === kind); go('baglanti', c ? undefined : `yeni:${kind}`) }}>SAP'den çek</Button><Button onClick={() => template(kind)}>Şablonu indir</Button>
    <label className="btn plain">Excel'den al<input type="file" accept=".xlsx,.csv,.txt" hidden onChange={e => { read(kind, e.target.files?.[0]); e.target.value = '' }} /></label><Button kind="primary" icon={<Plus size={16} />} onClick={() => blank(kind)}>{kind === 'plaka' ? 'Araç' : 'Yakıt'} ekle</Button></>
  if (file) return <MasterImport key={file.name} kind={file.kind} file={file} onClose={() => setFile(null)} />

  const lost = waiting.filter(w => w.litre || w.trips)
  return <Page wide db={['araclar', 'arac_yakitlari', 'sevkiyatlar', 'sevkiyat_ayaklari', 'nakliyeciler']} title="Araçlar ve yakıt" sub={`${year} yılı, ${nf(s.trucks.length)} araç. Sahiplik bir kez girilir, kapsamı program bulur: öz mal ve kiralık Kapsam 1, nakliyeci Kapsam 3.`}>
    {!!lost.length && <div className="askbar"><div><b>{lost.length === 1 ? `${lost[0].plate} plakasının bilgisi eksik` : `${nf(lost.length)} plakanın bilgisi eksik`}, toplam tamamlanmadı.</b><span>Bu araçların yakıtı ya da seferi hesaba girmedi. Kaynak listede düzelince kendiliğinden tamamlanır, isterseniz burada cevaplayın.</span></div><Button kind="primary" onClick={() => setAsk([])}>{lost.length === 1 ? 'Bu araç kimin?' : 'Bu araçlar kimin?'}</Button></div>}
    <div className="stats">
      <Stat label="Araçlarımızın yakıtı" value={exact(kg1 / 1000)} unit="t CO₂e" note={`Kapsam 1, ${exact(litre(ours))} litre`} />
      <Stat label="Nakliyecilerin taşıması" value={exact(kg3 / 1000)} unit="t CO₂e" note="Kapsam 3, kategori 4 ve 9" />
      <Stat label="Yakıt listesi" value={exact(litre(fuels))} unit="litre" note={`${nf(new Set(fuels.map(x => plateKey(x.r.log.plate))).size)} plaka, nakliyeciye verilen dahil`} />
      <Stat label="Sevkiyatla eşleşen yol" value={meter ? `%${nf(Math.min(100, road / meter * 100), 0)}` : '—'} unit="" note={meter ? `${nf(meter)} km içinde ${nf(road)} km yüklü sefer` : 'Yakıt listesine km girince hesaplanır'} />
    </div>
    <div className="filters">
      <label>Tesis<select value={site} onChange={e => setSite(e.target.value)}><option value="">Hepsi</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>İlk ay<select value={from} onChange={e => { const v = +e.target.value; setFrom(v); if (v > to) setTo(v) }}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i)}</option>)}</select></label>
      <label>Son ay<select value={to} onChange={e => { const v = +e.target.value; setTo(v); if (v < from) setFrom(v) }}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i)}</option>)}</select></label>
      <label>Plaka<input value={plate} onChange={e => setPlate(e.target.value)} placeholder="34 ABC 123" /></label>
      <label>Nakliyeci<select value={carrier} onChange={e => setCarrier(e.target.value)}><option value="">Hepsi</option>{s.carriers.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Sahiplik<select value={own} onChange={e => setOwn(e.target.value)}><option value="">Hepsi</option>{Object.entries(OWNERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="yok">Bilinmiyor</option></select></label>
      {tab !== 'plaka' && <label className="check isocheck"><input type="checkbox" checked={wrong} onChange={e => setWrong(e.target.checked)} />Yalnızca eksik ya da şüpheli</label>}
    </div>
    <Segmented label="Liste" value={tab} onChange={setTab} options={[{ value: 'sefer', label: `Sefer listesi ${nf(trips.length)}` }, { value: 'yakit', label: `Araç yakıt listesi ${nf(fuels.length)}` }, { value: 'plaka', label: `Araçlar ${nf(fleet.length)}` }]} />
    {tab === 'sefer' ? <Alv key="sefer" label="Sefer listesi" file={`sefer-listesi-${year}.xlsx`} rows={trips} cols={tripCols} status={tripStatus} onFix={fixTrip} tools={<Button onClick={() => go('sevkiyat')}>Sevkiyatları aç</Button>} empty={<Empty title="Sefer yok">Seferler sevkiyatlardan gelir. Plaka sütununu eşlerseniz her sefer kendi aracının yakıtına bağlanır.</Empty>} />
      : tab === 'yakit' ? <Alv key="yakit" label="Araç yakıt listesi" file={`arac-yakiti-${year}.xlsx`} rows={fuels} cols={logCols} status={logStatus} onFix={fixLog} tools={tools('yakit')} empty={<Empty title="Yakıt kaydı yok">Yakıt kartı, pompa ya da fatura dökümünüzü alın. Plaka, tarih ve litre yeter; aynı ayın satırlarını program toplar.</Empty>} />
        : <Alv key="plaka" label="Araçlar" file="araclar.xlsx" rows={fleet} cols={carCols} status={carStatus} onFix={x => waiting.some(w => plateKey(w.plate) === plateKey(x.t.plate)) ? setAsk([x.t.plate]) : setEdit({ kind: 'plaka', rec: x.t as unknown as Rec })} tools={tools('plaka')} empty={<Empty title="Araç yok">Kendi araçlarınızı ve kiraladıklarınızı ekleyin. Nakliyecinin aracını yalnızca mazotunu siz alıyorsanız eklemeniz gerekir.</Empty>} />}
    {edit && <RecordForm key={`${edit.kind}${edit.rec.id}`} kind={edit.kind} value={edit.rec} onClose={() => setEdit(null)} />}
    {ask && <OwnerDialog plates={ask.length ? waiting.filter(w => ask.some(p => plateKey(p) === plateKey(w.plate))) : waiting} onClose={() => setAsk(null)} />}
  </Page>
}
const Stat = ({ label, value, unit, note }: { label: string; value: string; unit: string; note: string }) => <div className="stat"><span>{label}</span><b>{value} <small>{unit}</small></b><em>{note}</em></div>

/* ---------- Bu araç kimin? ---------- */
const CHOICE: Record<Ownership, [string, string]> = { ozmal: ['Bizim aracımız', 'Ruhsatı şirketimizde'], kiralik: ['Kiraladık, biz kullanıyoruz', 'Şoförünü biz yönetiyoruz'], nakliyeci: ['Nakliyecinin aracı', 'Taşıma için navlun ödeniyor'] }
interface Answer { own?: Ownership; fuelBy?: Term['fuelBy']; from: string; to: string }
function OwnerDialog({ plates, onClose }: { plates: Unknown[]; onClose: () => void }) {
  const s = useApp(), names = useMemo(() => new Map(s.carriers.map(x => [x.id, x.name])), [s.carriers]), [first] = useState(plates), [split, setSplit] = useState<Set<string>>(new Set())
  // Aynı ipucunu taşıyan plakalar birlikte sorulur, istenirse ayrılır
  const groups = useMemo(() => { const m = new Map<string, Unknown[]>(); for (const p of first) { const g = `${p.clue}|${p.carrierId ?? ''}`, k = split.has(g) || p.clue === 'celiski' ? `${g}|${p.plate}` : g, l = m.get(k); if (l) l.push(p); else m.set(k, [p]) } return [...m] }, [first, split])
  const [said, setSaid] = useState<Record<string, Answer>>({})
  const start = (l: Unknown[]): Answer => ({ own: l[0].clue === 'yakit' ? 'ozmal' : l[0].clue === 'celiski' ? l[0].truck!.own : undefined, from: '', to: '' }), of = (k: string, l: Unknown[]) => said[k] ?? start(l)
  const ready = (k: string, l: Unknown[]) => { const a = of(k, l); return !!a.own && (a.own !== 'nakliyeci' || !!a.fuelBy) }, done = groups.filter(([k, l]) => ready(k, l)), count = done.reduce((a, [, l]) => a + l.length, 0)
  const save = () => { update(x => done.reduce((a, [k, l]) => { const v = of(k, l); return setOwner(a, l, { own: v.own!, fuelBy: v.fuelBy, from: v.from, to: v.to }, '', uid) }, x), `${nf(count)} aracın sahipliği kaydedildi`); onClose() }
  return <Modal wide title={first.length === 1 ? 'Bu araç kimin?' : 'Bu araçlar kimin?'} onClose={onClose} footer={<>{count < first.length && <small className="muted">{nf(first.length - count)} araç cevap bekliyor, sonra da cevaplayabilirsiniz</small>}<span className="grow" /><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!count} onClick={save}>{count ? `${nf(count)} aracı kaydet` : 'Kaydet'}</Button></>}>
    {groups.map(([k, l]) => <OwnerCard key={k} list={l} name={names.get(l[0].carrierId ?? '') ?? ''} value={of(k, l)} hint={start(l).own} onChange={v => setSaid({ ...said, [k]: v })} onSplit={l.length > 1 ? () => setSplit(new Set([...split, k])) : undefined} />)}
  </Modal>
}
function OwnerCard({ list, name, value: v, hint, onChange, onSplit }: { list: Unknown[]; name: string; value: Answer; hint?: Ownership; onChange: (v: Answer) => void; onSplit?: () => void }) {
  const s = useApp(), factors = useFactors(), year = s.company.year, one = list.length === 1, u = list[0], [all, setAll] = useState(false), litre = list.reduce((a, x) => a + x.litre, 0), since = list.reduce((a, x) => x.since < a ? x.since : a, u.since)
  const why = { ikisi: `Hem yakıt listenizde hem ${name || 'nakliyecinin'} sevkiyatlarında var. Program emin olamadı.`, celiski: 'Araç listesinde nakliyecinin aracı ve mazotunu nakliyeci alıyor görünüyor, ama sizin yakıt listenizde litresi var.', yakit: 'Yakıt listenizde var, hiçbir nakliyecinin sevkiyatında yok.', sefer: 'Sevkiyatta plakası var ama nakliyecisi yazmıyor, araç listesinde de yok.' }[u.clue]
  const full = !!v.own && (v.own !== 'nakliyeci' || !!v.fuelBy), effect = useMemo(() => { if (!full) return null; const sum = (x: typeof s) => sumRows(computeRows(x, factors, { year })), a = sum(s), b = sum(setOwner(s, list, { own: v.own!, fuelBy: v.fuelBy, from: v.from, to: v.to }, '', uid)); return { s1: (b.s1 - a.s1) / 1000, s2: (b.s2 - a.s2) / 1000, s3: (b.s3 - a.s3) / 1000 } }, [s, factors, year, list, full, v])
  const pick = (on: boolean, press: () => void, title: string, sub?: string, mark?: boolean) => <label className={`choice ${on ? 'on' : ''}`}><input type="radio" checked={on} onChange={press} /><span><b>{title}</b>{sub && <small>{sub}</small>}</span>{mark && <mark>Öneri</mark>}</label>
  const moves = effect && ([1, 2, 3] as const).filter(k => Math.abs(effect[`s${k}`]) >= .005), clash = v.own === 'nakliyeci' && v.fuelBy === 'nakliyeci' && litre > 0
  return <section className="owner">
    <div className="plates">{(all ? list : list.slice(0, 8)).map(x => <span key={x.plate}>{x.plate}</span>)}{list.length > 8 && !all && <button type="button" className="linkish" onClick={() => setAll(true)}>+{nf(list.length - 8)} plaka</button>}{onSplit && <Button kind="ghost" onClick={onSplit}>Tek tek cevapla</Button>}</div>
    <p className="muted">{why} {litre > 0 && `${exact(litre)} litre yakıt.`} {list.some(x => x.trips) && `${nf(list.reduce((a, x) => a + x.trips, 0))} sefer.`}</p>
    <fieldset><legend>{one ? 'Bu araç' : 'Bu araçlar'} kimin?</legend><div className="choices">{(Object.keys(CHOICE) as Ownership[]).map(k => <div key={k}>{pick(v.own === k, () => onChange({ ...v, own: k, fuelBy: undefined }), ...CHOICE[k], hint === k && u.clue !== 'celiski')}</div>)}</div></fieldset>
    {v.own === 'nakliyeci' && <fieldset><legend>Mazotu kim alıyor?</legend><div className="choices two"><div>{pick(v.fuelBy === 'nakliyeci', () => onChange({ ...v, fuelBy: 'nakliyeci' }), 'Nakliyeci')}</div><div>{pick(v.fuelBy === 'biz', () => onChange({ ...v, fuelBy: 'biz' }), 'Biz veriyoruz')}</div></div></fieldset>}
    {(v.own === 'kiralik' || !!u.truck) && <div className="form"><Text type="date" label={v.own === 'kiralik' ? 'Kiralama başlangıcı' : 'Hangi tarihten itibaren?'} value={v.from} onChange={from => onChange({ ...v, from })} hint={v.from > since ? `${day(since)} ile bu tarih arasındaki kayıtlar yine bekler` : 'Boş bırakırsanız bütün kayıtlarına uygulanır'} />{v.own === 'kiralik' && <Text type="date" label="Bitiş, biliniyorsa" value={v.to} onChange={to => onChange({ ...v, to })} />}</div>}
    {clash ? <Notes items={[{ level: 'uyari', text: `Bu ${one ? 'plaka' : 'plakalar'} sizin yakıt listenizde. Mazotu nakliyeci alıyorsa litreleri o listeden çıkarın, yoksa kayıt eksik görünmeye devam eder.` }]} />
      : moves && <p className="calc">{moves.length ? moves.map(k => <span key={k}><ScopeTag scope={k} /> <b>{exact(Math.abs(effect![`s${k}`]))} t CO₂e</b> {effect![`s${k}`] > 0 ? 'eklenir' : 'azalır'}. </span>) : 'Toplam değişmez. '}<small>{v.own === 'nakliyeci' ? v.fuelBy === 'biz' ? 'Verdiğiniz mazot Kapsam 3\'te, taşıdığı yükün altında sayılır.' : 'Taşınan yük ve mesafeden hesaplanır.' : litre ? 'Yakıtı Kapsam 1\'de sayılır. Seferleri listede görünür, ikinci kez toplanmaz.' : 'Kapsam 1, yakıt listesinden hesaplanır. Bu araç için henüz yakıt kaydı yok.'}</small></p>}
  </section>
}
