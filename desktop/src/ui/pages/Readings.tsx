import { useMemo, useState } from 'react'
import { fold } from '../../engine/importer'
import { problem, saveRecord } from '../../engine/master'
import { checkMeters, guessMeters, meterYears, type MeterGuess } from '../../engine/okuma'
import { UNITS } from '../../engine/units'
import { exportTable } from '../../excel'
import { exact, nf, periodLabel, run, uid, update, useApp, useFactors } from '../../store'
import { Button, Empty, Modal, Panel } from '../kit'

const at = (sites: { id: string }[], id: string) => { const i = sites.findIndex(x => x.id === id); return i < 0 ? sites.length : i }

/** Ana veride olmayan sayaçları önerilen ad, tesis ve birimle tek seferde kaydeder. */
export function NameMeters({ onClose }: { onClose: () => void }) {
  const s = useApp(), factors = useFactors(), [list, setList] = useState<MeterGuess[]>(() => guessMeters(s, factors).sort((a, b) => at(s.sites, a.siteId) - at(s.sites, b.siteId) || a.tag.localeCompare(b.tag, 'tr', { numeric: true })))
  const set = (tag: string, p: Partial<MeterGuess>) => setList(l => l.map(g => g.tag === tag ? { ...g, ...p } : g)), full = (g: MeterGuess) => !!(g.name.trim() && g.siteId && g.unit), ready = list.filter(full), rest = list.length - ready.length
  const save = () => {
    update(x => ready.reduce((a, g) => { const r = { ...g, id: uid(), name: g.name.trim(), medium: g.medium.trim() }; return problem(a, 'sayac', r) ? a : saveRecord(a, 'sayac', r) }, x), `${nf(ready.length)} sayaç ana veriye eklendi`)
    onClose()
  }
  return <Modal wide title="Sayaçları adlandır" onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!ready.length} onClick={save}>{`${nf(ready.length)} sayacı kaydet`}</Button></>}>
    <p className="muted">Adlar etiketten ve ekipman listenizden, birimler faturadaki miktarla karşılaştırılarak önerildi. Yanlış olanı düzeltin, sonra kaydedin.{!!rest && ` ${nf(rest)} satırda ad, tesis ya da birim eksik, onlar kaydedilmez.`}</p>
    <table className="edit adlar"><thead><tr><th>Etiket</th><th>Ad</th><th>Tesis</th><th>Ölçülen</th><th>Birim</th></tr></thead><tbody>{list.map(g => <tr key={g.tag} className={full(g) ? '' : 'eksik'}>
      <td><b>{g.tag}</b></td><td><input aria-label={`${g.tag} adı`} value={g.name} onChange={e => set(g.tag, { name: e.target.value })} /></td>
      <td><select aria-label={`${g.tag} tesisi`} value={g.siteId} onChange={e => set(g.tag, { siteId: e.target.value })}><option value="">Seçin</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
      <td><input aria-label={`${g.tag} ölçülen`} value={g.medium} onChange={e => set(g.tag, { medium: e.target.value })} /></td>
      <td><select aria-label={`${g.tag} birimi`} value={g.unit} onChange={e => set(g.tag, { unit: e.target.value })}><option value="">Seçin</option>{UNITS.map(u => <option key={u} value={u}>{u}</option>)}</select></td></tr>)}</tbody></table></Modal>
}

