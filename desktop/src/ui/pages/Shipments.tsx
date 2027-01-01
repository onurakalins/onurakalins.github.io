import { useId, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { fleetOf, OWNERS, plateKey, showPlate } from '../../engine/arac'
import { S3_CATEGORIES } from '../../engine/calc'
import { fold } from '../../engine/importer'
import { categoryOf } from '../../engine/kapsam'
import { DIRECTIONS, draftOf, draftProblem, freightCalculator, freightWarnings, FUELS, LEVELS, MODES, routeIndex, settle, shipmentSheets, shipmentTemplate, vehiclesOf, type Draft, type DraftLeg, type ShipmentResult } from '../../engine/tasima'
import type { AppState, Direction, Shipment } from '../../engine/types'
import { exportSheets, exportTable, readWorkbook, type SheetData } from '../../excel'
import { exact, go, nf, rate, run, uid, update, useApp, useFactors } from '../../store'
import { Button, Empty, Modal, Notes, Num, Page, Panel, ScopeTag, Segmented, Select, Text, type Opt } from '../kit'
import { downloadTemplate } from '../Sablon'
import { ShipmentImport } from './ShipmentImport'

const PAGE = 100, t = (kg: number | null) => kg == null ? '—' : exact(kg / 1000)
export const dayLabel = (d: string) => d.split('-').reverse().join('.')
const remembered = () => { try { return localStorage.getItem('yaprak-iso14083') !== 'kapali' } catch { return true } }
/** Sevkiyatın yolu tek satırda: Gebze → Ambarlı → Hamburg */
const path = (r: ShipmentResult) => r.legs.reduce((a, l) => !l.route ? a : a.at(-1) === l.route.origin ? [...a, l.route.destination] : [...a, l.route.origin, l.route.destination], [] as string[]).join(' → ')
/** Boş sevkiyat; çıkış ya da varış yeri tesisin adıyla gelir */
const blankLeg = (origin = '', destination = ''): DraftLeg => ({ id: '', origin, destination, km: null, vehicleId: 'arac-kara' })
const fresh = (s: AppState): Draft => { const site = s.sites[0]; return { id: '', no: '', date: new Date().getFullYear() === s.company.year ? new Date().toLocaleDateString('sv') : `${s.company.year}-01-01`, direction: 'gelen', siteId: site?.id ?? '', tons: 0, source: 'elle', legs: [blankLeg('', site?.name)] } }

export function Shipments({ id }: { id?: string }) {
  const s = useApp(), factors = useFactors(), year = s.company.year, [file, setFile] = useState<{ name: string; sheets: SheetData[] } | null>(null)
  const [q, setQ] = useState(''), [dir, setDir] = useState(''), [site, setSite] = useState(''), [level, setLevel] = useState(id === 'eksik' ? id : ''), [page, setPage] = useState(0), [iso, setIso] = useState(remembered), linked = s.connections.some(c => c.ships), [ask, setAsk] = useState(false)
  const [edit, setEdit] = useState<Draft | null>(() => { const x = s.shipments.find(x => x.id === id); return x ? draftOf(s, x) : id === 'yeni' && s.sites.length ? fresh(s) : null })
  const all = useMemo(() => { const calc = freightCalculator(s, factors); return s.shipments.filter(x => x.date.startsWith(String(year))).map(x => ({ x, r: calc(x) })).sort((a, b) => b.x.date.localeCompare(a.x.date) || b.x.no.localeCompare(a.x.no, 'tr')) }, [s, factors, year])
  const names = useMemo(() => new Map([...s.partners, ...s.carriers, ...s.materials, ...s.products, ...s.sites].map(x => [x.id, x.name])), [s.partners, s.carriers, s.materials, s.products, s.sites])
  const who = (x: Shipment) => names.get(x.partnerId ?? '') ?? x.party ?? '', what = (x: Shipment) => names.get(x.materialId ?? x.productId ?? '') ?? ''
  const rows = useMemo(() => all.filter(({ x, r }) => (!dir || x.direction === dir) && (!site || x.siteId === site) && (!level || (level === 'eksik' ? !!r.error : level === 'kendi' ? r.legs.some(l => l.ours) : r.legs.some(l => l.level === level && !l.error)))
    && (!q || fold([x.no, who(x), what(x), path(r), x.note, ...r.legs.map(l => `${l.vehicle?.name} ${names.get(l.leg.carrierId ?? '') ?? ''} ${l.leg.plate ?? ''} ${l.leg.trip ?? ''}`)].join(' ')).includes(fold(q)))), [all, dir, site, level, q, names])
  const warnings = useMemo(() => freightWarnings(s, factors, year, f => categoryOf(f) === '1.hareketli'), [s, factors, year])
  const sum = (pick: (r: ShipmentResult) => number) => rows.reduce((a, o) => a + pick(o.r), 0), bad = rows.filter(o => o.r.error).length, partial = rows.some(o => o.r.full == null), filtered = !!(q || dir || site || level)
  const last = Math.max(0, Math.ceil(rows.length / PAGE) - 1), p = Math.min(page, last)
  const read = (f?: File) => f && run(readWorkbook(f).then(sheets => setFile({ name: f.name, sheets })))
  const upload = <label className="btn plain">Excel'den al<input type="file" accept=".xlsx,.csv,.txt" hidden onChange={e => { read(e.target.files?.[0]); e.target.value = '' }} /></label>
  const sample = () => { const x = shipmentTemplate(year, s.sites[0]?.code ?? '1000', s.sites[0]?.name || 'Fabrika'); run(exportTable('yaprak-sevkiyat-sablonu.xlsx', 'Sevkiyatlar', x.head, x.rows)) }
  const toggle = () => { setIso(!iso); try { localStorage.setItem('yaprak-iso14083', iso ? 'kapali' : 'acik') } catch { /* seçim yalnızca bu oturumda kalır */ } }
  if (file) return <ShipmentImport key={file.name} file={file} onClose={() => setFile(null)} />

  return <Page wide db={['sevkiyatlar', 'sevkiyat_ayaklari', 'guzergahlar', 'arac_tipleri', 'nakliyeciler']} title="Sevkiyatlar" sub={`${year} yılı, ${nf(rows.length)} sevkiyat, ${exact(sum(r => r.tkm))} t.km`} actions={<>
    <Button onClick={() => go('tasima')}>Özeti aç</Button>
    <Button onClick={() => go('baglanti', linked ? undefined : 'yeni:sevkiyat')}>SAP'den çek</Button>
    <Button disabled={!rows.length} onClick={() => run(exportSheets(`sevkiyatlar-${year}.xlsx`, shipmentSheets(s, factors, rows.map(o => o.x))))}>Excel'e aktar</Button><Button onClick={() => downloadTemplate('sevkiyat')}>Şablonu indir</Button>{upload}
    <Button kind="primary" icon={<Plus size={16} />} disabled={!s.sites.length} onClick={() => setEdit(fresh(s))}>Sevkiyat ekle</Button></>}>
    {!all.length ? <Panel><Empty title={s.sites.length ? `${year} için sevkiyat yok` : 'Önce bir tesis ekleyin'} action={s.sites.length ? <div className="actions"><Button onClick={sample}>Örnek dosyayı indir</Button><Button kind="primary" onClick={() => setEdit(fresh(s))}>İlk sevkiyatı ekle</Button></div> : <Button kind="primary" onClick={() => go('anaveri', 'tesis')}>Tesis ekle</Button>}>
      {s.sites.length ? "Gelen hammadde, müşteriye giden ürün ve tesisler arası taşımalar burada durur. SAP'den çekin, Excel'den alın ya da tek tek ekleyin; kapsamını ve emisyonunu program bulur." : 'Sevkiyatlar bir tesise bağlanır.'}</Empty></Panel> : <>
      <div className="stats">
        <Stat label="Toplama giren" value={t(sum(r => r.kg))} note={iso ? `yakıt üretimiyle ${partial ? 'hesaplanamadı' : t(rows.reduce((a, o) => a + o.r.legs.reduce((b, l) => b + (l.ours ? 0 : l.full ?? 0), 0), 0))}` : 'Kapsam 3'} />
        <Stat label="4. Yukarı akış taşıma" value={t(sum(r => r.category === 4 ? r.kg : 0))} note="gelen, tesisler arası, navlunu sizde" />
        <Stat label="9. Aşağı akış taşıma" value={t(sum(r => r.category === 9 ? r.kg : 0))} note="navlunu müşteride" />
        <Stat label="Kendi aracınız" value={t(sum(r => r.ownKg))} note="Kapsam 1'de sayılır, buraya eklenmez" />
      </div>
      <Notes items={[...(bad ? [{ level: 'hata' as const, text: `${nf(bad)} sevkiyatta eksik bilgi var, emisyonu hesaplanamadı. Görmek için basın.`, onClick: () => { setLevel('eksik'); setPage(0) } }] : []), ...warnings.map(w => ({ level: 'uyari' as const, text: w.text, ...(w.page && { onClick: () => go(w.page!) }) }))]} />
      <div className="filters">
        <label>Ara<input value={q} onChange={e => { setQ(e.target.value); setPage(0) }} placeholder="No, yer, firma, araç" /></label>
        <label>Yön<select value={dir} onChange={e => { setDir(e.target.value); setPage(0) }}><option value="">Hepsi</option>{Object.entries(DIRECTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Tesis<select value={site} onChange={e => { setSite(e.target.value); setPage(0) }}><option value="">Hepsi</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>Hesabın dayanağı<select value={level} onChange={e => { setLevel(e.target.value); setPage(0) }}><option value="">Hepsi</option>{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="kendi">Kendi aracınız</option><option value="eksik">Eksik bilgi</option></select></label>
        <span className="check isocheck"><input id="iso" type="checkbox" checked={iso} onChange={toggle} /><label htmlFor="iso">ISO 14083 sütunu</label></span>
      </div>
      <Panel>{!rows.length ? <Empty title="Sevkiyat bulunamadı">Filtreleri değiştirin.</Empty> : <>
        <table className="hover"><thead><tr><th>Tarih</th><th>Sevkiyat</th><th>Yol</th><th className="r nowrap">Ağırlık, t</th><th className="r">t.km</th><th>Kapsam</th><th>Dayanak</th><th className="r">t CO₂e</th>{iso && <th className="r" title="Yakıtın üretimi de eklenmiş değer. GRI toplamına girmez.">Yakıt üretimiyle t CO₂e</th>}</tr></thead>
          <tbody>{rows.slice(p * PAGE, (p + 1) * PAGE).map(({ x, r }) => { const own = r.legs.filter(l => l.ours).length; return <tr key={x.id}>
            <td className="nowrap">{dayLabel(x.date)}</td><td><button type="button" className="linkish" onClick={() => setEdit(draftOf(s, x))}>{x.no || 'Numarasız'}</button><small>{[DIRECTIONS[x.direction], who(x), what(x)].filter(Boolean).join(', ')}</small></td>
            <td>{path(r) || '—'}<small>{[...new Set(r.legs.map(l => l.vehicle?.name ?? 'Araç tipi yok'))].join(' + ')}{r.legs.some(l => l.leg.plate) && `, ${[...new Set(r.legs.map(l => l.leg.plate).filter(Boolean))].join(', ')}`}</small></td><td className="r">{exact(x.tons)}</td><td className="r">{exact(r.tkm)}</td>
            <td>{own === r.legs.length && own ? <><ScopeTag scope={1} /><small>Kendi aracınız</small></> : <><ScopeTag scope={3} /><small>{r.category}. kategori{own ? ', bir kısmı kendi aracınız' : ''}</small></>}</td>
            <td>{r.error ? <span className="state hata">{r.error}</span> : [...new Set(r.legs.map(l => LEVELS[l.level]))].join(', ')}</td>
            <td className="r">{own ? <>{t(r.kg)}<small className="nowrap" title="Kendi aracınızın emisyonu, yakıt kaydında sayılır">Kapsam 1: {t(r.ownKg)}</small></> : t(r.kg)}</td>{iso && <td className="r">{t(r.full)}</td>}</tr> })}</tbody></table>
        {last > 0 && <div className="pager"><Button disabled={!p} onClick={() => setPage(p - 1)}>Önceki</Button><span>{p + 1} / {last + 1}</span><Button disabled={p === last} onClick={() => setPage(p + 1)}>Sonraki</Button></div>}
        {filtered && <p className="rowcount"><button type="button" className="linkish" onClick={() => setAsk(true)}>Listedeki {nf(rows.length)} sevkiyatı sil</button></p>}</>}
      </Panel>
    </>}
    {edit && <ShipmentForm value={edit} iso={iso} onClose={() => { setEdit(null); if (id && id !== 'eksik') go('sevkiyat') }} />}
    {ask && <Modal title={`${nf(rows.length)} sevkiyat silinsin mi?`} onClose={() => setAsk(false)} footer={<><Button onClick={() => setAsk(false)}>Vazgeç</Button><Button kind="danger" onClick={() => { const gone = new Set(rows.map(o => o.x.id)); update(x => ({ ...x, shipments: x.shipments.filter(o => !gone.has(o.id)) }), `${nf(gone.size)} sevkiyat silindi`); setAsk(false) }}>Sevkiyatları sil</Button></>}><p>Şu an listede görünen bütün sevkiyatlar silinir. Güzergâh, araç tipi ve nakliyeci kayıtları kalır.</p></Modal>}
  </Page>
}
const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => <div className="stat"><span>{label}</span><b>{value} <small>t CO₂e</small></b><em>{note}</em></div>

const byMode = (s: AppState): Opt[] => vehiclesOf(s).map(v => ({ value: v.id, label: v.name, group: MODES[v.mode] }))
const REASON = { gelen: 'Tedarikçiden size gelen taşıma', tesisler: 'Tesisleriniz arasındaki taşıma' }
function ShipmentForm({ value, onClose, iso }: { value: Draft; onClose: () => void; iso: boolean }) {
  const s = useApp(), factors = useFactors(), [d, setD] = useState(value), places = useId(), vehicles = useMemo(() => vehiclesOf(s), [s.vehicles]), options = useMemo(() => byMode(s), [s.vehicles]), index = useMemo(() => routeIndex(s.routes), [s.routes])
  const set = (p: Partial<Draft>) => setD(o => ({ ...o, ...p })), names = useMemo(() => new Set(s.sites.map(x => x.name)), [s.sites]), mode = (v: string) => vehicles.find(x => x.id === v)?.mode ?? 'kara'
  /** Tesisin adı, yön ya da tesis değişince doğru uca taşınır; kullanıcının yazdığı yere dokunulmaz */
  const aim = (direction: Direction, siteId: string) => setD(o => { const name = s.sites.find(x => x.id === siteId)?.name ?? '', free = (v: string) => !v || names.has(v), legs = o.legs.map(l => ({ ...l })), a = legs[0], z = legs.at(-1)!
    if (direction !== 'gelen') { if (free(a.origin)) a.origin = name; if (z.destination === name) z.destination = '' } else { if (free(z.destination)) z.destination = name; if (a.origin === name) a.origin = '' }
    return { ...o, direction, siteId, ...(direction === 'giden' ? { partnerId: undefined } : { payer: undefined }), legs: legs.map((l, i) => withKm(l, o.legs[i])) } })
  /** Yer ya da araç değişince mesafe güzergâh kaydından gelir. Eski mesafe başka bir yola aitse silinir. */
  const withKm = (l: DraftLeg, was: DraftLeg): DraftLeg => { const known = index.km(l.origin, l.destination, mode(l.vehicleId)); return known ? { ...l, km: known } : was.km && was.km === index.km(was.origin, was.destination, mode(was.vehicleId)) ? { ...l, km: null } : l }
  const leg = (i: number, p: Partial<DraftLeg>) => setD(o => ({ ...o, legs: o.legs.map((l, k) => { if (k !== i) return l; const x = { ...l, ...p }; return 'origin' in p || 'destination' in p || 'vehicleId' in p ? withKm(x, l) : x }) }))
  const err = draftProblem(d, s), result = useMemo(() => {
    // Aylık yakıtın payı, aynı aracın öteki seferleriyle birlikte bulunur
    const plates = new Set(d.legs.map(l => plateKey(l.plate)).filter(Boolean)), next = settle({ ...s, shipments: !plates.size ? [] : s.shipments.filter(x => x.id !== d.id && x.legs.some(l => plates.has(plateKey(l.plate)))) }, [d], uid); return freightCalculator(next, factors)(next.shipments.at(-1)!) }, [s, d, factors]), own = result.legs.every(l => l.ours)
  /** Listede olan plakanın sahipliği ve araç tipi listeden gelir */
  const plateOf = (i: number, plate: string) => { const t = fleetOf(s).get(plateKey(plate)); leg(i, { plate: plate || undefined, ...(t && { own: undefined, ...(t.vehicleId && { vehicleId: t.vehicleId }) }) }) }
  const own1 = (i: number, v: string) => leg(i, v === 'nakliyeci' ? { own: d.legs[i].plate ? false : undefined } : { own: true, carrierId: undefined, carrierKg: undefined, carrierFull: undefined })
  const from = d.conn ? s.connections.find(c => c.id === d.conn) : undefined
  const save = () => { update(x => settle(x, [{ ...d, no: d.no.trim(), party: d.partnerId ? undefined : d.party?.trim() }], uid)); onClose() }
  const item = d.materialId ? `m:${d.materialId}` : d.productId ? `u:${d.productId}` : ''
  const known = [...new Set([...s.sites.map(x => x.name), ...s.routes.flatMap(r => [r.origin, r.destination])])]
  return <Modal wide title={value.id ? `Sevkiyat ${value.no}` : 'Sevkiyat ekle'} onClose={onClose} footer={<>
    {value.id && <Button kind="danger" onClick={() => { update(x => ({ ...x, shipments: x.shipments.filter(o => o.id !== value.id) }), 'Sevkiyat silindi'); onClose() }}>Sil</Button>}<span className="grow" />{err && <small className="muted">{err}</small>}
    <Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!!err} onClick={save}>Kaydet</Button></>}>
    <div className="stack">
      <Segmented<Direction> label="Yön" value={d.direction} onChange={v => aim(v, d.siteId)} options={(Object.keys(DIRECTIONS) as Direction[]).map(k => ({ value: k, label: { gelen: 'Tedarikçiden gelen', giden: 'Müşteriye giden', tesisler: 'Tesisler arası' }[k] }))} />
      <div className="form four">
        <Text label="Sevkiyat no" value={d.no} onChange={no => set({ no })} /><Text label="Tarih" type="date" value={d.date} onChange={date => set({ date })} />
        <Num label="Ağırlık" unit="t" value={d.tons} onChange={v => set({ tons: v ?? 0 })} />
        <Select label={d.direction === 'gelen' ? 'Geldiği tesis' : 'Çıktığı tesis'} value={d.siteId} onChange={v => aim(d.direction, v)} options={s.sites.map(x => ({ value: x.id, label: x.name }))} />
        {d.direction === 'gelen' && <Select label="Tedarikçi" span={2} value={d.partnerId ?? ''} onChange={v => set({ partnerId: v || undefined, party: undefined })} empty={d.party || 'Belirtilmedi'} options={s.partners.map(x => ({ value: x.id, label: `${x.code} ${x.name}` }))} />}
        {d.direction === 'giden' && <><Text label="Müşteri" value={d.party ?? ''} onChange={party => set({ party })} /><Select label="Navlunu kim ödüyor?" value={d.payer ?? ''} onChange={v => set({ payer: v === 'musteri' ? v : undefined })} options={[{ value: '', label: 'Biz' }, { value: 'musteri', label: 'Müşteri (EXW, FCA, FOB)' }]} /></>}
        <Select label="Malzeme ya da ürün" span={2} value={item} onChange={v => set({ materialId: v.startsWith('m:') ? v.slice(2) : undefined, productId: v.startsWith('u:') ? v.slice(2) : undefined })} empty="Belirtilmedi" options={[...s.products.map(x => ({ value: `u:${x.id}`, label: `${x.sku} ${x.name}`, group: 'Ürünler' })), ...s.materials.map(x => ({ value: `m:${x.id}`, label: `${x.code} ${x.name}`, group: 'Malzemeler' }))]} />
      </div>
      <datalist id={`${places}-t`}>{s.trucks.map(x => <option key={x.id} value={x.name}>{OWNERS[x.own]}</option>)}</datalist><datalist id={places}>{known.map(x => <option key={x} value={x} />)}</datalist>
      {d.legs.map((l, i) => { const r = result.legs[i], fuel = FUELS.find(f => f.id === (l.fuelId ?? FUELS[0].id))!, saved = index.km(l.origin, l.destination, mode(l.vehicleId)), many = d.legs.length > 1; return <fieldset key={i} className="leg"><legend>{many ? `${i + 1}. ayak` : 'Yol'}</legend>
        {many && <Button kind="ghost" aria-label={`${i + 1}. ayağı sil`} icon={<Trash2 size={15} />} onClick={() => set({ legs: d.legs.filter((_, k) => k !== i) })} />}
        <div className="form four">
          <Place list={places} label="Nereden" value={l.origin} onChange={origin => leg(i, { origin })} /><Place list={places} label="Nereye" value={l.destination} onChange={destination => leg(i, { destination })} />
          <Select label="Araç tipi" value={l.vehicleId} onChange={vehicleId => leg(i, { vehicleId })} options={options} empty="Seçin" />
          <Num label="Mesafe" unit="km" nullable value={l.km} onChange={km => leg(i, { km })} hint={!l.origin || !l.destination ? undefined : saved ? l.km === saved ? 'Güzergâh kaydından geldi' : `Güzergâh kaydında ${exact(saved)} km` : 'Bir kez girin, sonra kendiliğinden gelir'} />
        </div>
        <div className="form four platerow"><div className="field"><label htmlFor={`${places}-p${i}`}>Plaka</label><input id={`${places}-p${i}`} list={`${places}-t`} value={l.plate ?? ''} placeholder="34 ABC 123" onChange={e => plateOf(i, e.target.value)} onBlur={() => l.plate && leg(i, { plate: showPlate(l.plate) })} /></div>
          <div className="field"><label htmlFor={`${places}-w${i}`}>Araç kimin?</label><select id={`${places}-w${i}`} disabled={r.owner.by === 'liste'} value={r.owner.own ?? ''} onChange={e => own1(i, e.target.value)}>{!r.owner.own && <option value="">Seçin</option>}{r.owner.own === 'kiralik' && <option value="kiralik">{OWNERS.kiralik}</option>}<option value="ozmal">Bizim aracımız</option><option value="nakliyeci">Nakliyecinin aracı</option></select>
            <small>{r.owner.by === 'liste' ? 'Araç listesinden geldi' : l.plate && !r.owner.own ? 'Araç listesinde yok, sahipliğini seçin' : 'Kiralık araç da bizimdir'}</small></div>
          <Text label="Sefer no" value={l.trip ?? ''} onChange={trip => leg(i, { trip: trip || undefined })} /></div>
        <div className="legfoot"><span />
          <span>{r.error ? '' : r.level === 'aylik' ? `Aylık yakıttan ${exact(r.burned!.quantity)} ${FUELS.find(f => f.id === r.burned!.fuelId)?.unit ?? ''}: ` : r.level === 'ortalama' ? `${exact(r.tkm)} t.km × ${rate(r.vehicle!.burn)} kg = ` : `${LEVELS[r.level]}: `}{!r.error && <b>{t(r.kg)} t CO₂e</b>}</span></div>
        <details open={!!(l.fuel || l.carrierKg || l.carrierId) || undefined}><summary>Nakliyeci ve daha kesin veri</summary><div className="form four">
          {!r.ours && <Select label="Nakliyeci" value={l.carrierId ?? ''} onChange={v => leg(i, { carrierId: v || undefined })} empty={s.carriers.length ? 'Belirtilmedi' : 'Ana veride nakliyeci yok'} options={s.carriers.map(x => ({ value: x.id, label: x.name }))} />}
          <Select label="Yakıt türü" value={fuel.id} onChange={fuelId => leg(i, { fuelId })} options={FUELS.map(f => ({ value: f.id, label: f.label }))} />
          <Num label="Bu sevkiyatın harcadığı yakıt" nullable unit={fuel.unit} value={l.fuel} onChange={v => leg(i, { fuel: v || undefined, fuelId: v ? fuel.id : undefined })} hint="Girilirse hesap yakıttan yapılır" />
          {!r.ours && <Num label="Nakliyecinin verdiği değer" nullable unit="kg CO₂e" value={l.carrierKg} onChange={v => leg(i, { carrierKg: v || undefined, ...(!v && { carrierFull: undefined }) })} hint="Yakıt bilinmiyorsa kullanılır" />}
          {!!l.carrierKg && <label className="check full"><input type="checkbox" checked={!!l.carrierFull} onChange={e => leg(i, { carrierFull: e.target.checked || undefined })} />Nakliyecinin değeri yakıtın üretimini de içeriyor (ISO 14083, WTW). GRI toplamına yalnızca yakma payı yazılır.</label>}
        </div></details></fieldset> })}
      <div><Button icon={<Plus size={15} />} onClick={() => setD(o => ({ ...o, legs: o.direction === 'gelen' && o.legs.length ? [...o.legs.slice(0, -1), { ...o.legs.at(-1)!, destination: '', km: null }, blankLeg('', o.legs.at(-1)!.destination)] : [...o.legs, blankLeg(o.legs.at(-1)?.destination)] }))}>Ayak ekle</Button> <small className="muted">Kamyon, gemi, kamyon gibi araç değişen yollar için</small></div>
      <Text label="Not" value={d.note ?? ''} onChange={note => set({ note })} />
      {from && <p className="muted">{from.name} bağlantısından geldi. SAP'den gelen alanlar sonraki çekmede SAP'deki değere döner; bağlantıda eşlenmeyen alanlara yazdıklarınız kalır.</p>}
      <p className="calc">{own ? <>Kendi aracınız: <b>{t(result.ownKg)} t CO₂e</b>, Kapsam 1<small>Yakıtı Araç yakıtı listesinde ya da Faaliyet verilerinde sayılır. Burada bilgi olarak durur, toplama yeniden eklenmez.</small></>
        : <><b>{t(result.kg)} t CO₂e</b>, Kapsam 3, {result.category}. {S3_CATEGORIES[result.category]}{iso && <>. Yakıt üretimiyle {t(result.full)} t CO₂e</>}<small>{d.direction === 'giden' ? d.payer ? 'Navlunu müşteri ödediği için aşağı akış sayılır.' : 'Navlunu siz ödediğiniz için yukarı akış sayılır.' : `${REASON[d.direction]} yukarı akış sayılır.`}{!!result.ownKg && ` Kendi aracınızın ${t(result.ownKg)} t CO₂e'si Kapsam 1'de sayılır.`}</small></>}</p>
    </div></Modal>
}
function Place({ label, value, onChange, list }: { label: string; value: string; onChange: (v: string) => void; list: string }) { const id = useId(); return <div className="field"><label htmlFor={id}>{label}</label><input id={id} list={list} value={value} placeholder="Şehir, liman, tesis" onChange={e => onChange(e.target.value)} /></div> }
