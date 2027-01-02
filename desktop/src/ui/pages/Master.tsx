import { both } from '../../dil'
import { loc } from '../../engine/bicim'
import { useMemo, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { ASSET_KINDS, applyMaster, cellOut, CHOICES, dotted, guessColumns, FREIGHT_KINDS, isFreight, KINDS, MASTER, materialRate, mustMap, planMaster, problem, records, removeRecord, saveRecord, unregisteredMeters, usage, wordKey, type MasterField, type MasterKind, type MasterRow, type Rec } from '../../engine/master'
import { libraryVehicle, MODES, vehiclesOf } from '../../engine/tasima'
import { UNITS } from '../../engine/units'
import { fold, type RawRow } from '../../engine/importer'
import { rowLimitHit } from '../../engine/sync'
import type { Connection } from '../../engine/types'
import type { TableName } from '../../engine/veritabani'
import { exportTable, readWorkbook, type SheetData } from '../../excel'
import { choose, exact, getState, go, nf, num, run, uid, update, useApp, useFactors } from '../../store'
import { Button, Empty, LongTable, Modal, Notes, Num, Page, Panel, Segmented, Select, Text } from '../kit'
import { downloadTemplate } from '../Sablon'
import { useFactorOptions } from './Activities'
import { NameMeters } from './Readings'
import { RoutesMap } from './RoutesMap'

const unitOptions = UNITS.map(x => ({ value: x, label: x }))

const TABLE: Record<MasterKind, TableName> = { tesis: 'tesisler', urun: 'urunler', malzeme: 'malzemeler', sayac: 'sayaclar', ekipman: 'ekipmanlar', tedarikci: 'tedarikciler', nakliyeci: 'nakliyeciler', guzergah: 'guzergahlar', arac: 'arac_tipleri', plaka: 'araclar', yakit: 'arac_yakitlari' }
export function Master({ id }: { id?: string }) {
  const s = useApp(), factors = useFactors(), kind = KINDS.find(k => k === id) ?? 'tesis', d = MASTER[kind], freight = isFreight(kind)
  const [naming, setNaming] = useState(false), [q, setQ] = useState(''), [edit, setEdit] = useState<Rec | null>(null), [file, setFile] = useState<{ name: string; sheets: SheetData[] } | null>(null)
  const all = records(s, kind), list = all.filter(r => !q || fold(both(...d.fields.map(f => String(cellOut(s, factors, f, r))))).includes(fold(q)))
  const cols = d.fields.filter(f => !f.detail && !f.virtual), open = kind === 'guzergah' ? 'origin' : 'name', out = d.fields.filter(f => !f.virtual), stray = kind === 'sayac' ? unregisteredMeters(s) : [], sure = stray.filter(r => r.sure)
  const blank = (): Rec => ({ ...structuredClone(d.blank), id: '', ...('siteId' in d.blank && { siteId: s.sites[0]?.id ?? '' }) })
  const exp = () => run(exportTable(`${kind}-ana-veri.xlsx`, d.title, out.map(f => f.label), all.map(r => out.map(f => cellOut(s, factors, f, r)))))
  const read = (f?: File) => f && run(readWorkbook(f).then(sheets => setFile({ name: f.name, sheets })))
  if (file) return <MasterImport key={file.name} kind={kind} file={file} onClose={() => setFile(null)} />

  return <Page db={[TABLE[kind]]} title={freight ? 'Güzergâhlar' : 'Ana veri kayıtları'} sub={freight ? 'Sevkiyatların ortak kullandığı kayıtlar. Burada yaptığınız değişiklik kullanıldığı bütün sevkiyatlara yansır.' : <>Hesapların, akışların ve aktarımların ortak kullandığı kayıtlar. Burada yaptığınız değişiklik kullanıldığı her yere yansır. <button type="button" className="linkish" onClick={() => go('tasimaveri')}>Güzergâh, nakliyeci ve araç tipleri</button> Taşıma bölümünde.</>}>
    <Segmented label="Ana veri türü" value={kind} onChange={k => { setQ(''); go(freight ? 'tasimaveri' : 'anaveri', k) }} options={(freight ? FREIGHT_KINDS : KINDS.filter(k => !isFreight(k))).map(k => ({ value: k, label: `${MASTER[k].title} ${nf(records(s, k).length)}` }))} />
    {!!stray.length && <Panel title={`${nf(stray.length)} sayaç ana veride yok`} sub="Okumalarda ya da enerji akışlarında geçiyor." actions={<>{sure.length < stray.length && <Button kind="primary" onClick={() => setNaming(true)}>Önerilen adlarla ekle</Button>}{!!sure.length && <Button onClick={() => update(x => sure.reduce((a, r) => saveRecord(a, 'sayac', strip(r)), x), `${nf(sure.length)} sayaç eklendi`)}>{sure.length === stray.length ? 'Hepsini ekle' : `Akıştaki ${nf(sure.length)} sayacı ekle`}</Button>}</>}>
      <div className="actions">{stray.slice(0, 30).map(r => <Button key={String(r.tag)} icon={<Plus size={14} />} onClick={() => setEdit({ ...r, sure: undefined })}>{String(r.tag)}</Button>)}</div></Panel>}
    {kind === 'guzergah' && !!all.length && <RoutesMap onEdit={id => setEdit(all.find(r => r.id === id) ?? null)} />}
    <Panel title={d.title} sub={d.sub} actions={<>
      {all.length > 8 && <input aria-label={`${d.title} içinde ara`} placeholder="Ara" value={q} onChange={e => setQ(e.target.value)} />}
      <Button onClick={() => go('baglanti', `yeni:${kind}`)}>SAP'den çek</Button>
      <Button onClick={() => downloadTemplate(kind)}>Şablonu indir</Button>
      <Button onClick={exp}>Excel'e aktar</Button>
      <label className="btn plain">Excel'den al<input type="file" accept=".xlsx,.csv,.txt" hidden onChange={e => { read(e.target.files?.[0]); e.target.value = '' }} /></label>
      <Button kind="primary" icon={<Plus size={16} />} onClick={() => setEdit(blank())}>{d.one} ekle</Button></>}>
      {!list.length ? <Empty title={q ? 'Kayıt bulunamadı' : `Henüz ${d.one.toLocaleLowerCase('tr')} yok`}>{q ? 'Aramayı değiştirin.' : 'Tek tek ekleyin ya da listeyi SAP\'den veya Excel\'den alın.'}</Empty> :
        <div className="scroll"><table className="hover"><thead><tr>{cols.map(f => <th key={f.key} className={f.type === 'sayi' ? 'r' : ''}>{f.label}{f.suffix && `, ${f.suffix}`}</th>)}<th>Kullanım</th></tr></thead><tbody>{list.slice(0, 500).map(r => { const u = usage(s, kind, r); return <tr key={r.id}>{cols.map(f => <td key={f.key} className={f.type === 'sayi' ? 'r' : ''}>
          {f.key === open ? <button type="button" className="linkish" onClick={() => setEdit(r)}>{String(r[open] ?? '') || 'Adsız'}</button> : f.type === 'tesis' ? s.sites.find(x => x.id === r[f.key])?.name : f.type === 'tedarikci' ? s.partners.find(x => x.id === r[f.key])?.name
            : f.type === 'faktor' ? factors.get(String(r[f.key]))?.name ?? <span className="state tekrar">Faktör seçilmedi</span> : f.type === 'sayi' ? f.fine ? fine(r[f.key] as number | null) : f.suffix === 'km' ? exact(r[f.key] as number) : num(r[f.key] as number) : cellOut(s, factors, f, r)}</td>)}
          <td>{u.length ? u.join(', ') : <span className="muted">Kullanılmıyor</span>}</td></tr> })}</tbody></table></div>}
      {list.length > 500 && <p className="muted">İlk 500 kayıt gösteriliyor, kalan {nf(list.length - 500)} kaydı aramayla bulun.</p>}
    </Panel>
    {edit && <RecordForm kind={kind} value={edit} onClose={() => setEdit(null)} />}
    {naming && <NameMeters onClose={() => setNaming(false)} />}
  </Page>
}
const fine = (v: number | null) => v == null ? '—' : v.toLocaleString(loc(), { maximumFractionDigits: 5 })
const strip = ({ sure: _, ...r }: Rec): Rec => ({ ...r, id: uid() }) as Rec

export function RecordForm({ kind, value, onClose, onSaved }: { kind: MasterKind; value: Rec; onClose: () => void; onSaved?: (r: Rec) => void }) {
  const s = useApp(), factors = useFactors(), factorOptions = useFactorOptions(), d = MASTER[kind]
  const [r, setR] = useState(value), set = (p: object) => setR({ ...r, ...p })
  const used = value.id ? usage(s, kind, value) : [], locked = kind === 'sayac' && !!used.length, err = problem(s, kind, r)
  const ready = kind === 'arac' ? libraryVehicle(value.id) : undefined
  const factor = kind === 'malzeme' ? factors.get(String(r.factorId)) : undefined, direct = factor && materialRate({ unit: String(r.unit), perUnit: null }, factor)
  // Çevrilebilen birimde elle dönüşüm kullanılmaz
  const save = () => { const rec = { ...r, id: r.id || uid(), ...(kind === 'malzeme' && direct != null && { perUnit: null }) }; for (const f of d.fields) if (typeof rec[f.key as 'id'] === 'string') Object.assign(rec, { [f.key]: String(rec[f.key as 'id']).trim() }); update(x => saveRecord(x, kind, rec)); onSaved?.(rec); onClose() }
  const input = (f: MasterField) => {
    const v = String(r[f.key] ?? ''), p = { label: f.label, value: v, hint: f.hint, onChange: (x: string) => set({ [f.key]: x }) }
    if (f.key === 'perUnit') return factor && direct == null ? <Num key={f.key} nullable label={`1 ${String(r.unit)} kaç ${factor.unit}?`} unit={factor.unit} value={r.perUnit as number | null} onChange={x => set({ perUnit: x })} hint="Faktörün birimi farklı olduğu için gerekli" /> : null
    if (f.type === 'sayi') return <Num key={f.key} nullable={f.nullable} label={f.label} unit={f.suffix} hint={f.hint} value={r[f.key] as number} onChange={x => set({ [f.key]: f.nullable ? x : f.key === 'share' ? Math.min(100, Math.max(0, x ?? 0)) : x ?? 0 })} />
    if (f.type === 'birim') return <Select key={f.key} {...p} options={v && !UNITS.includes(v) ? [{ value: v, label: v }, ...unitOptions] : unitOptions} empty="Seçin" />
    if (f.type === 'tesis') return <Select key={f.key} {...p} options={s.sites.map(x => ({ value: x.id, label: `${x.code} ${x.name}` }))} empty="Seçin" />
    if (f.type === 'tedarikci') return <Select key={f.key} {...p} options={s.partners.map(x => ({ value: x.id, label: `${x.code} ${x.name}` }))} empty="Yok" />
    if (f.type === 'tur') return <Select key={f.key} {...p} options={Object.entries(ASSET_KINDS).map(([value, label]) => ({ value, label }))} />
    if (f.type === 'yol') return <Select key={f.key} {...p} options={Object.entries(MODES).map(([value, label]) => ({ value, label }))} />
    if (f.type === 'faktor') return <Select key={f.key} {...p} onChange={x => choose(x, id => setR(o => ({ ...o, [f.key]: id })), { query: String(r.name ?? '') })} span={2} options={factorOptions} empty="Henüz seçilmedi" hint="Değişiklik ürün ayak izlerine hemen yansır. Önceki faaliyet kayıtları kendi faktörünü korur." />
    if (r.own !== 'nakliyeci' && (f.key === 'fuelBy' || f.type === 'nakliyeci')) return null
    if (CHOICES[f.type]) return <Select key={f.key} {...p} options={CHOICES[f.type]!} empty={f.key === 'fuelId' ? undefined : f.required ? 'Seçin' : 'Nakliyeci'} />
    if (f.type === 'gun' || f.type === 'ay') return <Text key={f.key} {...p} type={f.type === 'gun' ? 'date' : 'month'} />
    if (f.type === 'tip') return <Select key={f.key} {...p} options={vehiclesOf(s).map(x => ({ value: x.id, label: x.name, group: MODES[x.mode] }))} empty="Belirtilmedi" />
    if (f.type === 'nakliyeci') return <Select key={f.key} {...p} options={s.carriers.map(x => ({ value: x.id, label: x.name }))} empty="Belirtilmedi" />
    if (f.key === 'tag' && locked) return <Text key={f.key} {...p} disabled hint="Okuması ya da akışı olan sayacın etiketi değişmez" />
    return <Text key={f.key} {...p} />
  }
  return <Modal title={value.id ? String(value.name) : `${d.one} ekle`} onClose={onClose} footer={<>
    {ready ? value !== ready as unknown && <Button onClick={() => { update(x => removeRecord(x, kind, value.id), 'Hazır değere dönüldü'); onClose() }}>Hazır değere dön</Button> : value.id && <Button kind="danger" disabled={!!used.length} title={used.length ? 'Kullanımda olan kayıt silinemez' : undefined} onClick={() => { update(x => removeRecord(x, kind, value.id), `${d.one} silindi`); onClose() }}>Sil</Button>}<span className="grow" />
    <Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!!err} onClick={save}>Kaydet</Button></>}>
    <div className="form">{d.fields.filter(f => !f.virtual).map(input)}</div>
    {kind === 'plaka' && !!value.id && value.own !== r.own && <Notes items={[{ level: 'bilgi', text: r.from && r.from !== value.from ? 'Yeni sahiplik başlangıç tarihinden itibaren geçerli olur, önceki aylar değişmez.' : 'Başlangıç tarihi değişmezse bu bir düzeltme sayılır ve geçmiş aylar da yeniden hesaplanır.' }]} />}
    {err && mustMap(kind).every(k => String(r[k] ?? '').trim()) ? <Notes items={[{ level: 'uyari', text: err }]} /> : null}
    {!!used.length && <p className="muted">Kullanıldığı yerler: {used.join(', ')}</p>}
    {kind === 'urun' && value.id && <Button kind="ghost" onClick={() => go('urun', value.id)}>Ayak izini aç</Button>}</Modal>
}