type Col = 'name' | 'site' | 'medium' | 'total'
/** Çekilen sayaç okumaları ay ay ve faaliyet kayıtlarıyla karşılaştırması. */
export function Readings() {
  const s = useApp(), factors = useFactors(), year = s.company.year, [site, setSite] = useState(''), [medium, setMedium] = useState(''), [q, setQ] = useState(''), [sort, setSort] = useState<{ by: Col; down: boolean }>({ by: 'site', down: false }), [naming, setNaming] = useState(false)
  const real = useMemo(() => meterYears(s, year).sort((a, b) => at(s.sites, a.siteId) - at(s.sites, b.siteId)), [s.readings, s.meters, s.sites, year]), siteName = (id: string) => s.sites.find(x => x.id === id)?.name ?? ''
  // Kayıtlı olmayan sayaç da önerilen ad ve tesisle görünür, böylece filtreler kayıttan önce de çalışır
  const guess = useMemo(() => new Map(guessMeters(s, factors).map(g => [g.tag, g])), [s.readings, s.meters, s.assets, s.sites, s.activities, factors])
  const all = useMemo(() => real.map(r => { const g = r.known ? undefined : guess.get(r.tag); return g ? { ...r, ...g } : r }), [real, guess])
  const checks = useMemo(() => checkMeters(s, real, factors, year), [s.activities, real, factors, year]).filter(c => (!site || c.siteId === site) && (!medium || c.medium === medium))
  const text = (a: string, b: string) => a.localeCompare(b, 'tr', { numeric: true }), base = (a: typeof all[0], b: typeof all[0]) => at(s.sites, a.siteId) - at(s.sites, b.siteId) || text(a.medium, b.medium) || text(a.name || a.tag, b.name || b.tag)
  const by: Record<Col, typeof base> = { site: base, name: (a, b) => text(a.name || a.tag, b.name || b.tag), medium: (a, b) => text(a.medium, b.medium) || base(a, b), total: (a, b) => a.total - b.total }
  const rows = all.filter(r => (!site || (site === '-' ? !r.siteId : r.siteId === site)) && (!medium || r.medium === medium) && (!q || fold(`${r.tag} ${r.name} ${r.medium} ${siteName(r.siteId)}`).includes(fold(q)))).sort((a, b) => by[sort.by](a, b) * (sort.down ? -1 : 1))
  const months = Array.from({ length: 12 }, (_, i) => periodLabel(`${year}-${String(i + 1).padStart(2, '0')}`).slice(0, 3)), missing = all.filter(r => !r.known).length, count = (id: string) => all.filter(r => r.siteId === id).length
  const head = (key: Col, label: string, cls = '') => <th className={cls} aria-sort={sort.by === key ? sort.down ? 'descending' : 'ascending' : undefined}><button type="button" className="sort" onClick={() => setSort({ by: key, down: sort.by === key && !sort.down })}>{label}{sort.by === key ? sort.down ? ' ↓' : ' ↑' : ''}</button></th>
  if (!all.length) return <Panel><Empty title={`${year} yılında sayaç okuması yok`}>Okumalar Sistem bağlantılarından ya da Excel aktarımından gelir. Başka yılın okumaları için üstten raporlama yılını değiştirin.</Empty></Panel>
  return <>
    <div className="filters">
      <label>Ara<input value={q} onChange={e => setQ(e.target.value)} placeholder="Ad ya da etiket" /></label>
      <label>Tesis<select value={site} onChange={e => setSite(e.target.value)}><option value="">Hepsi ({nf(all.length)})</option>{s.sites.filter(x => count(x.id)).map(x => <option key={x.id} value={x.id}>{x.name} ({nf(count(x.id))})</option>)}{!!count('') && <option value="-">Tesisi belli değil ({nf(count(''))})</option>}</select></label>
      <label>Ölçülen<select value={medium} onChange={e => setMedium(e.target.value)}><option value="">Hepsi</option>{[...new Set(all.map(r => r.medium).filter(Boolean))].sort(text).map(m => <option key={m} value={m}>{m}</option>)}</select></label>
      {(q || site || medium) && <Button kind="ghost" onClick={() => { setQ(''); setSite(''); setMedium('') }}>Filtreleri temizle</Button>}
    </div>
    {!!missing && <Panel title={`${nf(missing)} sayaç ana veride kayıtlı değil`} sub="Aşağıda önerilen adlarla görünüyorlar. Kaydedince enerji akışında seçilebilir ve faturayla karşılaştırılırlar." actions={<Button kind="primary" onClick={() => setNaming(true)}>Adları gözden geçir ve kaydet</Button>}>{null}</Panel>}
    {!!checks.length && <Panel title="Faturayla karşılaştırma" sub="Aynı tesisteki sayaçların toplamı ile faaliyet kaydı. Yalnızca ikisi de olan aylar sayılır.">
      <table><thead><tr><th>Tesis</th><th>Kaynak</th><th className="r">Sayaç</th><th className="r">Ölçülen</th><th className="r">Faaliyet kaydı</th><th>Birim</th><th className="r">Ölçülen oran</th><th>Sonuç</th></tr></thead>
        <tbody>{checks.map(c => { const p = c.billed ? c.measured / c.billed * 100 : 0, ok = p >= 90 && p <= 102
          return <tr key={`${c.siteId}${c.medium}`}><td>{siteName(c.siteId)}</td><td>{c.medium}</td><td className="r">{nf(c.meters)}</td><td className="r">{exact(c.measured)}</td><td className="r">{exact(c.billed)}</td><td>{c.unit}</td><td className="r">%{nf(p, 1)}</td>
            <td><span className={`state ${ok ? 'ok' : 'tekrar'}`}>{ok ? 'Tutarlı' : p > 102 ? 'Sayaçlar fazla' : 'Eksik ölçüm'}</span></td></tr> })}</tbody></table></Panel>}
    <Panel title="Aylık okumalar" sub={`${nf(rows.length)} sayaç. Her değer o ayın tüketimidir, sayaç göstergesindeki endeks değildir.`}
      actions={<Button disabled={!rows.length} onClick={() => run(exportTable(`okumalar-${year}.xlsx`, 'Sayaç okumaları', ['Etiket', 'Ad', 'Tesis', 'Ölçülen', 'Birim', ...months, 'Toplam'], rows.map(r => [r.tag, r.name, siteName(r.siteId), r.medium, r.unit, ...r.months.map(v => v ?? ''), r.total])))}>Excel'e aktar</Button>}>
      {!rows.length ? <Empty title="Sayaç bulunamadı">Filtreleri değiştirin.</Empty> : <div className="scroll"><table className="hover readings"><thead><tr>{head('name', 'Sayaç')}{head('site', 'Tesis')}{head('medium', 'Ölçülen')}<th>Birim</th>{head('total', 'Toplam', 'r')}{months.map(m => <th key={m} className="r">{m}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.tag}><td><b>{r.name || r.tag}</b><small>{r.tag}{!r.known && ', ad öneridir'}</small></td><td>{siteName(r.siteId) || <span className="muted">Belli değil</span>}</td><td>{r.medium}</td><td>{r.unit}</td><td className="r"><b>{exact(r.total)}</b></td>{r.months.map((v, i) => <td key={i} className="r">{v == null ? '' : exact(v)}</td>)}</tr>)}</tbody></table></div>}
    </Panel>
    {naming && <NameMeters onClose={() => setNaming(false)} />}
  </>
}
