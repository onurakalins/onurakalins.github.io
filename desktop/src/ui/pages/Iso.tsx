import { T } from '../../dil'
import { ReportLang } from '../Dil'
import { Fragment, useId, useMemo } from 'react'
import { baseTotals, computeRows, sumRows } from '../../engine/calc'
import { byData, byIso, checklist, DATA_KINDS, dataOf, ghgOf, isoKey, isoOf, limitOf, plainName, WEIGHTS, weightOf, type IsoSum, type IsoText } from '../../engine/iso'
import { byCategory, reasonKey, type CategorySum } from '../../engine/kapsam'
import type { Row } from '../../engine/calc'
import { exportSheets } from '../../excel'
import { exact, nf, run, update, useApp, useFactors } from '../../store'
import { Legend, Sankey, type SLink } from '../charts'
import { Button, Num, NumInput, Page, SCOPE_COLOR, VERIF } from '../kit'
import { uncKey, uncOf } from '../../engine/guven'
import { change, DataState, FactorTable, GasTable, OrgTable, PrintButton, tons, uncertaintyText } from './Gri'
import { Methods, REASONS } from './Scopes'

const TEXTS: { id: IsoText; title: string; hint: string }[] = [
  { id: 'giderim', title: 'Giderimler ve arazi kullanımı', hint: 'Orman, toprak ya da karbon yakalama gibi bir giderim var mı? Yoksa bunu yazın. Program giderim hesaplamaz.' },
  { id: 'temel yıl', title: 'Temel yılda yapılan değişiklikler', hint: 'Temel yıl ya da geçmiş veriler yeniden hesaplandı mı, neden?' },
  { id: 'belirsizlik', title: 'Belirsizlik değerlendirmesi', hint: 'Sonucu en çok etkileyen belirsizlikler neler? Örneğin tahmin edilen miktarlar ya da ortalama faktörler.' },
  { id: 'doğrulama', title: 'Doğrulama durumu', hint: 'Bağımsız doğrulama yapıldıysa kuruluşun adını, tarihini ve güvence düzeyini yazın. Yapılmadıysa bunu belirtin.' },
]
/** Kapsamların ISO kategorilerine dağılımı */
function sankeyOf(rows: Row[], iso: IsoSum[]) {
  const links = new Map<string, SLink>()
  for (const c of byCategory(rows)) if (c.kg > 0) { const s = c.category.scope, t = `i${isoOf(c.category.key)}`, k = `k${s}>${t}`, l = links.get(k); if (l) l.value += c.kg / 1000; else links.set(k, { source: `k${s}`, target: t, value: c.kg / 1000, color: SCOPE_COLOR[s] }) }
  return { nodes: [...([1, 2, 3] as const).map(k => ({ id: `k${k}`, label: `Kapsam ${k}`, color: SCOPE_COLOR[k] })), ...iso.map(i => ({ id: `i${i.no}`, label: `Kategori ${i.no}`, color: 'var(--ink)' }))], links: [...links.values()] }
}

