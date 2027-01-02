import { useEffect, useMemo, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { unknownPlates } from '../../engine/arac'
import { computeRows, sumRows } from '../../engine/calc'
import { checkData } from '../../engine/guven'
import { needsYou } from '../../scheduler'
import { computeCbam } from '../../engine/cbam'
import { computeFlow } from '../../engine/flow'
import { countRecords } from '../../engine/master'
import { computePcf } from '../../engine/product'
import { expiring, purchaseShare, sentState } from '../../engine/tedarikci'
import { currentPeriod } from '../../engine/sync'
import { isBlank } from '../../data/ornek'
import { SampleOffer } from './Sample'
import { OpenCompany, useCompanies } from './Database'
import { Refresh } from '../Refresh'
import { exact, go, loadForms, monthName, nf, num, pct, tons, update, useApp, useFactors, useForms, type PageId } from '../../store'
import { YearRings } from '../charts'
import { Panel, SCOPE_COLOR } from '../kit'

function Tile({ page, id, title, sub, value, unit, children, wide }: { page: PageId; id?: string; title: string; sub: string; value?: string; unit?: string; children?: ReactNode; wide?: boolean }) {
  return <button type="button" className={`tile ${wide ? 'w2' : ''}`} onClick={() => go(page, id)}>
    <strong>{title}</strong><span>{sub}</span>
    <div className="t-body">{children}</div>
    {value !== undefined && <div className="t-val"><b>{value}</b>{unit && <i>{unit}</i>}</div>}
  </button>
}
/** Kapsam paylarını tek çubukta gösterir */
export const ScopeBar = ({ v }: { v: [number, number, number] }) => {
  const t = v[0] + v[1] + v[2]
  return <span className="scopebar" aria-hidden>{v.map((x, i) => x > 0 && <i key={i} style={{ flexGrow: x / t, background: SCOPE_COLOR[(i + 1) as 1] }} />)}</span>
}

export function HomePage() {
  const s = useApp(), factors = useFactors(), year = s.company.year
  const d = useMemo(() => {
    const rows = computeRows(s, factors, { year }), freight = rows.reduce((a, r) => a + (r.shipmentId ? r.kg : 0), 0), t = sumRows(rows), prev = sumRows(computeRows(s, factors, { year: year - 1 }))
    const months = Array.from({ length: 12 }, (_, m) => ({ label: monthName(m), value: rows.reduce((a, r) => +r.activity.period.slice(5) === m + 1 ? a + r.kg / 1000 : a, 0) }))
    const have = new Set(rows.map(r => r.activity.period))
    const prevSame = sumRows(computeRows(s, factors, { year: year - 1 }).filter(r => have.has(`${year}${r.activity.period.slice(4)}`)))
    return { buys: purchaseShare(rows), freight, t, prev, months, count: have.size, delta: prevSame.total ? t.total / prevSame.total - 1 : null }
  }, [s, factors, year])
  const flow = s.flows[0], fr = useMemo(() => flow && computeFlow(s, flow, factors, s.company.gwp), [s, factors, flow])
  const product = s.products[0], pcf = product && computePcf(s, factors, product, year)
  const cbam = useMemo(() => computeCbam(s, factors, year), [s, factors, year])
  const unverified = new Set(s.activities.map(a => a.factorId).filter(id => factors.get(id)?.verification === 'ikincil')).size
  const bare = s.materials.filter(m => !factors.has(m.factorId)).length
  // Bu yıl boşsa verisi olan en yakın yıla geçiş önerilir
  const other = d.count ? undefined : [...new Set(s.activities.map(a => +a.period.slice(0, 4)))].sort((a, b) => Math.abs(a - year) - Math.abs(b - year) || b - a)[0]
  const news = useForms().items.filter(x => sentState(x, Date.now()) === 'geldi').length
  useEffect(() => { void loadForms().catch(() => {}) }, [])
  const due = expiring(factors, currentPeriod(new Date())).length
  const lost = useMemo(() => unknownPlates(s, factors, year).length, [s, factors, year])
  const open = useMemo(() => checkData(s, factors, year, currentPeriod(new Date())).filter(x => !x.accepted && x.level !== 'bilgi'), [s, factors, year]), bad = open.filter(x => x.level === 'hata').length
  const missing = 12 - d.count, attention = needsYou(s.connections)

  const { list, load } = useCompanies(), blank = isBlank(s)
  useEffect(() => { if (blank) void load().catch(() => {}) }, [blank, load])

  return <div className="home">
    <section className="hero">
      <div>
        <p>{year} yılı toplam emisyon</p>
        <h1>{tons(d.t.total)} <small>t CO₂e</small></h1>
        <dl>{([1, 2, 3] as const).map(k => <div key={k}><dt><i style={{ background: SCOPE_COLOR[k] }} />Kapsam {k}</dt><dd>{tons([d.t.s1, d.t.s2, d.t.s3][k - 1])}</dd></div>)}</dl>
        <p className="line">{d.delta != null && <>{year - 1} yılının aynı aylarına göre <b>{d.delta <= 0 ? pct(-d.delta) + ' azaldı' : pct(d.delta) + ' arttı'}</b>. </>}
          {d.count === 0 ? 'Bu yıl için henüz veri girilmedi.' : missing > 0 ? `${missing} ayda hiç kayıt yok.` : '12 ayda da kayıt var.'}</p>
        {d.count > 0 && <p className="line"><button type="button" className="linkish" onClick={() => go('kontrol')}>{bad ? `Veri kontrolünde ${nf(bad)} madde düzeltilmeli, toplam eksik ya da yanlış olabilir` : open.length ? `Veri kontrolünde ${nf(open.length)} maddeye bakılmalı` : 'Veri kontrolünde açık sorun yok'}</button></p>}
        {!!lost && <p className="line"><button type="button" className="linkish" onClick={() => go('filo', 'sor')}>{nf(lost)} aracın sahipliği eksik, toplam tamamlanmadı</button></p>}
        <button type="button" className="btn lime" onClick={() => go(d.count ? 'pano' : 'aktarim')}>{d.count ? 'Panoyu aç' : 'Excel ile veri aktar'}<ArrowRight size={16} /></button>
        <Refresh dark tables={['faaliyetler', 'emisyon_faktorleri', 'urunler', 'cbam_mallari']} />
      </div>
      <figure><YearRings months={d.months} year={year} /><figcaption>{d.t.total > 0 ? 'Yıl halkası. Her halka bir ay, kalınlığı o ayın emisyonu.' : 'Yıl halkası. Veri girdikçe her ay bir halka olur, kalınlığı o ayın emisyonunu gösterir.'}</figcaption>
        {other && <button type="button" className="linkish" onClick={() => update(x => ({ ...x, company: { ...x.company, year: other } }))}>{other} yılının halkasını göster</button>}</figure>
    </section>

    {blank && !!list?.length && <Panel title="Supabase'de kayıtlı şirketiniz var" sub="Açtığınızda bütün ekranlar oradaki tablolardan dolar."><div className="actions">{list.slice(0, 5).map(r => <OpenCompany key={r.id} row={r} kind="primary" label={`${r.ad ?? 'Adsız kuruluş'}, ${nf(r.kayit)} kayıt`} />)}</div></Panel>}
    {blank && <Panel title="Önce bir örnekle deneyin" sub="Kurgusal bir alüminyum üreticisinin ana verileri ve on iki aylık verisiyle süreci baştan sona yürütün. Bütün rakamlar uydurmadır."><SampleOffer /></Panel>}
    <h2>Ürün ve süreç</h2>
    <div className="tiles">
      <Tile page="akis" title="Enerji akışı" sub={flow ? flow.name : 'Üretim hattını sürükle bırak ile kurun'} wide value={flow ? tons(fr!.allocated) : nf(0)} unit={flow ? `t CO₂e, ${flow.nodes.filter(n => n.kind === 'sayac').length} sayaçla dağıtıldı` : 'akış tanımlı'}>
        <svg viewBox="0 0 300 70" className="miniflow" aria-hidden><path d="M20 35H70C95 35 90 14 115 14H270M70 35C95 35 90 56 115 56H190C205 56 200 42 215 42H270M190 56C205 56 200 64 215 64H270" /><circle cx="20" cy="35" r="9" /><circle cx="130" cy="14" r="6" /><circle cx="130" cy="56" r="6" /><rect x="262" y="7" width="14" height="14" rx="3" /><rect x="262" y="35" width="14" height="14" rx="3" /><rect x="262" y="57" width="14" height="14" rx="3" /></svg>
      </Tile>
      <Tile page="urun" title="Ürün ayak izi" sub={product ? product.name : 'Beşikten kapıya ve mezara'} value={pcf ? exact(pcf.gate) : '0'} unit={product ? `kg CO₂e / ${product.unit}, beşikten kapıya` : 'ürün'} />
      <Tile page="cbam" title="CBAM" sub={cbam.length ? cbam[0].productName : 'AB ihracatı için gömülü emisyon'} value={cbam.length ? num(cbam[0].seeRelevant) : '0'} unit={cbam.length ? 't CO₂e / t ürün' : 'ürün'} />
    </div>
    <h2>Taşıma</h2>
    <div className="tiles">
      <Tile page="tasima" title="Taşıma özeti" sub="Güzergâh, nakliyeci ve taşıma yoluna göre" wide value={tons(d.freight)} unit={`t CO₂e, ${year}`} />
      <Tile page="sevkiyat" title="Sevkiyatlar" sub="SAP'den, Excel'den ya da elle" value={nf(s.shipments.filter(x => x.date.startsWith(String(year))).length)} unit={`sevkiyat, ${year}`} />
      <Tile page="filo" title="Araçlar ve yakıt" sub={lost ? `${nf(lost)} plakanın sahipliği eksik` : 'Öz mal, kiralık ve nakliyeci araçları'} value={nf(s.trucks.length)} unit="araç" />
      <Tile page="tasimaveri" title="Güzergâhlar" sub="Güzergâh, nakliyeci, araç tipi" value={nf(s.routes.length)} unit="güzergâh" />
    </div>
    <h2>Veri</h2>
    <div className="tiles">
      <Tile page="faaliyet" title="Faaliyet verileri" sub="Yakıt, elektrik, malzeme, atık" value={nf(s.activities.filter(a => a.period.startsWith(String(year))).length)} unit={`kayıt, ${year}`} />
      <Tile page="aktarim" title="Excel aktarımı" sub="Dosyayı yükleyin, sütunları eşleyin" value={nf(s.batches.length)} unit="aktarım" />
      <Tile page="tedarikci" title="Tedarikçi verisi" sub={news ? `${nf(news)} tedarikçi cevabı onayınızı bekliyor` : 'Form gönderin, dönen değerleri onaylayın'} value={d.buys.share == null ? nf(s.customFactors.filter(f => f.supplier).length) : pct(d.buys.share, 0)} unit={due ? `${d.buys.share == null ? 'onaylı değer' : 'gerçek veri'}, ${nf(due)} belgenin süresi doluyor` : d.buys.share == null ? 'onaylı değer' : 'satın almada gerçek veri'} />
      <Tile page="baglanti" title="Sistem bağlantıları" sub="SAP MII, OData, REST" value={nf(s.connections.length)} unit={attention ? `bağlantı, ${attention} tanesi sizi bekliyor` : 'bağlantı'} />
      <Tile page="anaveri" title="Ana veri kayıtları" sub="Tesis, ürün, malzeme, sayaç, tedarikçi, ekipman" value={nf(countRecords(s))} unit={bare ? `kayıt, ${bare} malzemenin faktörü eksik` : 'kayıt'} />
      <Tile page="faktor" title="Emisyon faktörleri" sub="IPCC, DEFRA ve kendi değerleriniz" value={nf(unverified)} unit="kullanılan faktör doğrulanmalı" />
    </div>
    <h2>Raporlama</h2>
    <div className="tiles">
      <Tile page="pano" title="Karbon panosu" sub="Sankey, aylık seyir, kapsamlar" wide><ScopeBar v={[d.t.s1, d.t.s2, d.t.s3]} /></Tile>
      <Tile page="gri" title="GRI raporu" sub="GRI 102 ve 103, ya da 305 ve 302" value={String(year)} unit="raporlama yılı" />
      <Tile page="iso" title="ISO 14064-1" sub="Aynı kayıtlar, altı ISO kategorisinde" value={String(year)} unit="raporlama yılı" />
      <Tile page="kontrol" title="Veri kontrolü" sub="Eksik, çift ve olağan dışı kayıtlar, yıl onayı" value={nf(open.length)} unit="açık madde" />
      <Tile page="kurulus" title="Kuruluş ayarları" sub="Hesap sınırı, hedef, yedek" value={String(s.company.baseYear)} unit="temel yıl" />
    </div>
  </div>
}
