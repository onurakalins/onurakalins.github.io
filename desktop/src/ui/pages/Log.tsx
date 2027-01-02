import { loc, shortDate } from '../../engine/bicim'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, FileSpreadsheet, RefreshCw } from 'lucide-react'
import { fold } from '../../engine/importer'
import { exportSheets } from '../../excel'
import { getState, native, nf, run, sealLog, useApp, useAuth, useDataCopy, type LogRow } from '../../store'
import { Button, Empty, Notes, Page, Panel, Segmented, Select, Text } from '../kit'

const STEP = 100, SHOWN = 3
const ACCOUNT = ['Kullanıcı hesabı', 'Hesap ayarları'], VIEWS = [{ value: 'hepsi', label: 'Hepsi' }, { value: 'veri', label: 'Veri' }, { value: 'hesap', label: 'Hesaplar' }] as const
type View = typeof VIEWS[number]['value']
const when = (t: string) => new Date(t).toLocaleString(loc(), { dateStyle: shortDate(), timeStyle: 'medium' })
const day = (t: string) => new Date(t).toLocaleDateString('sv-SE')
const Change = ({ c: [f, a, b] }: { c: LogRow['ch'][number] }) => <li><span className="muted">{f}:</span> {a && <span className={b ? 'was' : ''}>{a}</span>}{a && b && <ArrowRight size={13} aria-label="yeni değer" />}{b && <span>{b}</span>}{a && !b && <span className="muted"> (silindi)</span>}</li>

