import { useCallback, useEffect, useState } from 'react'
import { Copy, Plus, RefreshCw } from 'lucide-react'
import { emptyMapping, guessFields, parsePayload, suggestValues, type RawRow } from '../../engine/importer'
import type { Connection, Mapping } from '../../engine/types'
import { factorMap, getState, native, nf, run, toast, uid, update, useApp, type Inbox, type ServerInfo } from '../../store'
import { Button, Empty, Modal, Notes, Page, Panel, Select, Text } from '../kit'
import { Mapper } from './Mapper'

const TYPES: { value: Connection['type']; label: string }[] = [
  { value: 'mii', label: 'SAP MII (Illuminator sorgusu)' }, { value: 'odata', label: 'SAP OData servisi' }, { value: 'rest', label: 'REST API (JSON ya da XML)' }, { value: 'webhook', label: 'Dışarıdan gönderim (karşı sistem buraya yollar)' },
]
/** SAP MII sorgu şablonunu Illuminator adresine çevirir. */
export function buildUrl(c: Connection): string {
  if (c.type !== 'mii') {
    if (c.type === 'odata' && c.url && !/[?&](\$|%24)format=/.test(c.url)) return c.url + (c.url.includes('?') ? '&' : '?') + '$format=json'
    return c.url
  }
  const u = new URL('/XMII/Illuminator', c.url)
  u.searchParams.set('QueryTemplate', c.queryTemplate ?? '')
  u.searchParams.set('Content-Type', 'text/xml')
  for (const line of (c.params ?? '').split('\n')) { const i = line.indexOf('='); if (i > 0) u.searchParams.set(line.slice(0, i).trim(), line.slice(i + 1).trim()) }
  return u.href
}
interface Staged { conn: Connection; rows: RawRow[]; columns: string[]; inboxId?: string }

