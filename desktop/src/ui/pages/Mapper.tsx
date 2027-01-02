import { loc, shortDate } from '../../engine/bicim'
import { useMemo } from 'react'
import { applyParsed, detectDecimal, distinct, FIELDS, guessFields, parseRows, SKIP, suggestValues, type RawRow } from '../../engine/importer'
import { applySync, changes, planSync, rowLimitHit, type SyncStatus } from '../../engine/sync'
import type { Connection, DataSource, ImportTarget, Mapping } from '../../engine/types'
import { choose, exact, nf, periodLabel, uid, update, useApp, useFactors } from '../../store'
import { Button, LongTable, Notes, Panel, Segmented } from '../kit'
import { useSourceOptions } from './Activities'
import { Options } from '../kit'

export const TARGETS: { value: ImportTarget; label: string }[] = [{ value: 'faaliyet', label: 'Faaliyet verisi' }, { value: 'okuma', label: 'Sayaç okuması' }, { value: 'uretim', label: 'Üretim miktarı' }]

const SYNC: Record<SyncStatus, [string, string]> = {
  yeni: ['ok', 'Yeni'], guncel: ['ok', 'Güncellenecek'], supheli: ['tekrar', 'Büyük fark, güncellenecek'], silinecek: ['tekrar', 'Kaynakta yok, silinecek'],
  ayni: ['ok', 'Aynı'], cakisma: ['tekrar', 'Başka kaynaktan var, atlanacak'], erken: ['tekrar', 'İleri tarihli, atlanacak'],
}
const ORDER: SyncStatus[] = ['silinecek', 'supheli', 'cakisma', 'guncel', 'yeni', 'erken', 'ayni']

