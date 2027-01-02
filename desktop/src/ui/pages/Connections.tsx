import { T } from '../../dil'
import { loc, shortDate } from '../../engine/bicim'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Plus, RefreshCw } from 'lucide-react'
import { emptyMapping, guessFields, suggestValues, type RawRow } from '../../engine/importer'
import { buildUrl, DEFAULT_SCHEDULE, hasToken, nextSlot } from '../../engine/sync'
import { S4_SHIP, looksShipped, shipColumns, shipOptions, startShipMap } from '../../engine/tasimaCekme'
import type { Connection, Mapping, MasterKind, Schedule, ShipMap } from '../../engine/types'
import { guessColumns, guessKind, KINDS, MASTER, S4_PATH } from '../../engine/master'
import { AuthError, clearRetry, elsewhere, mark, noRows, pullText, rowsOf } from '../../scheduler'
import { factorMap, getState, native, nf, note, run, toast, uid, update, useApp, useDataCopy, type Background, type Inbox, type ServerInfo } from '../../store'
import { Button, Empty, Modal, Notes, Page, Panel, Select, Text } from '../kit'
import { Mapper } from './Mapper'
import { MasterMapper, type MasterMap } from './Master'
import { ShipmentMapper } from './ShipmentImport'

/** Çekmek tek başına yetmez: kayıtlar önizlemedeki aktar düğmesiyle programa girer */
const WAITING = 'Çekildi ama aktarılmadı'
const TYPES: { value: Connection['type']; label: string }[] = [
  { value: 'mii', label: 'SAP MII (Illuminator sorgusu)' }, { value: 'odata', label: 'SAP OData servisi' }, { value: 'rest', label: 'REST API (JSON ya da XML)' }, { value: 'webhook', label: 'Dışarıdan gönderim (karşı sistem buraya yollar)' },
]
const EVERY: { value: Schedule['every'] | ''; label: string }[] = [{ value: '', label: 'Kapalı, elle çekerim' }, { value: 'saat', label: 'Saatte bir' }, { value: 'gun', label: 'Her gün' }, { value: 'hafta', label: 'Her hafta' }, { value: 'ay', label: 'Her ay' }]
const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']
const when = (d: Date | string) => new Date(d).toLocaleString(loc(), { dateStyle: shortDate(), timeStyle: 'short' })
interface Staged { conn: Connection; rows: RawRow[]; columns: string[]; inboxId?: string }
/** Bağlantı ilk kez eşlenirken gelen sütunlar seçilen veri türüne benzemiyorsa nedenini söyler. */
const mismatch = ({ conn, columns }: Staged): string | null => {
  const list = `Gelen sütunlar: ${columns.slice(0, 6).join(', ')}.`
  if (conn.ships) return conn.shipMap || looksShipped(columns) ? null : `Gelen veride sevkiyat no, tarih ya da ağırlık sütunu tanınmadı. ${list}`
  if (conn.master) return conn.masterCols || guessColumns(conn.master, columns)[MASTER[conn.master].code] ? null : `Gelen veri "${MASTER[conn.master].title}" ana verisine benzemiyor. ${list} Bağlantının adresini ya da "Ne gelecek?" seçimini kontrol edin.`
  const any = (['faaliyet', 'okuma', 'uretim'] as const).some(t => { const g = guessFields(columns, t); return g.period && g.quantity })
  return conn.mapping || any ? null : `Gelen veride dönem ya da miktar sütunu tanınmadı. ${list}`
}

const SHIP = 'sevkiyat', what = (c: Connection) => c.ships ? 'Sevkiyatlar' : c.master ? `Ana veri: ${MASTER[c.master].title}` : 'Tüketim, okuma, üretim'
const blankShip = (): Connection => ({ ...blankConn(), name: 'SAP sevkiyatlar', type: 'odata', ships: true })
const blankConn = (master?: MasterKind): Connection => ({ id: '', name: master ? T(`SAP ${MASTER[master].title.toLocaleLowerCase('tr')}`) : '', type: master ? 'odata' : 'mii', url: '', auth: 'basic', username: '', queryTemplate: '', params: '', master })

