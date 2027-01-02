import { T } from '../../dil'
import { ReportLang } from '../Dil'
import { loc } from '../../engine/bicim'
import { Fragment, useMemo, type ReactNode } from 'react'
import { baseTotals, computeRows, GWP, S3_CATEGORIES, sumRows, unitEmission, type Row } from '../../engine/calc'
import { byCategory, categorySheet, onSide, reasonKey, SCOPE_TITLE, SIDES } from '../../engine/kapsam'
import { computePcf } from '../../engine/product'
import { purchaseShare } from '../../engine/tedarikci'
import type { Factor, GasKey } from '../../engine/types'
import { checkData, currencyOf, uncertainty } from '../../engine/guven'
import { currentPeriod } from '../../engine/sync'
import { useLockState } from './Control'
import { exportSheets } from '../../excel'
import { exact, nf, num, pct, run, savePdf, update, useApp, useFactors } from '../../store'
import { Bars, Legend, Sankey, StackedColumns } from '../charts'
import { Button, Page, SCOPE_COLOR, Segmented, sourceLabel, VERIF } from '../kit'
import { corporateSankey, monthly } from './Dashboard'
import { Methods, ScopeReport } from './Scopes'

export const PrintButton = ({ name, title }: { name: string; title: string }) => <Button kind="primary" onClick={() => run(savePdf(name, title))}>PDF olarak kaydet</Button>

type Status = 'tam' | 'eksik' | 'metin'
interface Disc { code: string; title: string; status: Status; where: string }
export const tons = (kg: number) => exact(kg / 1000)
export const change = (a: number, b: number) => b ? `${a <= b ? '−' : '+'}${pct(Math.abs(a / b - 1))}` : '—'
const CONS = { operasyonel: 'Operasyonel kontrol', finansal: 'Finansal kontrol', sermaye: 'Sermaye payı' }

