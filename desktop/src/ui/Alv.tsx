import { both } from '../dil'
import { parseTyped } from '../engine/bicim'
import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { fold } from '../engine/importer'
import { exportTable } from '../excel'
import { exact, nf, run } from '../store'
import { Button } from './kit'

export interface Col<T> {
  key: string; label: string
  /** Sıralama, süzme ve Excel için ham değer */
  get: (r: T) => string | number | null | undefined
  /** Ekranda ve ara toplam başlığında görünen metin; verilmezse ham değer */
  show?: (r: T) => string
  cell?: (r: T) => ReactNode
  num?: boolean
  /** Toplam satırında toplanır; işlev verilirse onunla bulunur (ortalama tüketim gibi) */
  sum?: true | ((list: T[]) => number | null)
  /** Ara toplam alınabilir ve süzgeci listeden seçilir */
  group?: boolean
  tip?: string
}
export type Light = 'ok' | 'uyari' | 'hata'
export interface Status { light: Light; text: string }
const LIGHT: Record<Light, string> = { ok: 'Tamam', uyari: 'Kontrol edin', hata: 'Eksik' }, STEP = 200

/** SAP ALV gibi liste: her sütunda süzme ve sıralama, ara toplam, renkli durum, Excel çıktısı */
export function Alv<T extends { key: string }>({ label, rows, cols, status, file, onFix, empty, tools }: { label: string; rows: T[]; cols: Col<T>[]; status: (r: T) => Status; file: string; /** Durumu tamam olmayan satırın düzeltmesi */ onFix?: (r: T) => void; empty: ReactNode; tools?: ReactNode }) {
  const [want, setWant] = useState<Record<string, string>>({}), [sort, setSort] = useState<{ key: string; down: boolean } | null>(null), [by, setBy] = useState(''), [light, setLight] = useState(''), [n, setN] = useState(STEP), [closed, setClosed] = useState<Set<string>>(new Set())
  const text = (c: Col<T>, r: T) => { if (c.show) return c.show(r); const v = c.get(r); return v == null ? '' : typeof v === 'number' ? exact(v) : v }
  const groups = cols.filter(c => c.group), picks = useMemo(() => Object.fromEntries(groups.map(c => [c.key, [...new Map(rows.map(r => [text(c, r), c.get(r)])).entries()].filter(([t]) => t).sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'tr')).map(([t]) => t)])), [rows, cols])
  const list = useMemo(() => {
    const tests = cols.filter(c => want[c.key]?.trim()).map(c => { const q = want[c.key].trim(), m = c.num ? q.match(/^([<>]=?|=)\s*([\d.,]+)$/) : null
      if (m) { const v = parseTyped(m[2]) ?? NaN; return (r: T) => { const x = c.get(r); return typeof x === 'number' && (m[1] === '>' ? x > v : m[1] === '<' ? x < v : m[1] === '>=' ? x >= v : m[1] === '<=' ? x <= v : Math.abs(x - v) < .005) } }
      return c.group ? (r: T) => text(c, r) === q : (r: T) => fold(both(text(c, r))).includes(fold(q)) })
    const out = rows.filter(r => (!light || (light === 'sorun' ? status(r).light !== 'ok' : status(r).light === light)) && tests.every(t => t(r))), c = sort && cols.find(x => x.key === sort.key)
    if (!c) return out
    const d = sort!.down ? -1 : 1
    return [...out].sort((a, b) => { const x = c.get(a), y = c.get(b); return x == null || x === '' ? 1 : y == null || y === '' ? -1 : d * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'tr', { numeric: true })) })
  }, [rows, cols, want, sort, light])
  const total = (c: Col<T>, l: T[]) => c.sum === true ? l.reduce((a, r) => a + (Number(c.get(r)) || 0), 0) : c.sum ? c.sum(l) : null, sums = (l: T[]) => cols.map(c => { const v = total(c, l); return v == null ? '' : exact(v) })
  const g = groups.find(c => c.key === by), parts = useMemo(() => { if (!g) return null; const m = new Map<string, { title: string; at: string; list: T[] }>(); for (const r of list) { const title = text(g, r) || 'Belirtilmemiş', p = m.get(title); if (p) p.list.push(r); else m.set(title, { title, at: String(g.get(r) ?? '~'), list: [r] }) } return sort?.key === g.key && sort.down ? [...m.values()] : [...m.values()].sort((a, b) => a.at.localeCompare(b.at, 'tr', { numeric: true })) }, [list, g, sort])
  const press = (key: string) => setSort(s => s?.key !== key ? { key, down: false } : s.down ? null : { key, down: true }), filtered = !!light || Object.values(want).some(v => v.trim()), bad = useMemo(() => rows.filter(r => status(r).light === 'hata').length, [rows, status])
  const line = (r: T) => { const s = status(r); return <tr key={r.key} className={s.light}><td className="lamp">{s.light !== 'ok' && onFix ? <button type="button" title={`${s.text}. Düzeltmek için basın.`} onClick={() => onFix(r)}><i className={s.light} /><span>{s.text}</span></button> : <span title={s.text}><i className={s.light} /><span className="sr">{s.text}</span></span>}</td>{cols.map(c => <td key={c.key} className={c.num ? 'r' : ''}>{c.cell ? c.cell(r) : text(c, r)}</td>)}</tr> }
  const exp = () => run(exportTable(file, label, ['Durum', ...cols.map(c => c.label)], list.map(r => [status(r).text, ...cols.map(c => c.num ? c.get(r) ?? '' : text(c, r))])))
  let left = n
  return <section className="panel alv">
    <header><div className="filters">
      <label>Ara toplam<select value={by} onChange={e => { setBy(e.target.value); setClosed(new Set()) }}><option value="">Yok</option>{groups.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
      <label>Durum<select value={light} onChange={e => { setLight(e.target.value); setN(STEP) }}><option value="">Hepsi</option>{(Object.keys(LIGHT) as Light[]).map(k => <option key={k} value={k}>{LIGHT[k]}</option>)}</select></label>
      {!!bad && light !== 'hata' && <Button onClick={() => setLight('hata')}>Eksik {nf(bad)} satırı göster</Button>}
      {(filtered || sort) && <Button kind="ghost" onClick={() => { setWant({}); setLight(''); setSort(null) }}>Süzgeçleri temizle</Button>}</div>
      <div className="actions">{tools}<Button disabled={!list.length} onClick={exp}>Excel'e aktar</Button></div></header>
    {!rows.length ? empty : <><div className="scroll long" tabIndex={0} role="region" aria-label={label}><table className="hover"><thead>
      <tr><th aria-label="Durum" />{cols.map(c => <th key={c.key} className={c.num ? 'r' : ''} title={c.tip} aria-sort={sort?.key === c.key ? sort.down ? 'descending' : 'ascending' : undefined}><button type="button" onClick={() => press(c.key)}>{c.label}{sort?.key === c.key && (sort.down ? <ArrowDown size={13} aria-hidden /> : <ArrowUp size={13} aria-hidden />)}</button></th>)}</tr>
      <tr className="sieve"><td />{cols.map(c => <td key={c.key}>{c.group ? <select aria-label={`${c.label} süz`} value={want[c.key] ?? ''} onChange={e => { setWant({ ...want, [c.key]: e.target.value }); setN(STEP) }}><option value="">Hepsi</option>{picks[c.key].map(x => <option key={x} value={x}>{x}</option>)}</select>
        : <input aria-label={`${c.label} süz`} placeholder={c.num ? '> 100' : 'Süz'} value={want[c.key] ?? ''} onChange={e => { setWant({ ...want, [c.key]: e.target.value }); setN(STEP) }} />}</td>)}</tr></thead>
      <tbody>{parts ? parts.map(p => { const shut = closed.has(p.title), part = shut ? [] : p.list.slice(0, Math.max(0, left)); left -= part.length; return [
        <tr key={`g-${p.title}`} className="sub"><td /><td><button type="button" className="linkish" aria-expanded={!shut} onClick={() => setClosed(o => { const x = new Set(o); if (shut) x.delete(p.title); else x.add(p.title); return x })}>{shut ? '+' : '−'} {p.title}</button><small>{nf(p.list.length)} satır</small></td>{sums(p.list).slice(1).map((v, i) => <td key={i} className="r">{v}</td>)}</tr>, ...part.map(line)] }) : list.slice(0, n).map(line)}</tbody>
      <tfoot><tr><td /><td>Toplam<small>{nf(list.length)} satır</small></td>{sums(list).slice(1).map((v, i) => <td key={i} className="r">{v}</td>)}</tr></tfoot></table></div>
      <p className="muted rowcount">{!list.length ? 'Süzgece uyan satır yok.' : list.length > n ? <>{`${nf(list.length)} satırdan ilk ${nf(n)} satır listede. Toplamlar hepsini içerir. `}<button type="button" className="linkish" onClick={() => setN(n + STEP)}>{`Sonraki ${nf(Math.min(STEP, list.length - n))} satırı göster`}</button></> : `${nf(list.length)} satırın tamamı listede.`}</p></>}
  </section>
}