export function Connections({ start }: { start?: string }) {
  const s = useApp(), data = useDataCopy()
  const [edit, setEdit] = useState<Connection | null>(() => { const k = KINDS.find(k => start === `yeni:${k}`); return start === `yeni:${SHIP}` ? blankShip() : k ? blankConn(k) : null }), [busy, setBusy] = useState(''), [staged, setStaged] = useState<Staged | null>(null), [m, setM] = useState<Mapping | null>(null), [mm, setMm] = useState<MasterMap | null>(null), [sm, setSm] = useState<ShipMap | null>(null), [pick, setPick] = useState<MasterKind | typeof SHIP | ''>('')
  const [server, setServer] = useState<ServerInfo | null>(null), [inbox, setInbox] = useState<Inbox[]>([]), [bg, setBg] = useState<Background | null>(null)
  const refresh = useCallback(() => { if (native) run(native.inboxList().then(setInbox)) }, [])
  useEffect(() => { if (!native) return; run(native.serverInfo().then(setServer)); run(native.bgInfo().then(setBg)); refresh(); return native.onInbox(refresh) }, [refresh])

  const stage = (conn: Connection, text: string, inboxId?: string) => {
    setPick('')
    const rows = rowsOf(conn, text)
    if (!rows.length) throw new Error(noRows(conn, text))
    const columns = [...new Set(rows.slice(0, 200).flatMap(r => Object.keys(r)))], st = getState()
    if (conn.ships) { const cs = shipColumns(rows); setSm(conn.shipMap ? { ...conn.shipMap, km: {} } : startShipMap(conn, cs)); setStaged({ conn, rows, columns: cs, inboxId }); return }
    if (conn.master) { setMm({ cols: conn.masterCols ?? guessColumns(conn.master, columns), fixed: conn.masterFixed ?? {}, known: conn.masterKnown }); setStaged({ conn, rows, columns, inboxId }); return }
    const base = conn.mapping ?? { ...emptyMapping(columns.some(c => /tag|sayac|meter/i.test(c)) ? 'okuma' : 'faaliyet') }
    const next = conn.mapping ? base : { ...base, fields: guessFields(columns, base.target) }
    setM({ ...next, values: suggestValues(rows, next, st, [...factorMap(st).values()]) })
    setStaged({ conn, rows, columns, inboxId })
  }
  const fetchNow = async (c: Connection) => {
    setBusy(c.id)
    try {
      stage(c, await pullText(c)); clearRetry(c.id)
      mark(c.id, false, 'ok', WAITING, { paused: undefined })
    } catch (e) { mark(c.id, false, 'hata', (e as Error).message, e instanceof AuthError && c.schedule ? { paused: (e as Error).message } : {}); throw e } finally { setBusy('') }
  }
  const finish = (n?: number) => {
    const said = n == null ? {} : { lastLevel: 'ok' as const, lastStatus: n ? `${nf(n)} kayıt aktarıldı` : 'Yeni ya da değişen kayıt yok' }
    if (staged) update(x => ({ ...x, connections: x.connections.map(c => c.id === staged.conn.id ? { ...c, ...(staged.conn.ships ? { shipMap: { ...sm!, km: {}, routes: undefined } } : staged.conn.master ? { masterCols: mm!.cols, masterFixed: mm!.fixed, masterKnown: mm!.known } : { mapping: m! }), ...(c.lastLevel === 'bekliyor' ? { lastLevel: 'ok' as const, lastStatus: 'İncelendi' } : {}), ...said } : c) }))
    // Yeni çekilen veri işlendiyse aynı bağlantının bekleyen eski paketi de geçersizdir
    const done = staged ? inbox.filter(i => i.id === staged.inboxId || (staged.conn.type !== 'webhook' && i.connectionId === staged.conn.id)) : []
    if (done.length) run(Promise.all(done.map(i => native!.inboxRemove(i.id))).then(refresh))
    setStaged(null)
  }
  /** Bağlantı yanlış türde kaydedilmişse düzenleme ekranına dönmeden düzeltir */
  const asMaster = (k: MasterKind | typeof SHIP) => {
    if (!staged) return
    if (k === SHIP) { const conn = { ...staged.conn, ships: true as const }; update(x => ({ ...x, connections: x.connections.map(c => c.id === conn.id ? { ...c, ships: true as const } : c) }), 'Bağlantı artık sevkiyat getiriyor'); setSm(startShipMap(conn, staged.columns)); setM(null); setPick(''); setStaged({ ...staged, conn }); return }
    update(x => ({ ...x, connections: x.connections.map(c => c.id === staged.conn.id ? { ...c, master: k } : c) }), `Bağlantı artık ${MASTER[k].title} getiriyor`)
    setMm({ cols: guessColumns(k, staged.columns), fixed: {} }); setM(null); setPick(''); setStaged({ ...staged, conn: { ...staged.conn, master: k } })
  }
  const shipOpt = useMemo(() => staged?.conn.ships ? shipOptions(staged.conn, new Date()) : undefined, [staged]), odd = staged && mismatch(staged), warn = odd && <Notes items={[{ level: 'uyari', text: odd }]} />
  if (staged?.conn.ships && sm) return <Page title={staged.conn.name} sub={`Sevkiyatlar, ${nf(staged.rows.length)} satır geldi. Eşleme bu bağlantı için saklanır.`} actions={<Button onClick={() => setStaged(null)}>Vazgeç</Button>}>
    {warn}<ShipmentMapper rows={staged.rows} columns={staged.columns} value={sm} onChange={setSm} name={staged.conn.name} conn={staged.conn} options={shipOpt} onDone={finish} /></Page>
  if (staged?.conn.master && mm) return <Page title={staged.conn.name} sub={`${MASTER[staged.conn.master].title}, ${nf(staged.rows.length)} satır geldi. Eşleme bu bağlantı için saklanır.`} actions={<Button onClick={() => setStaged(null)}>Vazgeç</Button>}>
    {warn}<MasterMapper kind={staged.conn.master} rows={staged.rows} columns={staged.columns} value={mm} onChange={setMm} conn={staged.conn} onDone={finish} /></Page>
  const kind = staged && odd ? pick || (looksShipped(staged.columns) ? SHIP : '') || guessKind(staged.columns, staged.conn.queryTemplate || staged.conn.url) || '' : ''
  if (staged && m) return <Page title={staged.conn.name} sub="Gelen veriyi eşleyin. Eşleme bu bağlantı için saklanır." actions={<Button onClick={() => setStaged(null)}>Vazgeç</Button>}>
    {warn}{odd && <Panel title="Bu bir ana veri ya da sevkiyat mı?" sub="Tanım ve sevkiyat listeleri tüketim olarak aktarılamaz. Türünü seçince bağlantı da düzeltilir." actions={<Button kind="primary" disabled={!kind} onClick={() => kind && asMaster(kind)}>{kind ? `${kind === SHIP ? 'Sevkiyatlar' : MASTER[kind].title} olarak al` : 'Türünü seçin'}</Button>}><div className="form"><Select label="Veri türü" value={kind} onChange={v => setPick(v as MasterKind)} options={[{ value: '', label: 'Seçin' }, { value: SHIP, label: 'Sevkiyatlar' }, ...KINDS.map(k => ({ value: k, label: MASTER[k].title }))]} /></div></Panel>}
    <Mapper rows={staged.rows} columns={staged.columns} mapping={m} setMapping={setM} source="api" name={staged.conn.name} conn={staged.conn.type === 'webhook' ? undefined : staged.conn} onDone={finish} /></Page>

  const copy = (t: string) => run(navigator.clipboard.writeText(t).then(() => toast('Kopyalandı')))
  return <Page db={['baglantilar']} title="Sistem bağlantıları" sub="SAP MII, S/4HANA ya da başka bir sistemden tüketim, sayaç, üretim, sevkiyat ve ana veri alın."
    actions={<Button kind="primary" icon={<Plus size={16} />} onClick={() => setEdit(blankConn())}>Bağlantı ekle</Button>}>
    {!native && <Notes items={[{ level: 'uyari', text: 'Tarayıcı önizlemesindesiniz. Bağlantılar yalnızca masaüstü sürümünde çalışır.' }]} />}
    {!!inbox.length && <Panel title="Gelen veriler" sub="Karşı sistemden gelen ve onayınızı bekleyen paketler. İnceleyene kadar hesaba girmez."><table><tbody>{inbox.map(i => { const c = s.connections.find(x => x.id === i.connectionId); return <tr key={i.id}><td>{new Date(i.at).toLocaleString(loc())}</td><td>{c?.name ?? 'Silinmiş bağlantı'}{i.reason && <small>{i.reason}</small>}</td><td className="r">{nf(i.text.length / 1024, 1)} KB</td>
      <td className="r">{c && <Button kind="primary" onClick={() => { try { stage(c, i.text, i.id) } catch (e) { toast((e as Error).message, 'hata') } }}>İncele ve aktar</Button>} <Button onClick={() => run(native!.inboxRemove(i.id).then(() => { note('Silme', 'Gelen veri paketi', c?.name ?? 'Silinmiş bağlantı', [['Geliş zamanı', new Date(i.at).toLocaleString(loc()), '']]); refresh() }))}>Sil</Button></td></tr> })}</tbody></table></Panel>}
    <Panel>{!s.connections.length ? <Empty title="Bağlantı yok">İlk bağlantıyı ekleyin. Parolalar bu bilgisayarın anahtarlığında şifreli saklanır.</Empty> :
      <table><thead><tr><th>Bağlantı</th><th>Tür</th><th>Otomatik çekme</th><th>Son çalışma</th><th /></tr></thead><tbody>{s.connections.map(c => <tr key={c.id}>
        <td><button type="button" className="linkish" onClick={() => setEdit(c)}>{c.name}</button><small>{c.type === 'webhook' ? `/api/v1/ingest/${c.id}` : c.url.split('?')[0]}</small></td><td>{TYPES.find(t => t.value === c.type)!.label}<small>{what(c)}</small></td>
        <td>{c.type === 'webhook' ? '—' : !c.schedule ? 'Kapalı' : c.paused ? <span className="state hata">Durduruldu</span> : elsewhere(c, data) ? <>{EVERY.find(e => e.value === c.schedule!.every)!.label}<small>Takvimi kuran bilgisayar çeker</small></> : <>{EVERY.find(e => e.value === c.schedule!.every)!.label}<small>Sıradaki: {when(nextSlot(c.schedule, new Date()))}</small></>}</td>
        <td>{c.lastRun ? <>{when(c.lastRun)}<small className={c.lastLevel === 'hata' || c.lastStatus === WAITING ? 'miss' : ''}>{c.lastStatus}</small></> : 'Henüz çalışmadı'}</td>
        <td className="r">{c.type !== 'webhook' && <Button icon={<RefreshCw size={15} className={busy === c.id ? 'spin' : ''} />} disabled={!!busy} onClick={() => run(fetchNow(c))}>{busy === c.id ? 'Çekiliyor' : 'Veriyi çek'}</Button>}</td></tr>)}</tbody></table>}
</Panel>
    {bg && <Panel title="Arka planda çalışma" sub={bg.background ? 'Otomatik çekme ya da veri alma ucu açıksa pencereyi kapatmak programı durdurmaz. Tamamen kapatmak için bildirim alanındaki yaprak simgesine sağ tıklayın.' : 'Otomatik çekme yalnızca pencere açıkken çalışır. Kaçırılan çekme, programı açtığınızda bir kez yapılır.'}>
      <label className="check"><input type="checkbox" checked={bg.background} onChange={e => run(native!.bgSet({ background: e.target.checked }).then(setBg))} />Pencereyi kapatınca arka planda çalışmaya devam et</label>
      <label className="check"><input type="checkbox" checked={bg.login} disabled={!bg.background || !bg.loginSupported} onChange={e => run(native!.bgSet({ login: e.target.checked }).then(setBg))} />Bilgisayarda oturum açınca arka planda başlat{!bg.loginSupported && ' (Windows ve macOS paketinde kullanılabilir)'}</label></Panel>}
    {server && <Panel title="Veri alma ucu" sub="MII, PI/PO ya da başka bir sistem bu adrese JSON veya XML gönderebilir. Program açıkken ya da arka plandayken çalışır."
      actions={<Button kind={server.enabled ? 'plain' : 'primary'} onClick={() => run(native!.serverSet({ enabled: !server.enabled, lan: server.lan }).then(setServer))}>{server.enabled ? 'Kapat' : 'Aç'}</Button>}>
      {server.enabled && <div className="kv">
        {server.hosts.map(h => <div key={h}><span>Adres</span><code>POST http://{h}:{server.port}/api/v1/ingest/&lt;bağlantı&gt;</code></div>)}
        <div><span>Başlık</span><code>Authorization: Bearer {server.token?.slice(0, 6)}…</code><Button icon={<Copy size={14} />} onClick={() => copy(server.token ?? '')}>Anahtarı kopyala</Button><Button onClick={() => run(native!.serverRotate().then(x => { setServer(x); toast('Yeni anahtar üretildi, eskisi artık geçmez') }))}>Yenile</Button></div>
        <label className="check"><input type="checkbox" checked={server.lan} onChange={e => run(native!.serverSet({ enabled: true, lan: e.target.checked }).then(setServer))} />Aynı ağdaki sunuculardan gönderime izin ver. Trafik şifresizdir, yalnızca güvenilir şirket ağında açın.</label>
      </div>}</Panel>}
    {edit && <ConnForm value={edit} onClose={() => setEdit(null)} />}
  </Page>
}

function ConnForm({ value, onClose }: { value: Connection; onClose: () => void }) {
  const [c, setC] = useState(value), [secret, setSecret] = useState(''), [has, setHas] = useState(false)
  useEffect(() => { if (native && value.id) run(native.hasSecret(value.id).then(setHas)) }, [value.id])
  const set = (p: Partial<Connection>) => setC({ ...c, ...p })
  let url = '', urlOk = c.type === 'webhook'
  try { url = buildUrl(c); urlOk ||= /^https?:$/.test(new URL(url).protocol) } catch { /* adres henüz tamamlanmadı */ }
  const pc = useDataCopy()?.pc, host = () => { try { return new URL(c.url).origin } catch { return 'https://s4.sirket.local' } }
  const save = async () => {
    const id = c.id || uid()
    // Adres değiştiyse eski sunucunun parolası yeni sunucuya gitmesin
    let moved = false
    try { moved = !!value.id && !!value.url && new URL(value.url).origin !== new URL(c.url).origin } catch { moved = !!value.id && c.type !== 'webhook' }
    if (native && (secret || moved)) { const r = await native.setSecret(id, secret); if (secret && !r.persisted) toast('Bu bilgisayarda anahtarlık yok. Parola yalnızca program kapanana kadar tutulur.', 'hata'); if (moved && !secret) toast('Sunucu adresi değişti, parolayı yeniden girin.', 'hata') }
    if (secret) note('Değiştirme', 'Sistem bağlantısı', c.name, [['Parola ya da anahtar', has ? 'Kayıtlı' : '', 'Yenisi kaydedildi']])
    // Takvim değiştiyse ilk çekme bir sonraki saatinde yapılır, geçmiş bir saat için hemen başlamaz
    const same = JSON.stringify(sch) === JSON.stringify(value.schedule)
    const next: Connection = { ...c, id, paused: undefined, schedule: sch && (same ? sch : { ...sch, since: new Date().toISOString(), pc }) }
    clearRetry(id)
    update(x => ({ ...x, connections: c.id ? x.connections.map(o => o.id === id ? { ...next, mapping: o.mapping, ...(next.ships && { shipMap: o.shipMap }), ...(o.master === next.master && { masterCols: o.masterCols, masterFixed: o.masterFixed, masterKnown: o.masterKnown }), lastRun: o.lastRun, lastStatus: o.lastStatus, lastLevel: o.lastLevel, lastAuto: o.lastAuto, log: o.log } : o) : [...x.connections, next] }))
    onClose()
  }
  const sch = c.schedule, setSch = (p: Partial<Schedule>) => set({ schedule: { ...(sch ?? DEFAULT_SCHEDULE), ...p } })
  const remove = () => { if (native) run(native.setSecret(c.id, '')); update(x => ({ ...x, connections: x.connections.filter(o => o.id !== c.id) }), 'Bağlantı silindi'); onClose() }
  return <Modal title={c.id ? 'Bağlantıyı düzenle' : 'Bağlantı ekle'} onClose={onClose} footer={<>{c.id && <Button kind="danger" onClick={remove}>Sil</Button>}<span className="grow" /><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!c.name.trim() || !urlOk} onClick={() => run(save())}>Kaydet</Button></>}>
    <div className="form">
      <Select label="Ne gelecek?" span={2} value={c.ships ? SHIP : c.master ?? ''} onChange={v => set({ ships: v === SHIP || undefined, master: v === SHIP ? undefined : v as MasterKind || undefined, masterCols: undefined, masterFixed: undefined, masterKnown: undefined })} options={[{ value: '', label: 'Tüketim, sayaç okuması ya da üretim miktarı' }, { value: SHIP, label: 'Sevkiyatlar' }, ...KINDS.map(k => ({ value: k, label: MASTER[k].title, group: 'Ana veri' }))]} />
      <Text label="Ad" value={c.name} onChange={name => set({ name })} /><Select label="Tür" value={c.type} onChange={t => set({ type: t as Connection['type'] })} options={TYPES} />
      {c.type === 'mii' && <><Text label="Sunucu adresi" span={2} value={c.url} onChange={url => set({ url })} placeholder="https://mii.sirket.local:50001" />
        <Text label="Sorgu şablonu (QueryTemplate)" span={2} value={c.queryTemplate ?? ''} onChange={queryTemplate => set({ queryTemplate })} placeholder="Proje/Klasor/SorguAdi" />
        <div className="field" style={{ gridColumn: 'span 2' }}><label htmlFor="prm">Parametreler, her satıra bir tane</label><textarea id="prm" rows={3} value={c.params} placeholder={c.master ? 'Param.1=1010\nRowCount=50000' : 'Param.1=1010\nStartDate={baslangic}\nEndDate={bitis}\nRowCount=5000'} onChange={e => set({ params: e.target.value })} />{!c.master && !hasToken(c) && <Button kind="ghost" onClick={() => set({ params: [c.params?.trim(), 'StartDate={baslangic}', 'EndDate={bitis}'].filter(Boolean).join('\n') })}>Tarih aralığını ekle</Button>}</div></>}
      {c.ships && <p className="muted" style={{ gridColumn: 'span 2' }}>Her satırda sevkiyat no, tarih ve ağırlık olmalı; güzergâh, nakliyeci, tesis, malzeme ve teslim şekli varsa program onları da kullanır. Giden ve gelen için ayrı bağlantı kurabilirsiniz. Transportation Management ya da ECC kullanıyorsanız navlun siparişini veren OData ya da MII sorgusunun adresini yazın.</p>}
      {(c.type === 'odata' || c.type === 'rest') && <><Text label="Adres" span={2} value={c.url} onChange={url => set({ url })} hint={c.type !== 'odata' ? undefined : c.ships ? <>S/4HANA standart servisi: {(['giden', 'gelen'] as const).map((k, i) => <span key={k}>{!!i && ', '}<button type="button" className="linkish" onClick={() => set({ url: host() + S4_SHIP[k], ...(/^(SAP sevkiyatlar|SAP (giden|gelen) teslimatlar)?$/.test(c.name) && { name: `SAP ${k} teslimatlar` }) })}>{k} teslimatların adresini yaz</button></span>)}</> : c.master && S4_PATH[c.master] ? <button type="button" className="linkish" onClick={() => set({ url: host() + S4_PATH[c.master!] })}>S/4HANA standart servis adresini yaz</button> : undefined}
        placeholder={c.type === 'odata' ? 'https://s4.sirket.local/sap/opu/odata/sap/SERVIS/TuketimSet' : 'https://api.ornek.com/v1/meters'} />
        <Text label="Kayıt yolu" span={2} value={c.rowPath ?? ''} onChange={rowPath => set({ rowPath })} placeholder="d.results" hint="Yanıttaki kayıt dizisinin yeri. Boş bırakırsanız program kendisi bulur." /></>}
      {c.type !== 'webhook' ? <><Select label="Kimlik doğrulama" value={c.auth} onChange={a => set({ auth: a as Connection['auth'] })} options={[{ value: 'none', label: 'Yok' }, { value: 'basic', label: 'Kullanıcı adı ve parola' }, { value: 'bearer', label: 'Bearer anahtarı' }]} />
        {c.auth === 'basic' && <Text label="Kullanıcı adı" value={c.username ?? ''} onChange={username => set({ username })} />}
        {c.auth !== 'none' && <Text label={c.auth === 'basic' ? 'Parola' : 'Anahtar'} type="password" value={secret} onChange={setSecret} placeholder={has ? 'Kayıtlı, değiştirmek için yazın' : ''} hint="Şifreli saklanır, veri dosyasına ve yedeklere yazılmaz." />}</>
        : <p className="muted" style={{ gridColumn: 'span 2' }}>Kaydettikten sonra adres listede görünür. Karşı sistem veriyi bu adrese gönderir, siz de gelen kutusundan inceleyip aktarırsınız.</p>}
    </div>
    {c.type !== 'webhook' && <><h3>Otomatik çekme</h3><div className="form">
      <Select label="Sıklık" value={sch?.every ?? ''} onChange={v => v ? setSch({ every: v as Schedule['every'], day: 1 }) : set({ schedule: undefined })} options={EVERY} />
      {sch && sch.every !== 'saat' ? <Text label="Saat" type="time" value={sch.at} onChange={at => at && setSch({ at })} /> : <span />}
      {sch?.every === 'hafta' && <Select label="Gün" value={String(sch.day)} onChange={d => setSch({ day: +d })} options={DAYS.map((label, i) => ({ value: String(i + 1), label }))} />}
      {sch?.every === 'ay' && <Select label="Ayın günü" value={String(sch.day)} onChange={d => setSch({ day: +d })} options={Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />}
      {sch && !c.master && <Select label="Geriye dönük aralık" value={String(sch.months)} onChange={v => setSch({ months: +v })} options={[1, 2, 3, 6, 12].map(n => ({ value: String(n), label: `Son ${n} ay` }))} hint="Geç düzeltilen kayıtlar da yakalanır" />}
    </div>
      {sch && <>{!c.master && !c.ships && <label className="check"><input type="checkbox" checked={sch.current} onChange={e => setSch({ current: e.target.checked })} />Bitmemiş ayı da al. Değer her çekmede güncellenir.</label>}
        <label className="check"><input type="checkbox" checked={sch.approve} onChange={e => setSch({ approve: e.target.checked })} />Her değişiklik önce onayımı beklesin</label>
        {c.master && <p className="muted">Eşlediğiniz alanlarda SAP'deki değer geçerlidir, burada değiştirseniz de sonraki çekmede SAP'deki değere döner. Kullanılan bir kaydın birimi, kütlesi ya da tesisi değişirse onayınız beklenir.</p>}
        {!c.master && !hasToken(c) && <Notes items={[{ level: 'uyari', text: 'Sorguda tarih aralığı yok. {baslangic} ve {bitis} yazarsanız program her çekmede doğru tarihleri doldurur. Örnek: {baslangic:yyyy-MM-dd}' }]} />}</>}</>}
    {!!value.log?.length && <details><summary>Çekme geçmişi</summary><table><tbody>{value.log.map((l, i) => <tr key={i}><td className="nowrap">{when(l.at)}</td><td>{l.auto ? 'Otomatik' : 'Elle'}</td><td className={l.level === 'hata' ? 'miss' : ''}>{l.text}</td></tr>)}</tbody></table></details>}
    {c.type !== 'webhook' && urlOk && <p className="calc"><small>Çağrılacak adres</small><code>{url}</code></p>}
  </Modal>
}