/** Raporların ortak kuruluş ve sınır tablosu */
export function OrgTable({ children }: { children?: ReactNode }) {
  const s = useApp()
  return <table className="kvt"><tbody>
        <tr><th>Kuruluş</th><td>{s.company.name}, {s.company.sector}</td></tr><tr><th>Raporlama dönemi</th><td>01.01.{s.company.year} – 31.12.{s.company.year}</td></tr><tr><th>Konsolidasyon yaklaşımı</th><td>{CONS[s.company.consolidation]}</td></tr><tr><th>Temel yıl</th><td>{s.company.baseYear}. {s.company.baseYearReason || 'Seçim gerekçesi girilmedi.'}</td></tr>
        <tr><th>Küresel ısınma potansiyeli</th><td>IPCC {s.company.gwp}, 100 yıl (CH₄ {num(GWP[s.company.gwp].CH4)}, N₂O {num(GWP[s.company.gwp].N2O)})</td></tr><tr><th>İletişim</th><td>{s.company.contact || '—'}</td></tr>{children}</tbody></table>
}
export function FactorTable({ used }: { used: Factor[] }) {
  const s = useApp()
  return <table><thead><tr><th>Faktör</th><th className="r">kg CO₂e</th><th>Birim</th><th>Kaynak</th><th>Durum</th></tr></thead><tbody>{used.map(f => <tr key={f.id}><td>{f.name}</td><td className="r">{num(unitEmission(f, s.company.gwp).co2e)}</td><td>{f.unit}</td><td>{sourceLabel(f)}</td><td>{VERIF[f.verification].label}</td></tr>)}</tbody></table>
}
/** Sayısal belirsizliğin tek cümlelik sonucu */
export function uncertaintyText(rows: Row[], notes: Record<string, string>) {
  const u = uncertainty(rows, notes)
  return u.pct == null ? 'Belirsizlik oranı girilmedi. Kaynakların miktar ve faktör belirsizliğini girdiğinizde toplamın belirsizliği hesaplanır.'
    : `Toplamın belirsizliği ±%${nf(u.pct, 2)}. Hesap, oranı girilen ve emisyonun ${pct(u.covered)} kadarını oluşturan kaynakları kapsar. Yöntem: IPCC 2006, cilt 1, bölüm 3, hata yayılımı.`
}
/** Raporun hangi veriye dayandığı: onay, özet ve açık maddeler */
export function DataState({ year }: { year: number }) {
  const s = useApp(), factors = useFactors(), { lock, same } = useLockState(year), list = useMemo(() => checkData(s, factors, year, currentPeriod(new Date())), [s, factors, year]), n = (l: string) => list.filter(x => x.level === l && !x.accepted).length, ok = list.filter(x => x.accepted)
  return <><table className="kvt"><tbody><tr><th>Onay</th><td>{!lock ? 'Bu yılın verisi onaylanmadı, değişebilir.' : <>{lock.by || 'Kullanıcı hesabı yok'}, {new Date(lock.at).toLocaleDateString(loc(), { dateStyle: 'long' })}. Onaylanan toplam {tons(lock.s1 + lock.s2 + lock.s3)} t CO₂e.</>}</td></tr>
    {lock && <tr><th>Onaydan sonra</th><td>{same == null ? 'Hesaplanıyor' : same ? 'Kayıtlar, faktörler ve toplam değişmedi.' : 'Veriler değişti. Bu rapordaki sayılar onaylanan toplamla aynı olmayabilir.'}</td></tr>}{lock && <tr><th>Kayıtların özeti (SHA-256)</th><td><code className="hash">{lock.hash}</code></td></tr>}
    <tr><th>Programın veri kontrolü</th><td>{`${nf(n('hata'))} düzeltilecek, ${nf(n('uyari'))} bakılacak, ${nf(n('bilgi'))} açıklanacak madde açık.`}</td></tr></tbody></table>
    {!!ok.length && <><h3>Gerekçesiyle kabul edilenler</h3><ul>{ok.map(x => <li key={x.key}>{x.title}. Gerekçe: {x.accepted}</li>)}</ul></>}</>
}
/** Kapsam 1'in gazlara göre dağılımı */
export const GasTable = ({ gases }: { gases: Partial<Record<GasKey, number>> }) => <><table><thead><tr><th>CO₂</th><th>CH₄</th><th>N₂O</th><th>HFC</th><th>PFC</th><th>SF₆</th><th>NF₃</th></tr></thead><tbody><tr>{(['CO2', 'CH4', 'N2O', 'HFC', 'PFC', 'SF6', 'NF3'] as GasKey[]).map(g => <td key={g}>{tons(gases[g] ?? 0)}</td>)}</tr></tbody></table>{!!gases.CO2e && <p className="fine">{tons(gases.CO2e)} t CO₂e, gaz ayrımı bulunmayan faktörlerle hesaplandı.</p>}</>