export function LogPage() {
  const admin = useAuth()?.user?.role === 'yonetici', [view, setView] = useState<View>('hepsi')
  const s = useApp(), live = !!useDataCopy()?.on && !!s.sirket, [all, setAll] = useState(false), [data, setData] = useState<{ rows: LogRow[]; problems: string[]; seal: string; hidden: number } | null>(null), [from, setFrom] = useState(''), [to, setTo] = useState(''), [who, setWho] = useState(''), [q, setQ] = useState(''), [max, setMax] = useState(STEP)
  const load = useCallback(() => {
    if (!native) return
    // Bütün bilgisayarların satırları Supabase'den, yalnızca bu bilgisayarınki dosyadan okunur
    if (all && live) return run(sealLog().then(() => native!.dataLog(s.sirket!)).then(() => native!.dataLogList(s.sirket!)).then(r => setData({ problems: [], seal: '', hidden: 0, rows: r.map(x => ({ n: x.sira, t: x.zaman, u: x.kullanici ?? '', a: x.ad_soyad ?? '', op: x.islem, kind: x.kayit_turu, rec: x.kayit, ch: x.degisiklikler ?? [], src: x.kaynak ?? undefined, h: x.ozet })) })))
    run(sealLog().then(() => native!.logList()).then(r => setData({ ...r, rows: r.rows.reverse() })))
  }, [all, live, s.sirket])
  useEffect(load, [load])
  const users = useMemo(() => [...new Map((data?.rows ?? []).map(r => [r.u, r.u ? `${r.a} (${r.u})` : 'Program'])).entries()].map(([value, label]) => ({ value: value || '-', label })), [data])
  const rows = useMemo(() => { const f = fold(q.trim()); return (data?.rows ?? []).filter(r => (view === 'hepsi' || ACCOUNT.includes(r.kind) === (view === 'hesap')) && (!from || day(r.t) >= from) && (!to || day(r.t) <= to) && (!who || (r.u || '-') === who) && (!f || fold(`${r.op} ${r.kind} ${r.rec} ${r.src ?? ''}`).includes(f))) }, [data, view, from, to, who, q])
  const filter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setMax(STEP) }
  const save = async () => {
    const filters = [view !== 'hepsi' && `Görünüm ${VIEWS.find(v => v.value === view)!.label}`, from && `Başlangıç ${from}`, to && `Bitiş ${to}`, who && `Kullanıcı ${users.find(u => u.value === who)?.label}`, q && `Kayıt "${q}"`].filter(Boolean).join(', ')
    await exportSheets(`islem-gunlugu-${day(new Date().toISOString())}.xlsx`, [
      { name: 'İşlem günlüğü', head: ['Sıra', 'Zaman', 'Kullanıcı adı', 'Ad soyad', 'İşlem', 'Kayıt türü', 'Kayıt', 'Alan', 'Eski', 'Yeni', 'Kaynak', 'Satır özeti'], rows: [...rows].reverse().flatMap(r => (r.ch.length ? r.ch : [['', '', ''] as const]).map(c => [r.n, when(r.t), r.u, r.a, r.op, r.kind, r.rec, c[0], c[1], c[2], r.src ?? '', r.h])) },
      { name: 'Denetim', head: ['Bilgi', 'Değer'], rows: [['Kuruluş', getState().company.name], ['Oluşturma', when(new Date().toISOString())], ['Filtre', filters || 'Yok'], ['Bu dosyadaki satır', rows.length], ['Günlükteki satır', data!.rows.length + data!.hidden], ...(data!.hidden ? [['Gösterilmeyen hesap işlemi', data!.hidden]] : []), ['İlk kayıt', data!.rows.length ? when(data!.rows.at(-1)!.t) : ''], ['Denetim', data!.problems.length ? data!.problems.join(' ') : 'Değiştirilmiş ya da silinmiş satır bulunmadı'], ['Son satırın özeti', data!.seal]] },
    ])
    load()
  }
  return <Page title="İşlem günlüğü" sub={`${all && live ? 'Şirketi kullanan bütün bilgisayarlarda' : 'Bu bilgisayarda'} kimin, ne zaman, neyi değiştirdiğini gösterir. Satırlar programdan değiştirilemez ve silinemez.`} actions={native && <>{live && <Segmented label="Kaynak" value={all ? 'hepsi' : 'bu'} onChange={v => { setData(null); setAll(v === 'hepsi') }} options={[{ value: 'bu', label: 'Bu bilgisayar' }, { value: 'hepsi', label: "Tümü, Supabase'den" }]} />}<Button icon={<RefreshCw size={15} />} onClick={load}>Yenile</Button><Button kind="primary" icon={<FileSpreadsheet size={16} />} disabled={!rows.length} onClick={() => run(save())}>Excel'e aktar</Button></>}>
    {!native ? <Panel><p className="muted">Tarayıcı önizlemesindesiniz. İşlem günlüğü masaüstü programında tutulur.</p></Panel> : data && <>
      {!!data.problems.length && <div role="alert"><Notes items={[{ level: 'hata', text: 'Günlük dosyası programın dışında değiştirilmiş.' }, ...data.problems.slice(0, 10).map(text => ({ level: 'hata' as const, text })), ...(data.problems.length > 10 ? [{ level: 'hata' as const, text: `${nf(data.problems.length - 10)} sorun daha var.` }] : [])]} /></div>}
      <Panel>
        <div className="form four"><Text label="Başlangıç" type="date" value={from} onChange={filter(setFrom)} /><Text label="Bitiş" type="date" value={to} onChange={filter(setTo)} /><Select label="Kullanıcı" value={who} onChange={filter(setWho)} options={users} empty="Hepsi" /><Text label="Kayıtta ara" value={q} onChange={filter(setQ)} placeholder="Tesis, faktör, dosya adı" /></div>
        <div className="muted logsum">{nf(rows.length)} satır{rows.length !== data.rows.length && `, toplam ${nf(data.rows.length)}`}{!data.problems.length && !(all && live) && <span className="state ok">Eksik ya da değiştirilmiş satır yok</span>}{!!data.hidden && <span>Hesap işlemlerini yalnızca yöneticiler görür.</span>}<span className="grow" />{admin && <Segmented label="Görünüm" value={view} onChange={filter(setView)} options={[...VIEWS]} />}</div>
        {!rows.length ? <Empty title="Bu filtreye uyan satır yok" /> : <table className="log"><thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Kayıt</th><th>Eski → yeni</th></tr></thead><tbody>{rows.slice(0, max).map(r => <tr key={r.h}>
          <td>{when(r.t)}</td><td>{r.a}{r.u && r.u !== r.a && <small>{r.u}</small>}</td><td>{r.op}{r.src && <small>{r.src}</small>}</td><td>{r.rec}{r.kind !== r.rec && <small>{r.kind}</small>}</td>
          <td><ul>{r.ch.slice(0, SHOWN).map((c, i) => <Change key={i} c={c} />)}</ul>{r.ch.length > SHOWN && <details><summary>{nf(r.ch.length - SHOWN)} alan daha</summary><ul>{r.ch.slice(SHOWN).map((c, i) => <Change key={i} c={c} />)}</ul></details>}</td></tr>)}</tbody></table>}
        {rows.length > max && <div className="actions"><Button onClick={() => setMax(max + STEP)}>{nf(Math.min(STEP, rows.length - max))} satır daha göster</Button></div>}
      </Panel></>}
  </Page>
}
