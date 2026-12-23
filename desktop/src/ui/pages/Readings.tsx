import { useMemo, useState } from 'react'
import { checkMeters, meterYears } from '../../engine/okuma'
import { exportTable } from '../../excel'
import { exact, nf, periodLabel, run, useApp, useFactors } from '../../store'
import { Button, Empty, Panel } from '../kit'

const at = (sites: { id: string }[], id: string) => { const i = sites.findIndex(x => x.id === id); return i < 0 ? sites.length : i }
/** Çekilen sayaç okumaları ay ay ve faaliyet kayıtlarıyla karşılaştırması. */
export function Readings() {
  const s = useApp(), factors = useFactors(), year = s.company.year, [site, setSite] = useState('')
  const all = useMemo(() => meterYears(s, year).sort((a, b) => at(s.sites, a.siteId) - at(s.sites, b.siteId)), [s.readings, s.meters, s.sites, year]), rows = all.filter(r => !site || r.siteId === site)
  const checks = useMemo(() => checkMeters(s, all, factors, year), [s.activities, all, factors, year]).filter(c => !site || c.siteId === site)
  const siteName = (id: string) => s.sites.find(x => x.id === id)?.name ?? '', months = Array.from({ length: 12 }, (_, i) => periodLabel(`${year}-${String(i + 1).padStart(2, '0')}`).slice(0, 3))
  const missing = rows.filter(r => !r.known).length
  if (!all.length) return <Panel><Empty title={`${year} yılında sayaç okuması yok`}>Okumalar Sistem bağlantılarından ya da Excel aktarımından gelir. Başka yılın okumaları için üstten raporlama yılını değiştirin.</Empty></Panel>
  return <>
    <div className="filters"><label>Tesis<select value={site} onChange={e => setSite(e.target.value)}><option value="">Hepsi</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>
    {!!checks.length && <Panel title="Faturayla karşılaştırma" sub="Aynı tesisteki sayaçların toplamı ile faaliyet kaydı. Yalnızca ikisi de olan aylar sayılır.">
      <table><thead><tr><th>Tesis</th><th>Kaynak</th><th className="r">Sayaç</th><th className="r">Ölçülen</th><th className="r">Faaliyet kaydı</th><th>Birim</th><th className="r">Ölçülen oran</th><th>Sonuç</th></tr></thead>
        <tbody>{checks.map(c => { const p = c.billed ? c.measured / c.billed * 100 : 0, ok = p >= 90 && p <= 102
          return <tr key={`${c.siteId}${c.medium}`}><td>{siteName(c.siteId)}</td><td>{c.medium}</td><td className="r">{nf(c.meters)}</td><td className="r">{exact(c.measured)}</td><td className="r">{exact(c.billed)}</td><td>{c.unit}</td><td className="r">%{nf(p, 1)}</td>
            <td><span className={`state ${ok ? 'ok' : 'tekrar'}`}>{ok ? 'Tutarlı' : p > 102 ? 'Sayaçlar fazla' : 'Eksik ölçüm'}</span></td></tr> })}</tbody></table></Panel>}
    <Panel title="Aylık okumalar" sub={`${nf(rows.length)} sayaç. Her değer o ayın tüketimidir, sayaç göstergesindeki endeks değildir.${missing ? ` ${nf(missing)} sayaç ana veride kayıtlı değil, birimi bilinmiyor.` : ''}`}
      actions={<Button disabled={!rows.length} onClick={() => run(exportTable(`okumalar-${year}.xlsx`, 'Sayaç okumaları', ['Etiket', 'Ad', 'Tesis', 'Ölçülen', 'Birim', ...months, 'Toplam'], rows.map(r => [r.tag, r.name, siteName(r.siteId), r.medium, r.unit, ...r.months.map(v => v ?? ''), r.total])))}>Excel'e aktar</Button>}>
      <div className="scroll"><table className="hover readings"><thead><tr><th>Sayaç</th><th>Birim</th><th className="r">Toplam</th>{months.map(m => <th key={m} className="r">{m}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.tag}><td>{r.tag}<small>{r.known ? [r.name, !site && siteName(r.siteId)].filter(Boolean).join(', ') : 'Ana veride kayıtlı değil'}</small></td><td>{r.unit}</td><td className="r"><b>{exact(r.total)}</b></td>{r.months.map((v, i) => <td key={i} className="r">{v == null ? '' : exact(v)}</td>)}</tr>)}</tbody></table></div>
    </Panel>
  </>
}