export function GriReport() {
  const s = useApp(), factors = useFactors(), { year, baseYear } = s.company, ed = s.gri.edition, y25 = ed === '2025'
  const rows = useMemo(() => computeRows(s, factors, { year }), [s, factors, year]), t = useMemo(() => sumRows(rows), [rows])
  const base = useMemo(() => baseTotals(s, factors), [s, factors])
  const monthsN = new Set(rows.map(r => r.activity.period)).size, baseMonths = new Set(s.activities.filter(a => a.period.startsWith(String(baseYear))).map(a => a.period)).size
  const energy = useMemo(() => {
    const m = new Map<string, { name: string; gj: number; ren: boolean; kind: string }>()
    for (const r of rows) if (r.gj && r.scope !== 3) { const o = m.get(r.factor.id) ?? { name: r.factor.name, gj: 0, ren: r.factor.basis.kind === 'fuel' && !!r.factor.basis.biogenic, kind: r.factor.energy! }; o.gj += r.gj; m.set(r.factor.id, o) }
    return [...m.values()].sort((a, b) => b.gj - a.gj)
  }, [rows])
  const baseGj = base && !s.company.baseline ? base.gj : null
  const prodT = s.products.reduce((a, p) => a + (p.production[year] ?? 0) * p.massKg / 1000, 0), rev = s.company.revenueMTRY
  const used = useMemo(() => [...new Map(rows.map(r => [r.factor.id, r.factor])).values()].sort((a, b) => a.scope - b.scope), [rows])
  const C = y25 ? { s1: '102-5', s2: '102-6', s3: '102-7', int: '102-8', red: '102-4', en: '103-2', eint: '103-4', ered: '103-5' } : { s1: '305-1', s2: '305-2', s3: '305-3', int: '305-4', red: '305-5', en: '302-1', eint: '302-3', ered: '302-4' }
  const st = (ok: boolean): Status => ok ? 'tam' : 'eksik', hasInt = prodT > 0 || rev > 0
  const index: Disc[] = y25 ? [
    { code: '102-1', title: 'İklim değişikliğinin azaltımı için geçiş planı', status: 'metin', where: '9' }, { code: '102-2', title: 'İklim değişikliğine uyum planı', status: 'metin', where: '9' }, { code: '102-3', title: 'Adil geçiş', status: 'metin', where: '9' },
    { code: '102-4', title: 'Sera gazı (GHG) azaltım hedefleri ve ilerleme', status: st(!!s.company.target && !!base), where: '6' }, { code: '102-5', title: 'Kapsam 1 emisyonları', status: st(t.s1 > 0), where: '2' }, { code: '102-6', title: 'Kapsam 2 emisyonları', status: st(t.s2 > 0), where: '3' }, { code: '102-7', title: 'Kapsam 3 emisyonları', status: st(t.s3 > 0), where: '4' }, { code: '102-8', title: 'Emisyon yoğunluğu', status: st(hasInt), where: '5' },
    { code: '102-9', title: 'Değer zincirinde sera gazı (GHG) giderimleri', status: 'metin', where: '9' }, { code: '102-10', title: 'Karbon kredileri', status: 'metin', where: '9' },
    { code: '103-1', title: 'Enerji politikaları ve taahhütler', status: 'metin', where: '9' }, { code: '103-2', title: 'Kuruluş içi enerji tüketimi ve üretimi', status: st(energy.length > 0), where: '7' }, { code: '103-3', title: 'Yukarı ve aşağı akış enerji tüketimi', status: 'metin', where: '9' }, { code: '103-4', title: 'Enerji yoğunluğu', status: st(hasInt && energy.length > 0), where: '7' }, { code: '103-5', title: 'Enerji tüketiminin azaltılması', status: st(baseGj != null), where: '7' },
  ] : [
    { code: '302-1', title: 'Kuruluş içi enerji tüketimi', status: st(energy.length > 0), where: '7' }, { code: '302-2', title: 'Kuruluş dışı enerji tüketimi', status: 'metin', where: '9' }, { code: '302-3', title: 'Enerji yoğunluğu', status: st(hasInt && energy.length > 0), where: '7' }, { code: '302-4', title: 'Enerji tüketiminin azaltılması', status: st(baseGj != null), where: '7' }, { code: '302-5', title: 'Ürün ve hizmetlerin enerji gereksiniminde azalma', status: 'metin', where: '9' },
    { code: '305-1', title: 'Doğrudan (Kapsam 1) emisyonlar', status: st(t.s1 > 0), where: '2' }, { code: '305-2', title: 'Enerji kaynaklı dolaylı (Kapsam 2) emisyonlar', status: st(t.s2 > 0), where: '3' }, { code: '305-3', title: 'Diğer dolaylı (Kapsam 3) emisyonlar', status: st(t.s3 > 0), where: '4' }, { code: '305-4', title: 'Emisyon yoğunluğu', status: st(hasInt), where: '5' }, { code: '305-5', title: 'Emisyonların azaltılması', status: st(!!base), where: '6' }, { code: '305-6', title: 'Ozon tabakasını incelten maddeler', status: 'metin', where: '9' }, { code: '305-7', title: 'NOx, SOx ve diğer önemli hava emisyonları', status: 'metin', where: '9' },
  ]
  const text = index.filter(d => d.status === 'metin')
  const notes = s.gri.notes, cur = currencyOf(notes), setNote = (k: string, v: string) => update(x => ({ ...x, gri: { ...x.gri, notes: { ...x.gri.notes, [k]: v } } }))
  const shown = (d: Disc) => d.status === 'metin' ? (notes[d.code]?.trim() ? 'Metin girildi' : 'Metin bekliyor') : d.status === 'tam' ? 'Hesaplandı' : 'Veri eksik'
  const months = monthly(rows, year), sk = corporateSankey(rows, s.sites, 7), series = ([1, 2, 3] as const).map(k => ({ key: String(k), label: `Kapsam ${k}`, color: SCOPE_COLOR[k] }))
  const tgt = s.company.target, siteTable = s.sites.map(x => ({ x, t: sumRows(rows.filter(r => r.activity.siteId === x.id)) }))
  const unver = used.filter(f => f.verification === 'ikincil')
  const buys = purchaseShare(rows)
  const cats = useMemo(() => byCategory(rows), [rows]), scope = (k: number) => cats.filter(c => c.category.scope === k)
  const empty3 = scope(3).filter(c => !c.count), bare3 = empty3.filter(c => !notes[reasonKey(c.category.key)]?.trim()).length
  const exp = () => exportSheets(`gri-${year}.xlsx`, [
    { name: 'Özet', intro: [`${s.company.name}, ${year}`], head: ['Gösterge', `GRI`, `${year} (t CO2e)`, `${baseYear} temel yıl (t CO2e)`], rows: [['Kapsam 1', C.s1, t.s1 / 1000, base ? base.s1 / 1000 : null], ['Kapsam 2, konum bazlı', C.s2, t.s2 / 1000, base ? base.s2 / 1000 : null], ['Kapsam 2, piyasa bazlı', C.s2, t.s2m / 1000, base ? base.s2m / 1000 : null], ['Kapsam 3', C.s3, t.s3 / 1000, base ? base.s3 / 1000 : null], ['Biyojenik CO2', C.s1, t.biogenic / 1000, null]] },
    categorySheet(rows, true, notes),
    { name: 'Enerji', head: ['Kaynak', 'GJ', 'Yenilenebilir'], rows: energy.map(e => [e.name, e.gj, e.ren ? 'Evet' : 'Hayır']) },
    { name: 'Faktörler', head: ['Faktör', 'Kapsam', 'kg CO2e / birim', 'Birim', 'Kaynak', 'Yıl', 'Durum'], rows: used.map(f => [f.name, f.scope, unitEmission(f, s.company.gwp).co2e, f.unit, f.source, f.year, VERIF[f.verification].label]) },
    { name: 'GRI içerik indeksi', head: ['Bildirim', 'Başlık', 'Durum', 'Bölüm'], rows: index.map(d => [d.code, d.title, shown(d), d.where]) },
  ])

  return <Page db={['gri_aciklamalari', 'faaliyetler', 'sirketler']} title="GRI raporu" sub="Rapor güncel verilerle her an yeniden hesaplanır." actions={<><ReportLang />
    <Segmented label="GRI sürümü" value={ed} onChange={edition => update(x => ({ ...x, gri: { ...x.gri, edition } }))} options={[{ value: '2025', label: 'GRI 102 ve 103 (2025)' }, { value: '2016', label: 'GRI 305 ve 302 (2016)' }]} />
    <Button onClick={() => run(exp())}>Excel'e aktar</Button><PrintButton name={`gri-raporu-${year}.pdf`} title={T(`${s.company.name} karbon ve enerji raporu ${year}`)} /></>}>
    <p className="muted noprint">{y25 ? '1 Ocak 2027 ve sonrasında yayımlanan raporlarda GRI 102 ve 103 kullanılır.' : 'GRI 305-1 ile 305-5 ve GRI 302, 1 Ocak 2027’de yerini GRI 102 ve 103’e bırakır. Daha sonra yayımlayacaksanız yeni sürümü seçin.'}</p>
    <article className="report">
      <header className="cover"><p>{s.company.name}</p><h1>Karbon ve enerji raporu {year}</h1><p>GRI {y25 ? '102: İklim Değişikliği 2025 ve GRI 103: Enerji 2025' : '305: Emisyonlar 2016 ve GRI 302: Enerji 2016'} standartlarına atıfla hazırlanmıştır.</p>
        <dl><div><dt>Toplam</dt><dd>{tons(t.total)}<small> t CO₂e</small></dd></div>{([1, 2, 3] as const).map(k => <div key={k}><dt>Kapsam {k}</dt><dd>{tons([t.s1, t.s2, t.s3][k - 1])}</dd></div>)}</dl></header>
      {s.demo && <p className="demoNote">Bu rapor kurgusal örnek verilerle üretilmiştir.</p>}
      {monthsN > 0 && monthsN < 12 && <p className="demoNote">{year} yılının {monthsN} ayına ait veri vardır. Yıllık karşılaştırmalar bu eksiklikle okunmalıdır.</p>}

      <section><h2>1. Kuruluş ve sınırlar</h2><OrgTable />
        <h3>Tesisler, t CO₂e</h3><table><thead><tr><th>Tesis</th><th>Şehir</th>{s.company.consolidation === 'sermaye' && <th className="r">Pay</th>}<th className="r">Kapsam 1</th><th className="r">Kapsam 2</th><th className="r">Kapsam 3</th><th className="r">Toplam</th></tr></thead><tbody>{siteTable.map(({ x, t }) => <tr key={x.id}><td>{x.name}</td><td>{x.city}</td>{s.company.consolidation === 'sermaye' && <td className="r">%{nf(x.share)}</td>}<td className="r">{tons(t.s1)}</td><td className="r">{tons(t.s2)}</td><td className="r">{tons(t.s3)}</td><td className="r">{tons(t.total)}</td></tr>)}</tbody></table>
        {rows.length > 0 && <><div className="keep"><h3>Emisyonun kaynağı, t CO₂e</h3><Legend series={series} /><Sankey {...sk} height={340} /></div><div className="keep"><h3>Aylık seyir, t CO₂e</h3><StackedColumns data={months} series={series} height={220} /></div></>}</section>

      <section><h2>2. Kapsam 1: {SCOPE_TITLE[1]} <span>GRI {C.s1}</span></h2><p>Doğrudan emisyonlar toplamı <b>{tons(t.s1)} t CO₂e</b>. Biyojenik CO₂ ayrıca {tons(t.biogenic)} t olup bu toplama dahil değildir.</p>
        <ScopeReport notes={notes} setNote={setNote} list={scope(1)} total={t.s1} label="Kapsam 1 kategorileri" />
        <h3>Gaz dağılımı, t CO₂e</h3><GasTable gases={t.gases1} /></section>
      <section><h2>3. Kapsam 2: {SCOPE_TITLE[2]} <span>GRI {C.s2}</span></h2><Methods rows={rows} report /><ScopeReport notes={notes} setNote={setNote} list={scope(2)} total={t.s2} label="Kapsam 2 kategorileri" /></section>
      <section><h2>4. Kapsam 3: {SCOPE_TITLE[3]} <span>GRI {C.s3}</span></h2><p>Değer zinciri emisyonları toplamı <b>{tons(t.s3)} t CO₂e</b>.</p><Bars color={SCOPE_COLOR[3]} rows={Object.entries(t.s3cat).map(([k, v]) => ({ key: k, label: `${k}. ${S3_CATEGORIES[+k]}`, value: v / 1000 })).sort((a, b) => b.value - a.value)} />
        {SIDES.map(side => { const list = scope(3).filter(c => onSide(c, side)); return <Fragment key={side}><h3>{side}: {tons(list.reduce((a, c) => a + c.kg, 0))} t CO₂e</h3><ScopeReport notes={notes} setNote={setNote} list={list} total={t.s3} label={`Kapsam 3 ${side}`} /></Fragment> })}
        {buys.share != null && <p>Satın alınan mal ve hizmetler (kategori 1) emisyonunda tedarikçilerden alınan verinin payı {pct(buys.share, 0)}, ortalama faktörlerin payı {pct(1 - buys.share, 0)}. Belgeler 8. bölümde yazılıdır.</p>}
        {empty3.length > 0 && <p className="fine">"Kayıt yok" yazan kategoriler bu toplama dahil değildir.{bare3 > 0 && ` Bunların ${bare3} tanesi için gerekçe belirtilmemiştir.`}</p>}</section>
      <section><h2>5. Emisyon yoğunluğu <span>GRI {C.int}</span></h2>{hasInt ? <table><thead><tr><th>Payda</th><th className="r">Kapsam 1 ve 2</th><th className="r">Kapsam 3</th><th>Birim</th></tr></thead><tbody>
        {prodT > 0 && <tr><td>Üretim, {nf(prodT)} t</td><td className="r">{num((t.s1 + t.s2) / prodT)}</td><td className="r">{num(t.s3 / prodT)}</td><td>kg CO₂e / t ürün</td></tr>}{rev > 0 && <tr><td>Ciro, {nf(rev)} milyon {cur}</td><td className="r">{num((t.s1 + t.s2) / 1000 / rev)}</td><td className="r">{num(t.s3 / 1000 / rev)}</td><td>t CO₂e / milyon {cur}</td></tr>}</tbody></table> : <p className="miss">Üretim miktarı ya da ciro girilmedi.</p>}
        {!!s.products.length && <><h3>Ürün karbon ayak izi, kg CO₂e / birim</h3><table><thead><tr><th>Ürün</th><th className="r">Beşikten kapıya</th><th className="r">Beşikten mezara</th><th>Birim</th></tr></thead><tbody>{s.products.map(p => { const r = computePcf(s, factors, p, year); return <tr key={p.id}><td>{p.name}</td><td className="r">{exact(r.gate)}</td><td className="r">{exact(r.grave)}</td><td>{p.unit}</td></tr> })}</tbody></table><p className="fine">Taşıma, {year} sevkiyatı olan malzeme ve ürünlerde gerçek sevkiyatlardan, olmayanlarda reçetedeki mesafeden hesaplandı.</p></>}</section>
      <section><h2>6. Hedef ve ilerleme <span>GRI {C.red}</span></h2>{base ? <><table><thead><tr><th>t CO₂e</th><th className="r">Temel yıl {baseYear}</th><th className="r">{year}</th><th className="r">Değişim</th>{tgt && <th className="r">Hedef {tgt.year}</th>}</tr></thead><tbody>
        <tr><td>Kapsam 1 ve 2, konum bazlı</td><td className="r">{tons(base.s1 + base.s2)}</td><td className="r">{tons(t.s1 + t.s2)}</td><td className="r">{change(t.s1 + t.s2, base.s1 + base.s2)}</td>{tgt && <td className="r">{tons((base.s1 + base.s2) * (1 - tgt.s12pct / 100))} (−%{nf(tgt.s12pct)})</td>}</tr>
        <tr><td>Kapsam 3</td><td className="r">{tons(base.s3)}</td><td className="r">{tons(t.s3)}</td><td className="r">{change(t.s3, base.s3)}</td>{tgt && <td className="r">{tons(base.s3 * (1 - tgt.s3pct / 100))} (−%{nf(tgt.s3pct)})</td>}</tr></tbody></table>
        {!s.company.baseline && monthsN !== baseMonths && <p className="fine">Temel yılda {baseMonths}, {year} yılında {monthsN} ayın verisi vardır. Değişim bu farkı da içerir.</p>}{!tgt && <p className="miss">Azaltım hedefi girilmedi.</p>}</> : <p className="miss">{baseYear} temel yılı için veri yok.</p>}</section>
      <section><h2>7. Enerji <span>GRI {C.en}, {C.eint}, {C.ered}</span></h2>{energy.length ? <><table><thead><tr><th>Kaynak</th><th>Tür</th><th className="r">GJ</th><th className="r">Pay</th></tr></thead><tbody>{energy.map(e => <tr key={e.name}><td>{e.name}</td><td>{e.kind === 'electricity' ? 'Satın alınan elektrik' : e.kind === 'heat' ? 'Satın alınan ısı' : e.ren ? 'Yenilenebilir yakıt' : 'Yenilenemez yakıt'}</td><td className="r">{nf(e.gj)}</td><td className="r">{pct(e.gj / t.gj)}</td></tr>)}<tr className="total"><td>Toplam</td><td /><td className="r">{nf(t.gj)}</td><td className="r">%100</td></tr></tbody></table>
        <p>{prodT > 0 && <>Enerji yoğunluğu {num(t.gj / prodT)} GJ / t ürün. </>}{baseGj ? <>{baseYear} yılında tüketim {nf(baseGj)} GJ idi; değişim {change(t.gj, baseGj)}.</> : ''}</p><p className="fine">Yakıtlar net kalorifik değerle, elektrik 3,6 GJ/MWh ile çevrildi. Satın alınan elektriğin yenilenebilir payı sözleşme ve sertifikalarla ayrıca açıklanmalıdır.</p></> : <p className="miss">Enerji verisi yok.</p>}</section>
      <section><h2>8. Yöntem ve emisyon faktörleri</h2><p>Emisyon = faaliyet verisi × emisyon faktörü. Yakıtlarda faktör, net kalorifik değer ile CO₂, CH₄ ve N₂O katsayılarından hesaplanır. GRI standartları faktör değeri yayımlamaz, kullanılan faktörlerin kaynağının açıklanmasını ister.</p>
        <FactorTable used={used} />
        {!!unver.length && <p className="demoNote">{unver.map(f => f.name).join(', ')} faktörü ikincil kaynaktandır. Yayımdan önce resmi belgeyle karşılaştırın.</p>}</section>
      <section><h2>9. Kuruluşun açıklamaları</h2>{text.map(d => <div key={d.code} className="narr"><h3>{d.code} {d.title}</h3><textarea className="noprint" rows={3} aria-label={`${d.code} açıklaması`} placeholder="Bu bildirim hesapla üretilemez. Kuruluşunuzun metnini yazın." value={notes[d.code] ?? ''} onChange={e => setNote(d.code, e.target.value)} /><p className="onlyprint">{notes[d.code]?.trim() || 'Bu bildirim için açıklama yapılmamıştır.'}</p></div>)}</section>
      <section><h2>10. Verinin durumu</h2><DataState year={year} /><p>{uncertaintyText(rows, notes)}</p></section>
      <section><h2>GRI içerik indeksi</h2><table><thead><tr><th>Bildirim</th><th>Başlık</th><th>Bölüm</th><th>Durum</th></tr></thead><tbody>{index.map(d => <tr key={d.code}><td>{d.code}</td><td>{d.title}</td><td>{d.where}</td><td><span className={`state ${d.status === 'tam' || notes[d.code]?.trim() ? 'ok' : d.status === 'eksik' ? 'hata' : 'tekrar'}`}>{shown(d)}</span></td></tr>)}</tbody></table></section>
    </article>
  </Page>
}