export function IsoReport() {
  const s = useApp(), factors = useFactors(), { year, baseYear } = s.company, id = useId()
  const rows = useMemo(() => computeRows(s, factors, { year }), [s, factors, year]), t = useMemo(() => sumRows(rows), [rows]), iso = useMemo(() => byIso(rows), [rows])
  const base = useMemo(() => baseTotals(s, factors), [s, factors]), baseIso = useMemo(() => s.company.baseline || !base ? null : byIso(computeRows(s, factors, { year: baseYear })), [s, factors, base, baseYear])
  const used = useMemo(() => [...new Map(rows.map(r => [r.factor.id, r.factor])).values()].sort((a, b) => a.scope - b.scope), [rows])
  const notes = s.gri.notes, put = (add: Record<string, string>) => update(x => ({ ...x, gri: { ...x.gri, notes: Object.fromEntries(Object.entries({ ...x.gri.notes, ...add }).filter(([k, v]) => v || !(k in add))) } })), set = (k: string, v: string) => put({ [k]: v })
  const months = new Set(rows.map(r => r.activity.period)).size, share = (kg: number) => t.total ? `%${nf(kg / t.total * 100, 2)}` : '—', indirect = t.s2 + t.s3
  const all = iso.flatMap(i => i.list), empty = all.filter(c => !c.count), bare = empty.filter(c => !notes[reasonKey(c.category.key)]?.trim()).length
  const limit = limitOf(notes), items = checklist({ iso, totals: t, notes, company: s.company, sites: s.sites.length, base: !!base, factors: used }), missing = items.filter(i => !i.ok).length
  const lines = all.flatMap(c => c.lines.map(l => ({ ...l, no: isoOf(c.category.key) }))), blank = [...new Set(lines.filter(l => !dataOf(l.factor.id, notes)).map(l => l.factor.id))]
  const from = useMemo(() => { const m = new Map<string, Set<string>>(); for (const r of rows) { let x = m.get(r.factor.id); if (!x) m.set(r.factor.id, x = new Set()); x.add({ elle: 'Elle giriş', excel: 'Excel', api: 'Sistem bağlantısı' }[r.activity.source]) } return m }, [rows])
  const gap = iso.slice(1).flatMap(i => i.list).filter(c => !c.count && weightOf(c, t.total, notes).value === 'Önemli')
  const text = (k: IsoText) => notes[isoKey.text(k)] ?? ''
  const verified = text('doğrulama').trim()

  const exp = () => exportSheets(`iso-14064-1-${year}.xlsx`, [
    { name: 'Özet', intro: [`${s.company.name}, ${year}`, 'ISO 14064-1:2018 kategorileri'], head: ['Kategori', 'Ad', 'GHG Protokolü karşılığı', 't CO2e', 'Piyasa bazlı t CO2e', 'Biyojenik t CO2'], rows: [...iso.map(i => i.count ? [i.no, i.name, i.ghg, i.kg / 1000, i.marketKg / 1000, i.biogenicKg / 1000] : [i.no, i.name, i.ghg, 'Kayıt yok', '', '']), ['', 'Toplam', '', t.total / 1000, t.totalMarket / 1000, t.biogenic / 1000]] },
    { name: 'Kaynaklar', head: ['Kategori', 'Alt kategori', 'GHG Protokolü', 'Kaynak', 'Kayıt', 'Miktar', 'Birim', 'Birim değer, kg CO2e', 't CO2e', 'Veri türü', 'Gerekçe'], rows: iso.flatMap(i => i.list.flatMap(c => c.count ? c.lines.map(l => [i.no, plainName(c), ghgOf(c.category.key), l.factor.name, l.count, l.quantity, l.factor.unit, l.unitKg, l.kg / 1000, dataOf(l.factor.id, notes) ?? 'Belirtilmedi', '']) : [[i.no, plainName(c), ghgOf(c.category.key), 'Kayıt yok', 0, '', '', '', '', '', notes[reasonKey(c.category.key)]?.trim() ?? '']])) },
    { name: 'Önemlilik', head: ['Kategori', 'Alt kategori', 'GHG Protokolü', 't CO2e', 'Toplam içindeki pay, %', 'Değerlendirme', 'Dayanak'], rows: iso.slice(1).flatMap(i => i.list.map(c => { const w = weightOf(c, t.total, notes); return [i.no, plainName(c), ghgOf(c.category.key), c.count ? c.kg / 1000 : '', c.count && t.total ? c.kg / t.total * 100 : '', w.value ?? 'Belirlenmedi', w.by === 'eşik' ? `Eşik %${nf(limit!, 2)}` : w.by ? 'Kuruluşun seçimi' : ''] })) },
    { name: 'İçerik kontrolü', head: ['Bilgi', 'Bölüm', 'Durum', 'Eksik olan'], rows: items.map(i => [i.title, i.where, i.ok ? 'Tamam' : 'Eksik', i.ok ? '' : i.need]) },
  ])

  const row = (c: CategorySum) => { const k = reasonKey(c.category.key); return <Fragment key={c.category.key}>
    {c.count ? <tr className="cat"><td>{plainName(c)}</td><td>{ghgOf(c.category.key)}</td><td /><td className="r">{tons(c.kg)}</td><td className="r">{share(c.kg)}</td></tr>
      : <tr className="cat none"><td colSpan={3}><div><span>{plainName(c)}<small>{ghgOf(c.category.key)}</small></span><input className="noprint" list={id} aria-label={`${plainName(c)} gerekçesi`} placeholder="Neden dışarıda? Yazın ya da listeden seçin" value={notes[k] ?? ''} onChange={e => set(k, e.target.value)} /></div>{notes[k]?.trim() && <small className="onlyprint">Gerekçe: {notes[k].trim()}</small>}</td><td className="r">Kayıt yok</td><td /></tr>}
    {c.lines.map(l => <tr key={l.factor.id} className="src"><td>{l.factor.name}</td><td /><td className="r">{exact(l.quantity)} {l.factor.unit}</td><td className="r">{tons(l.kg)}</td><td className="r">{share(l.kg)}</td></tr>)}</Fragment> }

  return <Page db={['gri_aciklamalari', 'faaliyetler', 'sirketler']} title="ISO 14064-1 raporu" sub="GRI raporundaki kayıtların aynısı, ISO'nun altı kategorisine göre dizilir." actions={<><ReportLang /><Button onClick={() => run(exp())}>Excel'e aktar</Button><PrintButton name={`iso-14064-1-raporu-${year}.pdf`} title={T(`${s.company.name} sera gazı envanteri raporu ${year}`)} /></>}>
    {missing > 0 && <p className="muted noprint">Raporda {missing} bilgi eksik. Listesi en altta, 10. bölümde.</p>}
    <datalist id={id}>{REASONS.map(x => <option key={x} value={x} />)}</datalist>
    <article className="report iso">
      <header className="cover"><p>{s.company.name}</p><h1>Sera gazı envanteri raporu {year}</h1><p>ISO 14064-1:2018 kategorilerine göre düzenlenmiştir. {verified ? 'Doğrulama durumu 7. bölümde açıklanmıştır.' : 'Bağımsız doğrulama bilgisi girilmemiştir.'}</p>
        <dl><div><dt>Toplam</dt><dd>{tons(t.total)}<small> t CO₂e</small></dd></div><div><dt>Doğrudan</dt><dd>{tons(t.s1)}</dd></div><div><dt>Dolaylı</dt><dd>{tons(indirect)}</dd></div></dl></header>
      {s.demo && <p className="demoNote">Bu rapor kurgusal örnek verilerle üretilmiştir.</p>}
      {months > 0 && months < 12 && <p className="demoNote">{year} yılının {months} ayına ait veri vardır. Yıllık karşılaştırmalar bu eksiklikle okunmalıdır.</p>}

      <section><h2>1. Özet</h2><table className="isosum" aria-label="ISO kategorileri"><thead><tr><th>Kategori</th><th>GHG Protokolü karşılığı</th><th className="r">t CO₂e</th><th className="r">Pay</th></tr></thead><tbody>
        {iso.map(i => <tr key={i.no}><td>{i.no}. {i.name}<small>{i.hint}</small></td><td>{i.ghg}</td><td className="r">{i.count ? tons(i.kg) : 'Kayıt yok'}</td><td className="r">{i.count ? share(i.kg) : ''}</td></tr>)}
        <tr className="total"><td>Toplam</td><td /><td className="r">{tons(t.total)}</td><td className="r">{t.total ? '%100' : ''}</td></tr></tbody></table>
        <p className="fine">Toplam, karbon panosu ve GRI raporuyla aynıdır. Elektrik konum bazlı hesaplanmıştır; piyasa bazlı toplam {tons(t.totalMarket)} t CO₂e.</p>
        {t.total > 0 && <div className="keep"><h3>Kapsamların ISO kategorilerine dağılımı, t CO₂e</h3><Legend series={([1, 2, 3] as const).map(k => ({ key: String(k), label: `Kapsam ${k}`, color: SCOPE_COLOR[k] }))} /><Sankey {...sankeyOf(rows, iso)} height={280} /></div>}</section>

      <section><h2>2. Kuruluş ve sınırlar</h2><OrgTable><tr><th>Rapordan sorumlu kişi</th><td><input className="noprint" aria-label="Rapordan sorumlu kişi" placeholder="Ad soyad, görev" value={text('sorumlu')} onChange={e => set(isoKey.text('sorumlu'), e.target.value)} /><span className="onlyprint">{text('sorumlu').trim() || 'Belirtilmedi'}</span></td></tr><tr><th>Tesisler</th><td>{s.sites.map(x => x.name).join(', ') || '—'}</td></tr></OrgTable></section>

      <section><h2>3. Dolaylı emisyonların önemliliği</h2><p>Dolaylı kategorilerden hangilerinin önemli sayıldığı, kuruluşun belirlediği ölçüte göre yazılır.</p>
        <div className="noprint isolimit"><Num label="Önemlilik eşiği" unit="%" nullable value={limit} placeholder="Örneğin 1" onChange={v => set(isoKey.limit, v == null ? '' : String(v))} hint="Payı bu orana ulaşan kategori önemli sayılır" /><label>Kullandığınız diğer ölçütler<textarea rows={2} value={text('ölçüt')} placeholder="Örneğin müşteri beklentisi, azaltım imkânı, verinin bulunabilirliği" onChange={e => set(isoKey.text('ölçüt'), e.target.value)} /></label></div>
        <p className="onlyprint">{limit == null ? 'Önemlilik eşiği belirtilmemiştir.' : `Eşik: toplam emisyonun %${nf(limit, 2)} kadarı.`} {text('ölçüt').trim()}</p>
        <table className="isoweight"><thead><tr><th>Dolaylı kategori</th><th>GHG Protokolü</th><th className="r">t CO₂e</th><th className="r">Pay</th><th>Değerlendirme</th></tr></thead><tbody>{iso.slice(1).filter(i => i.list.length).map(i => <Fragment key={i.no}><tr className="grp"><th colSpan={5}>{i.no}. {i.name}</th></tr>{i.list.map(c => { const w = weightOf(c, t.total, notes), k = isoKey.weight(c.category.key), auto = weightOf(c, t.total, { [isoKey.limit]: notes[isoKey.limit] ?? '' }).value; return <tr key={c.category.key}><td>{plainName(c)}</td><td>{ghgOf(c.category.key)}</td><td className="r">{c.count ? tons(c.kg) : 'Kayıt yok'}</td><td className="r">{c.count ? share(c.kg) : ''}</td>
          <td><select className="noprint" aria-label={`${plainName(c)} önemliliği`} value={w.by === 'seçim' ? w.value! : ''} onChange={e => set(k, e.target.value)}><option value="">{auto ? `Eşiğe göre: ${auto.toLocaleLowerCase('tr')}` : 'Belirlenmedi'}</option>{WEIGHTS.map(x => <option key={x} value={x}>{x}</option>)}</select><span className="onlyprint">{w.value ?? 'Belirlenmedi'}</span></td></tr> })}</Fragment>)}</tbody></table>
        {gap.length > 0 && <p className="demoNote">Önemli sayılan ama kaydı olmayan kategoriler: {gap.map(plainName).join(', ')}. Toplam bunları içermez.</p>}</section>

      <section><h2>4. Kategorilere göre emisyonlar</h2>{iso.map(i => <Fragment key={i.no}><h3>Kategori {i.no}. {i.name}{i.count > 0 && `: ${tons(i.kg)} t CO₂e`}</h3>
        {i.no === 2 && <Methods rows={rows} report />}
        {i.list.length ? <table className="isorep" aria-label={`Kategori ${i.no}`}><thead><tr><th>Kaynak</th><th>GHG Protokolü</th><th className="r">Miktar</th><th className="r">t CO₂e</th><th className="r">Toplam içindeki pay</th></tr></thead><tbody>{i.list.map(row)}</tbody></table> : <p className="muted">Bu kategoride kayıt yok. Kategorisi belirlenmemiş Kapsam 3 kayıtları burada görünür.</p>}
        {i.no === 1 && <><h3>Doğrudan emisyonların gazlara dağılımı, t CO₂e</h3><GasTable gases={t.gases1} /></>}
        {i.count > 0 && (i.no === 1 || i.biogenicKg > 0) && <p className="fine">Biyojenik CO₂ {tons(i.biogenicKg)} t olup toplama dahil değildir.</p>}</Fragment>)}
        {empty.length > 0 && <p className="fine">"Kayıt yok" yazan kategoriler toplama dahil değildir.{bare > 0 && ` Bunların ${bare} tanesi için gerekçe belirtilmemiştir.`} Gerekçeler GRI raporuyla ortaktır.</p>}</section>

      <section><h2>5. Temel yıl</h2>{base ? <table><thead><tr><th>t CO₂e</th><th className="r">Temel yıl {baseYear}</th><th className="r">{year}</th><th className="r">Değişim</th></tr></thead><tbody>
        {(baseIso ? baseIso.filter((b, n) => b.count || iso[n].count).map(b => [`${b.no}. ${b.name}`, b.kg, iso[b.no - 1].kg] as const) : [['1. Doğrudan emisyonlar', base.s1, t.s1], ['2. Satın alınan enerjiden dolaylı emisyonlar', base.s2, t.s2], ['3–6. Diğer dolaylı emisyonlar', base.s3, t.s3]] as const).map(([n, a, b]) => <tr key={n}><td>{n}</td><td className="r">{tons(a)}</td><td className="r">{tons(b)}</td><td className="r">{change(b, a)}</td></tr>)}
        <tr className="total"><td>Toplam</td><td className="r">{tons(base.total)}</td><td className="r">{tons(t.total)}</td><td className="r">{change(t.total, base.total)}</td></tr></tbody></table> : <p className="miss">{baseYear} temel yılı için veri yok.</p>}
        {base && !baseIso && <p className="fine">Temel yıl, Kuruluş ayarlarında kapsam toplamı olarak girildiği için 3–6. kategoriler birlikte gösterilir.</p>}</section>

      <section><h2>6. Veri türleri</h2><p>Her kaynağın miktarının nereden geldiği. Tahmine dayanan pay büyüdükçe sonucun belirsizliği artar.</p>
        {lines.length > 0 ? <>{blank.length > 0 && <p className="noprint isofill"><span>{nf(blank.length)} kaynağın veri türü seçilmedi. Hepsine uygula:</span>{DATA_KINDS.map(k => <Button key={k} onClick={() => put(Object.fromEntries(blank.map(f => [isoKey.data(f), k])))}>{k}</Button>)}</p>}
          <table className="isodata"><thead><tr><th>Kaynak</th><th className="r">t CO₂e</th><th>Programa gelişi</th><th>Miktarın türü</th><th>Faktörün durumu</th><th className="r">Miktar, ±%</th><th className="r">Faktör, ±%</th></tr></thead><tbody>{lines.map(l => <tr key={`${l.no}${l.factor.id}`}><td>{l.factor.name}</td><td className="r">{tons(l.kg)}</td><td>{[...from.get(l.factor.id) ?? []].join(', ')}</td>
            <td><select className="noprint" aria-label={`${l.factor.name} veri türü`} value={dataOf(l.factor.id, notes) ?? ''} onChange={e => set(isoKey.data(l.factor.id), e.target.value)}><option value="">Belirtilmedi</option>{DATA_KINDS.map(k => <option key={k} value={k}>{k}</option>)}</select><span className="onlyprint">{dataOf(l.factor.id, notes) ?? 'Belirtilmedi'}</span></td><td>{VERIF[l.factor.verification].label}</td>{(['miktar', 'faktör'] as const).map(k => <td key={k} className="r unc"><span className="noprint"><NumInput nullable aria-label={`${l.factor.name} ${k} belirsizliği`} value={uncOf(k, l.factor.id, notes)} onChange={v => set(uncKey(k, l.factor.id), v == null || v < 0 ? '' : String(v))} /></span><span className="onlyprint">{uncOf(k, l.factor.id, notes) ?? '—'}</span></td>)}</tr>)}</tbody></table>
          <p className="fine noprint">Oranları program önermez. Miktar için sayaç doğruluk sınıfını ya da kantar belgesini, faktör için kaynağın verdiği aralığı kullanın.</p><h3>Belirsizlik</h3><p>{uncertaintyText(rows, notes)}</p>
          <h3>Emisyonun dayandığı veri türü</h3><table><thead><tr><th>Miktarın türü</th><th className="r">t CO₂e</th><th className="r">Pay</th></tr></thead><tbody>{byData(rows, notes).map(d => <tr key={d.kind}><td>{d.kind}</td><td className="r">{tons(d.kg)}</td><td className="r">{share(d.kg)}</td></tr>)}</tbody></table></> : <p className="miss">Emisyon kaydı yok.</p>}</section>

      <section><h2>7. Kuruluşun açıklamaları</h2>{TEXTS.map(d => <div key={d.id} className="narr"><h3>{d.title}</h3><textarea className="noprint" rows={3} aria-label={d.title} placeholder={d.hint} value={text(d.id)} onChange={e => set(isoKey.text(d.id), e.target.value)} /><p className="onlyprint">{text(d.id).trim() || 'Açıklama yapılmamıştır.'}</p></div>)}</section>

      <section><h2>8. Yöntem ve emisyon faktörleri</h2><p>Emisyon = faaliyet verisi × emisyon faktörü. Kayıtlar önce GHG Protokolü kategorisine, oradan ISO 14064-1 kategorisine yerleştirilir. Karşılıklar 1. bölümdeki tabloda yazılıdır.</p><FactorTable used={used} /></section>

      <section><h2>9. Verinin durumu</h2><DataState year={year} /></section>

      <section><h2>10. İçerik kontrolü</h2><table className="isocheck"><thead><tr><th>Raporda beklenen bilgi</th><th>Bölüm</th><th>Durum</th></tr></thead><tbody>{items.map(i => <tr key={i.title}><td>{i.title}{!i.ok && <small>{i.need}</small>}</td><td>{i.where}</td><td><span className={`state ${i.ok ? 'ok' : 'tekrar'}`}>{i.ok ? 'Tamam' : 'Eksik'}</span></td></tr>)}</tbody></table>
        <p className="fine">Bu liste yol göstermek içindir, standardın metni değildir. Uygunluğa bağımsız doğrulayıcı kuruluş karar verir.</p></section>
    </article>
  </Page>
}
