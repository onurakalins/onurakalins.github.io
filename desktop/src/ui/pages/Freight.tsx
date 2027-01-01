import { useMemo, useState } from 'react'
import { DIRECTIONS, LEVELS, MODES } from '../../engine/tasima'
import { freightSummary, intensity, type FreightLine } from '../../engine/tasimaOzet'
import type { Direction } from '../../engine/types'
import { exportSheets } from '../../excel'
import { exact, go, monthName, nf, run, unitValue, useApp, useFactors } from '../../store'
import { Bars, StackedColumns } from '../charts'
import { Button, Empty, Notes, Page, Panel, Segmented } from '../kit'

// Kapsam renklerinden ayrı: burada renk yönü gösterir
const COLOR: Record<Direction, string> = { gelen: '#146c3a', giden: '#c98500', tesisler: '#6d4bb8' }
const t = (kg: number | null) => kg == null ? '—' : exact(kg / 1000), TOP = 8

export function Freight() {
  const s = useApp(), factors = useFactors(), year = s.company.year, [site, setSite] = useState(''), [view, setView] = useState<'grafik' | 'tablo'>('grafik'), [pick, setPick] = useState<boolean | null>(null)
  const base = useMemo(() => freightSummary(s, factors, year, site), [s, factors, year, site]), own = base.hasOwn && (pick ?? !base.hasHired), f = useMemo(() => own ? freightSummary(s, factors, year, site, true) : base, [own, base, s, factors, year, site])
  const prev = useMemo(() => freightSummary(s, factors, year - 1, site), [s, factors, year, site])
  const series = (Object.keys(DIRECTIONS) as Direction[]).filter(k => f.months.some(m => m[k] > 0)).map(k => ({ key: k, label: DIRECTIONS[k], color: COLOR[k] })), rate = intensity(f.all), real = f.all.kg ? (f.levels.yakit + f.levels.aylik + f.levels.nakliyeci) / f.all.kg : 0
  const months = f.months.map((m, i) => ({ label: monthName(i), full: `${monthName(i)} ${year}`, values: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v / 1000])) }))
  const label = (l: FreightLine) => l.mode && l.mode !== 'kara' ? `${l.label} (${MODES[l.mode].toLocaleLowerCase('tr')})` : l.label, bars = (list: FreightLine[]) => list.slice(0, TOP).map(l => ({ key: l.key, label: label(l), value: l.kg / 1000, note: `${nf(l.count)} taşıma, ${exact(l.tkm)} t.km` }))
  const exp = () => { const sheet = (name: string, first: string, list: FreightLine[]) => ({ name, head: [first, 'Taşıma yolu', 'Taşıma sayısı', 't.km', 't CO2e', 'Yakıt üretimiyle t CO2e', 'Birim değer, kg CO2e / t.km'], rows: list.map(l => [l.label, l.mode ? MODES[l.mode] : '', l.count, l.tkm, l.kg / 1000, l.full == null ? '' : l.full / 1000, intensity(l) ?? '']) })
    run(exportSheets(`tasima-ozeti-${year}.xlsx`, [{ name: 'Aylar', head: ['Ay', ...Object.values(DIRECTIONS).map(x => `${x}, t CO2e`)], rows: f.months.map((m, i) => [monthName(i), ...(Object.keys(DIRECTIONS) as Direction[]).map(k => m[k] / 1000)]) }, sheet('Güzergâhlar', 'Güzergâh', f.routes), sheet('Nakliyeciler', 'Nakliyeci', f.carriers), sheet('Taşıma yolları', 'Taşıma yolu', f.modes)])) }
  const loose = useMemo(() => s.activities.filter(a => { const c = factors.get(a.factorId)?.s3cat; return a.period.startsWith(String(year)) && (!site || a.siteId === site) && (c === 4 || c === 9) }).length, [s.activities, factors, year, site])
  // Yıl bitmediyse yalnızca aynı aylar karşılaştırılır
  const all = (m: Record<Direction, number>) => m.gelen + m.giden + m.tesisler, before = prev.months.reduce((a, m, i) => a + (all(base.months[i]) ? all(m) : 0), 0), change = before ? base.kg / before - 1 : null
  const tile = (name: string, value: string, unit: string, note: string, tone = '') => <div className="stat"><span>{name}</span><b>{value} <small>{unit}</small></b><em className={tone}>{note}</em></div>

  return <Page db={['sevkiyatlar', 'sevkiyat_ayaklari', 'guzergahlar', 'arac_tipleri', 'nakliyeciler']} title="Taşıma özeti" sub={`${year} yılı, ${nf(f.shipments)} sevkiyat, ${exact(f.all.tkm)} t.km`} actions={<><Button disabled={!f.shipments} onClick={exp}>Excel'e aktar</Button><Button onClick={() => go('sevkiyat')}>Sevkiyatları aç</Button></>}>
    {!f.shipments && !site ? <Panel><Empty title={`${year} için sevkiyat yok`} action={<div className="actions"><Button onClick={() => go('baglanti', s.connections.some(c => c.ships) ? undefined : 'yeni:sevkiyat')}>SAP'den çek</Button><Button kind="primary" onClick={() => go('sevkiyat')}>Sevkiyat ekle</Button></div>}>Sevkiyat eklediğinizde güzergâhların, nakliyecilerin ve taşıma yollarının emisyonu burada görünür.</Empty></Panel> : <>
      <div className="filters">
        <label>Tesis<select value={site} onChange={e => setSite(e.target.value)}><option value="">Tüm tesisler</option>{s.sites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <Segmented label="Görünüm" value={view} onChange={setView} options={[{ value: 'grafik', label: 'Grafik' }, { value: 'tablo', label: 'Tablo' }]} />
        {base.hasOwn && <label className="check isocheck"><input type="checkbox" checked={own} onChange={e => setPick(e.target.checked)} />Kendi araçlarınızı da göster</label>}
      </div>
      <div className="stats">
        {tile('Taşıma emisyonu', t(f.kg), 't CO₂e', change == null ? `${year - 1} verisi yok` : `${change <= 0 ? '▼' : '▲'} %${nf(Math.abs(change) * 100, 1)}, ${year - 1} aynı aylar`, change == null ? '' : change <= 0 ? 'good' : 'bad')}
        {tile('4. Yukarı akış', t(f.up), 't CO₂e', 'gelen, tesisler arası, navlunu sizde')}
        {tile('9. Aşağı akış', t(f.down), 't CO₂e', 'navlunu müşteride')}
        {tile('Birim emisyon', rate == null ? '—' : exact(rate * 1000), 'g CO₂e / t.km', '1 ton yükü 1 km taşımak')}
      </div>
      <Notes items={[...(f.missing ? [{ level: 'hata' as const, text: `${nf(f.missing)} sevkiyatta eksik bilgi var, emisyonu bu özete girmedi. Görmek için basın.`, onClick: () => go('sevkiyat', 'eksik') }] : []), ...(base.hasOwn ? [{ level: 'bilgi' as const, text: `Kendi aracınızla yapılan taşımalar ${t(f.own)} t CO₂e. Kapsam 1'deki yakıt kaydında sayılır, üstteki toplama eklenmez.` }] : []), ...(f.idle ? [{ level: 'bilgi' as const, text: `Nakliyecilere verdiğiniz yakıtın ${t(f.idle)} t CO₂e kadarı hiçbir sefere bağlanamadı. Kapsam 3'te sayılır, bu özette yer almaz.`, onClick: () => go('filo', 'yakit') }] : []), ...(loose ? [{ level: 'bilgi' as const, text: `Faaliyet verilerinde sevkiyata bağlı olmayan ${nf(loose)} taşıma kaydı var. Kapsam 3'te sayılır, bu özette yer almaz.`, onClick: () => go('faaliyet') }] : [])]} />
      {!f.all.count ? <Panel><Empty title="Gösterilecek taşıma yok">Tesisi değiştirin ya da eksik sevkiyatları tamamlayın.</Empty></Panel> : view === 'grafik' ? <>
        <Panel title="Aylık seyir" sub="Yöne göre, t CO₂e"><StackedColumns data={months} series={series} /></Panel>
        <div className="two">
          <Panel title="En çok emisyon çıkan güzergâhlar" sub="t CO₂e"><Bars rows={bars(f.routes)} format={exact} />{f.routes.length > TOP && <p className="muted">İlk {TOP} güzergâh. Hepsi Tablo görünümünde.</p>}</Panel>
          <Panel title="Nakliyeciler" sub="t CO₂e"><Bars rows={bars(f.carriers)} format={exact} />{f.carriers.length > TOP && <p className="muted">İlk {TOP} nakliyeci. Hepsi Tablo görünümünde.</p>}</Panel>
        </div></> : <>
        <Panel title="Aylar" sub="t CO₂e"><table><thead><tr><th>Ay</th>{series.map(x => <th key={x.key} className="r">{x.label}</th>)}<th className="r">Toplam</th></tr></thead><tbody>{f.months.map((m, i) => <tr key={i}><td>{monthName(i)} {year}</td>{series.map(x => <td key={x.key} className="r">{t(m[x.key as Direction])}</td>)}<td className="r">{t(all(m))}</td></tr>)}</tbody></table></Panel>
        <Panel title="Güzergâhlar"><Lines first="Güzergâh" list={f.routes} /></Panel><Panel title="Nakliyeciler"><Lines first="Nakliyeci" list={f.carriers} /></Panel></>}
      {!!f.all.count && <><Panel title="Taşıma yolları" sub="Birim değer, 1 ton yükü 1 km taşımanın emisyonudur."><Lines first="Taşıma yolu" list={f.modes} />
        <p className="muted">"Yakıt üretimiyle" sütunu, ISO 14083'ün istediği gibi yakıtın çıkarılıp araca ulaşana kadarki emisyonunu da ekler. Hazır hava yolu değerlerine yüksek irtifanın ısınma etkisi dahildir. Bilgi amaçlıdır: GRI raporuna girmez ve ISO 14083'e uygunluk belgesi yerine geçmez.</p></Panel>
        <Panel title="Hesap neye dayanıyor?" sub={real > .9995 ? 'Emisyonun tamamı gerçek yakıt ya da nakliyeci verisinden hesaplandı.' : real < .0005 ? 'Emisyonun tamamı araç tiplerinin ortalamasından hesaplandı. Nakliyeciden yakıt miktarı aldıkça sonuç kesinleşir.' : `Emisyonun %${nf(real * 100, 1)} kadarı gerçek yakıt ya da nakliyeci verisinden, kalanı araç tipinin ortalamasından hesaplandı. Nakliyeciden yakıt miktarı aldıkça sonuç kesinleşir.`}><table><thead><tr><th>Dayanak</th><th className="r">t CO₂e</th><th className="r">Pay</th></tr></thead><tbody>{(Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map(k => <tr key={k}><td>{LEVELS[k]}</td><td className="r">{t(f.levels[k])}</td><td className="r">%{nf(f.all.kg ? f.levels[k] / f.all.kg * 100 : 0, 2)}</td></tr>)}</tbody></table></Panel></>}
    </>}
  </Page>
}

function Lines({ first, list }: { first: string; list: FreightLine[] }) {
  const sum = list.reduce((a, l) => a + l.kg, 0), modes = first === 'Güzergâh'
  return <div className="scroll"><table><thead><tr><th>{first}</th>{modes && <th>Taşıma yolu</th>}<th className="r">Taşıma</th><th className="r">t.km</th><th className="r">Birim değer, kg CO₂e / t.km</th><th className="r">t CO₂e</th><th className="r">Yakıt üretimiyle t CO₂e</th><th className="r">Pay</th></tr></thead>
    <tbody>{list.map(l => { const r = intensity(l); return <tr key={l.key}><td>{l.label}</td>{modes && <td>{l.mode ? MODES[l.mode] : ''}</td>}<td className="r">{nf(l.count)}</td><td className="r">{exact(l.tkm)}</td><td className="r">{r == null ? '—' : unitValue(r)}</td><td className="r">{t(l.kg)}</td><td className="r">{t(l.full)}</td><td className="r">%{nf(sum ? l.kg / sum * 100 : 0, 2)}</td></tr> })}</tbody></table></div>
}