/** Excel'deki kodların karşılığı (01 = öz mal) bu bilgisayarda hatırlanır; SAP bağlantısınınki bağlantıda durur */
const wordsAt = (kind: MasterKind) => `yaprak.kodlar.${getState().sirket ?? ''}.${kind}`
const wordsOf = (kind: MasterKind): Record<string, string> => { try { const x = JSON.parse(localStorage.getItem(wordsAt(kind)) ?? '{}') as Record<string, unknown>; return Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => e[0].startsWith('=') && typeof e[1] === 'string')) } catch { return {} } }
export function MasterImport({ kind, file, onClose, tools }: { tools?: ReactNode; kind: MasterKind; file: { name: string; sheets: SheetData[] }; onClose: () => void }) {
  const [at, setAt] = useState(0), sheet = file.sheets[at], [m, setM] = useState<MasterMap>(() => ({ cols: guessColumns(kind, sheet.columns), fixed: wordsOf(kind) }))
  const done = () => { const l = Object.entries(m.fixed).filter(([k]) => k.startsWith('=')); if (l.length) try { localStorage.setItem(wordsAt(kind), JSON.stringify({ ...wordsOf(kind), ...Object.fromEntries(l) })) } catch { /* yer yoksa bir dahaki sefere yeniden sorulur */ } onClose() }
  return <Page title={`${MASTER[kind].title}: Excel'den al`} sub={`${file.name}, ${nf(sheet.rows.length)} satır`} actions={<Button onClick={onClose}>Vazgeç</Button>}>
    {(tools || file.sheets.length > 1) && <div className="filters">{tools}{file.sheets.length > 1 && <Select label="Sayfa" value={String(at)} onChange={v => { setAt(+v); setM({ cols: guessColumns(kind, file.sheets[+v].columns), fixed: wordsOf(kind) }) }} options={file.sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${nf(x.rows.length)} satır)` }))} />}</div>}
    <MasterMapper kind={kind} rows={sheet.rows} columns={sheet.columns} value={m} onChange={setM} onDone={done} src={file.name} />
  </Page>
}

export interface MasterMap { cols: Record<string, string>; fixed: Record<string, string>; known?: boolean }
/** Sütun eşleme ve önizleme; Excel dosyasında ve sistem bağlantısında ortak. */
export function MasterMapper({ kind, rows, columns, value: m, onChange, onDone, conn, src }: { src?: string; kind: MasterKind; rows: RawRow[]; columns: string[]; value: MasterMap; onChange: (m: MasterMap) => void; onDone: (n?: number) => void; conn?: Connection }) {
  const s = useApp(), factors = useFactors(), d = MASTER[kind], { cols, fixed } = m
  const need = mustMap(kind).filter(k => !cols[k])
  const plan = useMemo(() => (kind === 'yakit' ? !need.length : cols[d.code]) ? planMaster(s, factors, kind, rows, cols, { fixed, source: conn ? 'api' : 'excel', knownOnly: m.known, dot: dotted(conn) }) : [], [s, factors, kind, rows, cols, fixed, m.known, d.code, conn])
  const c = (x: string) => plan.filter(p => p.status === x).length, n = c('yeni') + c('guncel'), limit = conn ? rowLimitHit(conn, rows.length) : null
  // Kaynağın kendi kodları (01, OWN) bir kez eşlenir ve bağlantıyla birlikte saklanır
  const words = [...new Map([...Object.keys(fixed).filter(k => k.startsWith('=')).map(k => { const [field, ...rest] = k.slice(1).split(':'); return [k, { field, text: rest.join(':').toLocaleUpperCase('tr') }] as const }), ...plan.filter(p => p.word).map(p => [wordKey(p.word!.field, p.word!.text), p.word!] as const)])].filter(([key, w]) => conn || rows.some(r => wordKey(w.field, String(r[cols[w.field]] ?? '')) === key))
  const reasons = [...plan.filter(p => p.status === 'hata').reduce((a, p) => a.set(p.message!, [...(a.get(p.message!) ?? []), p.row]), new Map<string, number[]>())].slice(0, 8)
  const order = { hata: 0, guncel: 1, yeni: 2, atla: 3, ayni: 4 }, bare = kind === 'malzeme' ? plan.filter(p => p.status === 'yeni' && !p.rec!.factorId).length : 0
  const diff = (p: MasterRow) => p.status !== 'guncel' ? p.message : d.fields.filter(f => !f.virtual && (p.old![f.key] ?? '') !== (p.rec![f.key] ?? '')).map(f => `${f.label}: ${cellOut(s, factors, f, p.old!) || 'boş'} → ${cellOut(s, factors, f, p.rec!)}`).join(', ')
  return <>
    <Panel title="Sütunları eşleyin" sub={kind === 'yakit' ? 'Plakası, ayı ve yakıtı aynı olan satırlar toplanır. Aynı ay yeniden gelirse miktarı güncellenir, listede olmayan kayıt silinmez.' : kind === 'plaka' ? 'Plakası aynı olan araç güncellenir, listede olmayan araç silinmez. Aynı plaka farklı başlangıç tarihleriyle geçiyorsa önceki dönemleri de saklanır.' : 'Kodu aynı olan kayıt güncellenir, yeni kod eklenir. Boş hücre var olan değeri silmez, listede olmayan kayıt silinmez.'}><div className="maprows">{d.fields.map(f => <div key={f.key} className={need.includes(f.key) || f.type === 'tesis' && !cols[f.key] && !fixed[f.key] && s.sites.length > 1 ? 'todo' : ''}><label htmlFor={`a-${f.key}`}>{f.label}{f.required && <abbr title="Zorunlu">*</abbr>}</label>
      <select id={`a-${f.key}`} value={cols[f.key] ?? ''} onChange={e => { const x = { ...cols }; if (e.target.value) x[f.key] = e.target.value; else delete x[f.key]; onChange({ ...m, cols: x }) }}><option value="">{conn ? 'Yanıtta yok' : 'Dosyada yok'}</option>{columns.map(o => <option key={o} value={o}>{o}</option>)}</select>
      {f.type === 'tesis' && !cols[f.key] ? <select aria-label="Yeni kayıtların tesisi" value={fixed[f.key] ?? ''} onChange={e => onChange({ ...m, fixed: { ...fixed, [f.key]: e.target.value } })}><option value="">ya da yeni kayıtlar için seçin</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select>
        : CHOICES[f.type] && !cols[f.key] && f.key !== 'fuelBy' ? <select aria-label={`Bütün satırlar için ${f.label.toLocaleLowerCase('tr')}`} value={fixed[f.key] ?? (f.key === 'fuelId' ? 'diesel-car' : '')} onChange={e => onChange({ ...m, fixed: { ...fixed, [f.key]: e.target.value } })}><option value="">ya da hepsi için seçin</option>{CHOICES[f.type]!.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : <span className="sample">{cols[f.key] && rows.slice(0, 3).map(r => String(r[cols[f.key]] ?? '')).filter(Boolean).join(', ')}</span>}</div>)}</div>
      {kind !== 'yakit' && <label className="check"><input type="checkbox" checked={!!m.known} onChange={e => onChange({ ...m, known: e.target.checked })} />Yalnızca programda kayıtlı kodları güncelle, yeni kayıt ekleme</label>}</Panel>
    {!!words.length && <Panel title="Kaynağınızdaki kodların karşılığı" sub={conn ? 'Bir kez seçin, sonraki çekmelerde kendiliğinden kullanılır.' : 'Bir kez seçin, bu bilgisayardaki sonraki aktarımlarda kendiliğinden kullanılır.'}><div className="maprows">{words.map(([key, w]) => <div key={key} className={fixed[key] ? '' : 'todo'}><label htmlFor={`w-${key}`}>{w.text}<small>{d.fields.find(f => f.key === w.field)?.label}</small></label>
      <select id={`w-${key}`} value={fixed[key] ?? ''} onChange={e => { const x = { ...fixed }; if (e.target.value) x[key] = e.target.value; else delete x[key]; onChange({ ...m, fixed: x }) }}><option value="">Seçin</option>{CHOICES[d.fields.find(f => f.key === w.field)!.type]!.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select><span className="sample">{nf(rows.filter(r => wordKey(w.field, String(r[cols[w.field]] ?? '')) === key).length)} satırda</span></div>)}</div></Panel>}
    <Panel title="Önizleme" sub={need.length ? `Şu sütunları seçin: ${need.map(k => d.fields.find(f => f.key === k)!.label.toLocaleLowerCase('tr')).join(', ')}` : `${nf(c('yeni'))} yeni, ${nf(c('guncel'))} güncellenecek, ${nf(c('ayni'))} aynı, ${c('atla') ? `${nf(c('atla'))} atlanacak, ` : ''}${nf(c('hata'))} hatalı`}
      actions={<Button kind="primary" disabled={!!need.length || !conn && !n} onClick={() => { if (n) update(x => applyMaster(x, kind, plan, uid), `${nf(n)} kayıt aktarıldı`, { src: conn?.name ?? src }); onDone(n) }}>{n ? `${nf(n)} kaydı aktar` : conn ? 'Eşlemeyi kaydet' : 'Aktar'}</Button>}>
      <Notes items={[...(limit ? [{ level: 'uyari' as const, text: `Yanıt ${nf(limit)} satırlık sınıra dayandı, eksik olabilir. Bağlantının parametrelerine daha büyük bir RowCount ekleyin.` }] : []), ...reasons.map(([t, r]) => ({ level: 'hata' as const, text: `${t} (satır ${r.slice(0, 5).join(', ')}${r.length > 5 ? ` ve ${nf(r.length - 5)} satır daha` : ''})` })), ...(bare ? [{ level: 'uyari' as const, text: `${nf(bare)} yeni malzemenin emisyon faktörü yok. Aktardıktan sonra listeden seçin.` }] : [])]} />
      {!!plan.length && <LongTable label="Önizleme" rows={[...plan].sort((a, b) => order[a.status] - order[b.status] || a.row - b.row)} head={<><th>Satır</th><th>Durum</th><th>Kod</th><th>Ad</th><th>Açıklama</th></>} row={p => <tr key={p.row}><td>{p.row}</td><td><span className={`state ${p.status === 'hata' ? 'hata' : p.status === 'atla' ? 'tekrar' : 'ok'}`}>{{ yeni: 'Yeni', guncel: 'Güncellenecek', ayni: 'Aynı', hata: 'Hatalı', atla: 'Atlanacak' }[p.status]}</span></td><td>{p.code}</td><td>{p.name}</td><td>{diff(p)}</td></tr>} />}</Panel>
  </>
}