export function Connections() {
  const s = useApp()
  const [edit, setEdit] = useState<Connection | null>(null), [busy, setBusy] = useState(''), [staged, setStaged] = useState<Staged | null>(null), [m, setM] = useState<Mapping | null>(null)
  const [server, setServer] = useState<ServerInfo | null>(null), [inbox, setInbox] = useState<Inbox[]>([])
  const refresh = useCallback(() => { if (native) run(native.inboxList().then(setInbox)) }, [])
  useEffect(() => { if (!native) return; run(native.serverInfo().then(setServer)); refresh(); return native.onInbox(refresh) }, [refresh])

  const stage = (conn: Connection, text: string, inboxId?: string) => {
    const rows = parsePayload(text, conn.rowPath)
    if (!rows.length) throw new Error('Yanıtta kayıt bulunamadı. Kayıt yolunu ya da sorguyu kontrol edin.')
    const columns = [...new Set(rows.slice(0, 200).flatMap(r => Object.keys(r)))], st = getState()
    const base = conn.mapping ?? { ...emptyMapping(columns.some(c => /tag|sayac|meter/i.test(c)) ? 'okuma' : 'faaliyet') }
    const mm = conn.mapping ? base : { ...base, fields: guessFields(columns, base.target) }
    setM({ ...mm, values: suggestValues(rows, mm, st, [...factorMap(st).values()]) })
    setStaged({ conn, rows, columns, inboxId })
  }
  const mark = (id: string, lastStatus: string) => update(x => ({ ...x, connections: x.connections.map(c => c.id === id ? { ...c, lastRun: new Date().toISOString(), lastStatus } : c) }))
  const fetchNow = async (c: Connection) => {
    if (!native) throw new Error('Sistem bağlantıları masaüstü sürümünde çalışır.')
    setBusy(c.id)
    try {
      const r = await native.pull({ id: c.id, url: buildUrl(c), auth: c.auth, username: c.username })
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? `Sunucu erişimi reddetti (${r.status}). Kullanıcı adı, parola ve yetkileri kontrol edin.` : `Sunucu ${r.status} hatası döndürdü.`)
      stage(c, r.text); mark(c.id, 'Başarılı')
    } catch (e) { mark(c.id, (e as Error).message); throw e } finally { setBusy('') }
  }
  const finish = () => {
    if (staged && m) update(x => ({ ...x, connections: x.connections.map(c => c.id === staged.conn.id ? { ...c, mapping: m } : c) }))
    if (staged?.inboxId) run(native!.inboxRemove(staged.inboxId).then(refresh))
    setStaged(null)
  }
  if (staged && m) return <Page title={staged.conn.name} sub="Gelen veriyi eşleyin. Eşleme bu bağlantı için saklanır." actions={<Button onClick={() => setStaged(null)}>Vazgeç</Button>}>
    <Mapper rows={staged.rows} columns={staged.columns} mapping={m} setMapping={setM} source="api" name={staged.conn.name} onDone={finish} /></Page>

  const copy = (t: string) => run(navigator.clipboard.writeText(t).then(() => toast('Kopyalandı')))
  return <Page title="Sistem bağlantıları" sub="SAP MII, S/4HANA ya da başka bir sistemden tüketim, sayaç ve üretim verisi alın."
    actions={<Button kind="primary" icon={<Plus size={16} />} onClick={() => setEdit({ id: '', name: '', type: 'mii', url: '', auth: 'basic', username: '', queryTemplate: '', params: '' })}>Bağlantı ekle</Button>}>
    {!native && <Notes items={[{ level: 'uyari', text: 'Tarayıcı önizlemesindesiniz. Bağlantılar yalnızca masaüstü sürümünde çalışır.' }]} />}
    {!!inbox.length && <Panel title="Gelen veriler" sub="Karşı sistemin gönderdiği, henüz aktarılmamış paketler"><table><tbody>{inbox.map(i => { const c = s.connections.find(x => x.id === i.connectionId); return <tr key={i.id}><td>{new Date(i.at).toLocaleString('tr-TR')}</td><td>{c?.name ?? 'Silinmiş bağlantı'}</td><td className="r">{nf(i.text.length / 1024, 1)} KB</td>
      <td className="r">{c && <Button kind="primary" onClick={() => { try { stage(c, i.text, i.id) } catch (e) { toast((e as Error).message, 'hata') } }}>İncele ve aktar</Button>} <Button onClick={() => run(native!.inboxRemove(i.id).then(refresh))}>Sil</Button></td></tr> })}</tbody></table></Panel>}
    <Panel>{!s.connections.length ? <Empty title="Bağlantı yok">İlk bağlantıyı ekleyin. Parolalar bu bilgisayarın anahtarlığında şifreli saklanır.</Empty> :
      <table><thead><tr><th>Bağlantı</th><th>Tür</th><th>Son çalışma</th><th /></tr></thead><tbody>{s.connections.map(c => <tr key={c.id}>
        <td><button type="button" className="linkish" onClick={() => setEdit(c)}>{c.name}</button><small>{c.type === 'webhook' ? `/api/v1/ingest/${c.id}` : c.url}</small></td><td>{TYPES.find(t => t.value === c.type)!.label}</td>
        <td>{c.lastRun ? <>{new Date(c.lastRun).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}<small>{c.lastStatus}</small></> : 'Henüz çalışmadı'}</td>
        <td className="r">{c.type !== 'webhook' && <Button icon={<RefreshCw size={15} className={busy === c.id ? 'spin' : ''} />} disabled={!!busy} onClick={() => run(fetchNow(c))}>{busy === c.id ? 'Çekiliyor' : 'Veriyi çek'}</Button>}</td></tr>)}</tbody></table>}</Panel>
    {server && <Panel title="Veri alma ucu" sub="MII, PI/PO ya da başka bir sistem bu adrese JSON veya XML gönderebilir. Program açıkken çalışır."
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
  const save = async () => {
    const id = c.id || uid()
    // Adres değiştiyse eski sunucunun parolası yeni sunucuya gitmesin
    let moved = false
    try { moved = !!value.id && !!value.url && new URL(value.url).origin !== new URL(c.url).origin } catch { moved = !!value.id && c.type !== 'webhook' }
    if (native && (secret || moved)) { const r = await native.setSecret(id, secret); if (secret && !r.persisted) toast('Bu bilgisayarda anahtarlık yok. Parola yalnızca program kapanana kadar tutulur.', 'hata'); if (moved && !secret) toast('Sunucu adresi değişti, parolayı yeniden girin.', 'hata') }
    update(x => ({ ...x, connections: c.id ? x.connections.map(o => o.id === id ? { ...o, ...c } : o) : [...x.connections, { ...c, id }] }))
    onClose()
  }
  const remove = () => { if (native) run(native.setSecret(c.id, '')); update(x => ({ ...x, connections: x.connections.filter(o => o.id !== c.id) }), 'Bağlantı silindi'); onClose() }
  return <Modal title={c.id ? 'Bağlantıyı düzenle' : 'Bağlantı ekle'} onClose={onClose} footer={<>{c.id && <Button kind="danger" onClick={remove}>Sil</Button>}<span className="grow" /><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!c.name.trim() || !urlOk} onClick={() => run(save())}>Kaydet</Button></>}>
    <div className="form">
      <Text label="Ad" value={c.name} onChange={name => set({ name })} /><Select label="Tür" value={c.type} onChange={t => set({ type: t as Connection['type'] })} options={TYPES} />
      {c.type === 'mii' && <><Text label="Sunucu adresi" span={2} value={c.url} onChange={url => set({ url })} placeholder="https://mii.sirket.local:50001" />
        <Text label="Sorgu şablonu (QueryTemplate)" span={2} value={c.queryTemplate ?? ''} onChange={queryTemplate => set({ queryTemplate })} placeholder="Proje/Klasor/SorguAdi" />
        <div className="field" style={{ gridColumn: 'span 2' }}><label htmlFor="prm">Parametreler, her satıra bir tane</label><textarea id="prm" rows={3} value={c.params} placeholder={'Param.1=1010\nStartDate=01/01/2026 00:00:00'} onChange={e => set({ params: e.target.value })} /></div></>}
      {(c.type === 'odata' || c.type === 'rest') && <><Text label="Adres" span={2} value={c.url} onChange={url => set({ url })} placeholder={c.type === 'odata' ? 'https://s4.sirket.local/sap/opu/odata/sap/SERVIS/TuketimSet' : 'https://api.ornek.com/v1/meters'} />
        <Text label="Kayıt yolu" span={2} value={c.rowPath ?? ''} onChange={rowPath => set({ rowPath })} placeholder="d.results" hint="Yanıttaki kayıt dizisinin yeri. Boş bırakırsanız program kendisi bulur." /></>}
      {c.type !== 'webhook' ? <><Select label="Kimlik doğrulama" value={c.auth} onChange={a => set({ auth: a as Connection['auth'] })} options={[{ value: 'none', label: 'Yok' }, { value: 'basic', label: 'Kullanıcı adı ve parola' }, { value: 'bearer', label: 'Bearer anahtarı' }]} />
        {c.auth === 'basic' && <Text label="Kullanıcı adı" value={c.username ?? ''} onChange={username => set({ username })} />}
        {c.auth !== 'none' && <Text label={c.auth === 'basic' ? 'Parola' : 'Anahtar'} type="password" value={secret} onChange={setSecret} placeholder={has ? 'Kayıtlı, değiştirmek için yazın' : ''} hint="Şifreli saklanır, veri dosyasına ve yedeklere yazılmaz." />}</>
        : <p className="muted" style={{ gridColumn: 'span 2' }}>Kaydettikten sonra adres listede görünür. Karşı sistem veriyi bu adrese gönderir, siz de gelen kutusundan inceleyip aktarırsınız.</p>}
    </div>
    {c.type !== 'webhook' && urlOk && <p className="calc"><small>Çağrılacak adres</small><code>{url}</code></p>}
  </Modal>
}