/** conn verilirse kayıtlar eklenmez, bağlantının önceki kayıtlarıyla eşitlenir. */
/** Kaynak sütunları → program alanları, kaynak değerler → faktör / tesis / ürün. */
export function Mapper({ rows, columns, mapping: m, setMapping, onDone, source, name, conn }: { rows: RawRow[]; columns: string[]; mapping: Mapping; setMapping: (m: Mapping) => void; onDone?: (rows: number) => void; source: DataSource; name: string; conn?: Connection }) {
  const s = useApp(), factors = useFactors(), options = useSourceOptions()
  const list = useMemo(() => [...factors.values()], [factors])
  const defs = FIELDS[m.target]
  const setField = (k: string, col: string) => {
    const fields = { ...m.fields }; if (col) fields[k] = col; else delete fields[k]
    const n = { ...m, fields }
    setMapping({ ...n, values: suggestValues(rows, n, s, list) })
  }
  const setTarget = (target: ImportTarget) => { const n = { ...m, target, fields: guessFields(columns, target) }; setMapping({ ...n, values: suggestValues(rows, n, s, list) }) }
  const setValue = (kind: 'factor' | 'site' | 'product' | 'partner', v: string, id: string) => setMapping({ ...m, values: { ...m.values, [kind]: { ...m.values[kind], [v]: id } } })
  const setFixed = (k: string, v: string) => setMapping({ ...m, fixed: { ...m.fixed, [k]: v } })

  const siteOpts = s.sites.map(x => ({ value: x.id, label: `${x.code} ${x.name}` })), prodOpts = s.products.map(p => ({ value: p.id, label: `${p.sku} ${p.name}` })), partnerOpts = s.partners.map(p => ({ value: p.id, label: `${p.code} ${p.name}` }))
  const pickers = ([['factor', options], ['site', siteOpts], ['product', prodOpts], ['partner', partnerOpts]] as const).filter(([k]) => defs.some(d => d.key === k))
  const qtyCol = m.fields.quantity
  const ambiguous = m.decimal === 'auto' && !!qtyCol && detectDecimal(rows.map(r => r[qtyCol])) === null
  const missing = defs.filter(d => d.required && !m.fields[d.key] && !m.fixed[d.key])
  const parsed = useMemo(() => missing.length ? [] : parseRows(rows, m, s, factors), [rows, m, s, factors, missing.length])
  const ok = parsed.filter(p => p.status === 'ok').length, dup = parsed.filter(p => p.status === 'tekrar').length, bad = parsed.filter(p => p.status === 'hata')
  // Hatalı satırlar üstte, kalanı dosyadaki sırasıyla
  const shown = useMemo(() => [...parsed.filter(p => p.status === 'hata'), ...parsed.filter(p => p.status !== 'hata')], [parsed])
  const totals = [...parsed.reduce((a, p) => { const x = p.production; if (!x) return a; const k = `${x.productId}|${x.year}`; return a.set(k, (a.get(k) ?? 0) + x.qty) }, new Map<string, number>())].slice(0, 3).map(([k, v]) => { const [id, y] = k.split('|'), p = s.products.find(x => x.id === id); return `${y} toplamı ${p?.name ?? ''}: ${exact(v)} ${p?.unit ?? ''}` })
  // Satın alınan malzemede hangi satırın tedarikçi belgesiyle hesaplandığı
  const own = parsed.filter(p => p.status === 'ok' && p.activity && factors.get(p.activity.factorId)?.supplier).length, avg = parsed.filter(p => p.status === 'ok' && p.activity?.partnerId != null && !factors.get(p.activity.factorId)?.supplier).length
  const reasons = [...bad.reduce((a, p) => a.set(p.message!, (a.get(p.message!) ?? 0) + 1), new Map<string, number>())].slice(0, 6)
  const sync = conn && m.target !== 'uretim'
  const items = useMemo(() => sync && !missing.length ? planSync(s, parsed, conn.id, m.target, new Date(), true).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.period.localeCompare(b.period)) : [], [sync, parsed, s, m.target, missing.length])
  const n = sync ? changes(items) : ok, limit = conn ? rowLimitHit(conn, rows.length) : null
  const count = (x: SyncStatus) => items.filter(i => i.status === x).length
  const importNow = () => {
    if (sync) { if (n) update(x => applySync(x, items, conn, m.target, uid), `${nf(n)} kayıt aktarıldı`, { src: name }); return onDone?.(n) }
    // Dosya aktarımında eşleme önce kaydedilir: sonraki bir kayıt "Geri al" bildirimini kapatırdı
    if (!conn) onDone?.(ok)
    update(x => applyParsed(x, parsed, name, source, m.target, uid), `${nf(ok)} satır aktarıldı`, { src: name })
    if (conn) onDone?.(ok)
  }
  return <>
    <Panel title="Sütunları eşleyin" sub={`${nf(rows.length)} satır, ${columns.length} sütun bulundu`} actions={source !== 'excel' && <Segmented label="Veri türü" value={m.target} onChange={setTarget} options={TARGETS} />}>
      <div className="maprows">{defs.map(d => <div key={d.key} className={d.required && !m.fields[d.key] && !m.fixed[d.key] ? 'todo' : ''}>
        <label htmlFor={`m-${d.key}`}>{d.label}{d.required && <abbr title="Zorunlu">*</abbr>}{d.hint && <small>{d.hint}</small>}</label>
        <select id={`m-${d.key}`} value={m.fields[d.key] ?? ''} onChange={e => setField(d.key, e.target.value)}><option value="">{d.required ? 'Sütun seçin' : 'Yok'}</option>{columns.map(c => <option key={c} value={c}>{c}</option>)}</select>
        {!m.fields[d.key] && (d.key === 'site' || d.key === 'factor' || d.key === 'product' || d.key === 'partner' && !!partnerOpts.length) ? <select aria-label={`${d.label}, tüm satırlar için`} value={m.fixed[d.key] ?? ''} onChange={e => choose(e.target.value, v => setFixed(d.key, v))}><option value="">ya da tüm satırlar için seçin</option><Options options={d.key === 'site' ? siteOpts : d.key === 'factor' ? options : d.key === 'partner' ? partnerOpts : prodOpts} /></select>
          : <span className="sample">{m.fields[d.key] && rows.slice(0, 3).map(r => r[m.fields[d.key]]).map(v => v instanceof Date ? v.toLocaleDateString(loc(), { dateStyle: shortDate() }) : String(v ?? '')).join(', ')}</span>}
      </div>)}
        <div className={ambiguous ? 'todo' : ''}><label htmlFor="m-dec">Ondalık ayracı</label>
          <select id="m-dec" value={m.decimal} onChange={e => setMapping({ ...m, decimal: e.target.value as Mapping['decimal'] })}><option value="auto">Otomatik algıla</option><option value=",">Virgül: 1.234,56</option><option value=".">Nokta: 1,234.56</option></select>
          <span className="sample">{ambiguous && 'Sayılar iki türlü de okunabiliyor. Lütfen seçin.'}</span></div>
      </div>
    </Panel>
    {pickers.map(([kind, opts]) => {
      const vals = distinct(rows, m.fields[kind])
      if (!vals.length) return null
      const of = m.values[kind] ?? {}, left = vals.filter(v => !of[v]).length
      return <Panel key={kind} title={{ factor: 'Enerji ve malzeme adlarını eşleyin', site: 'Tesisleri eşleyin', product: 'Ürünleri eşleyin', partner: 'Tedarikçileri eşleyin' }[kind]} sub={left ? `${left} değer eşlenmedi${kind === 'partner' ? ', bu satırlar ortalama faktörle hesaplanır' : ''}` : 'Tüm değerler eşlendi'}>
        <div className="maprows">{vals.slice(0, 200).map((v, i) => <div key={v} className={of[v] ? '' : 'todo'}><label htmlFor={`v-${kind}-${i}`}>{v}</label>
          <select id={`v-${kind}-${i}`} value={of[v] ?? ''} onChange={e => choose(e.target.value, id => setValue(kind, v, id), { query: v })}><option value="">Seçin</option><option value={SKIP}>Bu değeri aktarma</option><Options options={opts} /></select>
          <span className="sample">{nf(rows.filter(r => String(r[m.fields[kind]] ?? '').trim() === v).length)} satır</span></div>)}</div>
      </Panel>
    })}
    <Panel title="Önizleme" sub={missing.length ? `Eksik alan: ${missing.map(d => d.label).join(', ')}` : sync ? [`${nf(count('yeni'))} yeni`, `${nf(count('guncel') + count('supheli'))} güncellenecek`, `${nf(count('ayni'))} aynı`, ...(count('silinecek') ? [`${nf(count('silinecek'))} silinecek`] : []), ...(count('cakisma') ? [`${nf(count('cakisma'))} çakışma`] : []), `${nf(bad.length)} hatalı satır`].join(', ') + '. Aynı ayın satırları toplanır.' : `${nf(ok)} satır hazır, ${nf(dup)} atlanacak, ${nf(bad.length)} hatalı${totals.length ? `. ${totals.join(', ')}` : ''}`}
      actions={sync ? <Button kind="primary" disabled={!!missing.length || ambiguous} onClick={importNow}>{n ? `${nf(n)} kaydı aktar` : 'Eşlemeyi kaydet'}</Button> : <Button kind="primary" disabled={!ok || ambiguous} onClick={importNow}>{ok ? `${nf(ok)} satırı aktar` : 'Aktar'}</Button>}>
      <Notes items={[...(limit ? [{ level: 'uyari' as const, text: `Yanıt ${nf(limit)} satırlık sınıra dayandı, eksik olabilir. Bağlantının parametrelerine daha büyük bir RowCount ekleyin.` }] : []),
        ...(conn && m.target === 'uretim' ? [{ level: 'uyari' as const, text: 'Buradaki toplam, ürünün o yılki üretim miktarının yerine geçer. Sorgu yılın bütün aylarını döndürmeli.' }] : []),
        ...(own || avg ? [{ level: 'bilgi' as const, text: `Satın alınan malzemede ${nf(own)} satır tedarikçi verisiyle, ${nf(avg)} satır ortalama faktörle hesaplanacak.` }] : []),
        ...reasons.map(([t, n]) => ({ level: 'hata' as const, text: `${t} (${nf(n)} satır)` }))]} />
      {sync && !!items.length && <LongTable label="Önizleme" rows={items} head={<><th>Durum</th><th>Dönem</th><th>Kayıt</th><th className="r">Şu anki</th><th className="r">Gelen</th><th>Birim</th></>} row={(i, k) => {
        const f = i.activity && factors.get(i.activity.factorId), y = i.reading && s.meters.find(x => x.tag === i.reading!.tag)
        return <tr key={k}><td><span className={`state ${SYNC[i.status][0]}`}>{SYNC[i.status][1]}</span></td><td>{periodLabel(i.period)}{i.partial && <small>Ay bitmedi</small>}</td>
          <td>{i.reading ? <>{i.reading.tag}<small>{y?.name ?? 'Ana veride kayıtlı değil'}</small></> : `${f?.name ?? 'Silinmiş faktör'}, ${s.sites.find(x => x.id === i.activity!.siteId)?.name ?? ''}`}</td><td className="r">{i.old == null ? '' : exact(i.old)}</td><td className="r">{i.status === 'silinecek' ? '' : exact(i.value)}</td><td>{f?.unit ?? y?.unit ?? ''}</td></tr>
      }} />}
      {!sync && !!parsed.length && <LongTable key={m.target} label="Önizleme" rows={shown} head={<><th>Satır</th><th>Durum</th><th>Dönem</th><th>Kayıt</th><th className="r">Miktar</th><th>Birim</th></>} row={p => {
          const f = p.activity && factors.get(p.activity.factorId), y = p.reading && s.meters.find(x => x.tag === p.reading!.tag)
          return <tr key={p.row}><td>{p.row}</td><td><span className={`state ${p.status}`}>{{ ok: 'Hazır', hata: 'Hatalı', tekrar: 'Atlanacak' }[p.status]}</span></td>
            <td>{p.activity ? periodLabel(p.activity.period) : p.reading ? periodLabel(p.reading.period) : p.production ? p.production.period ? periodLabel(p.production.period) : p.production.year : ''}</td>
            <td>{f ? `${f.name}, ${s.sites.find(x => x.id === p.activity!.siteId)?.name}` : p.reading ? p.reading.tag : p.production ? s.products.find(x => x.id === p.production!.productId)?.name : p.message}</td>
            <td className="r">{p.activity ? exact(p.activity.quantity) : p.reading ? exact(p.reading.value) : p.production ? exact(p.production.qty) : ''}</td><td>{f?.unit ?? y?.unit ?? s.products.find(x => x.id === p.production?.productId)?.unit ?? ''}</td></tr>
        }} />}
    </Panel>
  </>
}
