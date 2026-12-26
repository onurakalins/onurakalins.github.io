import { useEffect, useMemo, useState } from 'react'
import { FileDown, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { computeRows, unitEmission } from '../../engine/calc'
import { fold } from '../../engine/importer'
import { resolveMaterial } from '../../engine/master'
import { currentPeriod } from '../../engine/sync'
import { approve, buildForm, checkDraft, DOCS, effect, emptyDraft, expiring, isBought, materialsOf, purchaseShare, readAnswer, readForm, relink, validity, webForm, withdraw, type Check, type Draft, type FormLang, type SentForm, type Validity } from '../../engine/tedarikci'
import type { Factor, Partner } from '../../engine/types'
import { readWorkbook, saveForm } from '../../excel'
import { exact, factorMap, getState, go, loadForms, native, nf, num, pct, periodLabel, run, tons, toast, uid, update, useApp, useFactors, useForms, type ApiAccess } from '../../store'
import { Button, Empty, LongTable, Modal, Notes, Num, NumInput, Page, Panel, Segmented, Select, Text } from '../kit'
import { API_DAYS, ApiModal, ApiPanel, ConnectModal, DAYS, FixModal, LinkModal, SentPanel, saveApi, sendForm, type Sent } from './WebForms'

const STATE: Record<Validity, [string, string]> = { gecerli: ['ok', 'Geçerli'], doluyor: ['tekrar', 'Süresi doluyor'], doldu: ['hata', 'Süresi doldu'], baslamadi: ['tekrar', 'Henüz başlamadı'] }
const CHECK: Record<Check['status'], [string, string]> = { hazir: ['ok', 'Hazır'], kontrol: ['tekrar', 'Gözden geçirin'], hata: ['hata', 'Eksik'], ayni: ['ok', 'Zaten onaylı'] }
const ORDER: Check['status'][] = ['hata', 'kontrol', 'hazir', 'ayni']
const span = (from: string, to?: string) => to ? `${periodLabel(from)} – ${periodLabel(to)}` : `${periodLabel(from)} ve sonrası`

export function Suppliers() {
  const s = useApp(), factors = useFactors(), year = s.company.year, now = currentPeriod(new Date())
  const [over, setOver] = useState(false), [form, setForm] = useState<string | null>(null), [review, setReview] = useState<{ name: string; drafts: Draft[]; blank: string[]; web?: SentForm } | null>(null), [link, setLink] = useState<Sent | null>(null), [connect, setConnect] = useState(false), [api, setApi] = useState<ApiAccess | null>(null), [q, setQ] = useState('')
  const rows = useMemo(() => computeRows(s, factors, { year }).filter(r => r.scope === 3 && r.factor.s3cat === 1), [s, factors, year]), share = purchaseShare(rows)
  const values = useMemo(() => s.customFactors.filter(f => f.supplier).sort((a, b) => a.name.localeCompare(b.name, 'tr') || b.supplier!.from.localeCompare(a.supplier!.from)), [s.customFactors])
  const late = useMemo(() => relink(s, factors).count, [s, factors]), due = expiring(factors, now), used = useMemo(() => { const m = new Map<string, number>(); for (const a of s.activities) m.set(a.factorId, (m.get(a.factorId) ?? 0) + 1); return m }, [s.activities])
  const list = useMemo(() => {
    const mats = new Map(s.materials.map(m => [m.id, m])), kg = new Map<string, { all: number; real: number }>()
    for (const r of rows) { const p = r.activity.partnerId ?? mats.get(r.activity.materialId ?? '')?.partnerId ?? '', o = kg.get(p) ?? { all: 0, real: 0 }; o.all += r.kg; if (r.factor.supplier) o.real += r.kg; kg.set(p, o) }
    return { rest: kg.get('')?.all ?? 0, partners: s.partners.map(p => ({ p, n: materialsOf(s, factors, p.id).length, v: values.filter(f => f.supplier!.partnerId === p.id && ['gecerli', 'doluyor'].includes(validity(f, now))).length, ...(kg.get(p.id) ?? { all: 0, real: 0 }) })).sort((a, b) => b.all - a.all || b.n - a.n) }
  }, [s, factors, rows, values, now])
  const shown = list.partners.filter(x => !q || fold(`${x.p.code} ${x.p.name}`).includes(fold(q)))
  const open = async (f?: File) => { if (!f) return; const st = getState(), r = readForm(await readWorkbook(f), st, factorMap(st), uid, f.name); if (!r.drafts.length) return toast(`${f.name}: form doldurulmamış, değer bulunamadı`, 'hata'); setReview({ name: f.name, ...r }) }
  useEffect(() => { run(loadForms()) }, [])
  const openAnswer = (x: SentForm) => { try { const st = getState(), r = readAnswer(x, st, factorMap(st), uid); if (!r.drafts.length) { toast(`${x.form.partner.name} hiçbir malzeme için değer vermedi. Ortalama faktör kullanılmaya devam eder.`); void native!.forms.seen(x.id).then(loadForms); return } setReview({ name: `${x.form.partner.name}, ${x.api ? 'API' : 'internet formu'}${r.by ? `. ${x.api ? 'Gönderen' : 'Dolduran'}: ${r.by}` : ''}`, drafts: r.drafts, blank: r.blank, web: x }) } catch (e) { toast((e as Error).message, 'hata') } }
  const remove = (f: Factor) => { if (!withdraw(s, factors, f.id)) return toast('Bu değeri kullanan kayıtların döneceği ortalama faktör yok. Önce malzemeye emisyon faktörü seçin.', 'hata'); update(x => withdraw(x, factorMap(x), f.id) ?? x, 'Tedarikçi değeri kaldırıldı') }
  if (review) return <Review key={review.web?.id ?? review.name} {...review} onClose={() => setReview(null)} onSent={x => { setReview(null); setLink(x) }} />
  return <Page db={['emisyon_faktorleri', 'tedarikciler', 'malzemeler', 'faaliyetler']} title="Tedarikçi verisi" sub="Tedarikçiye form gönderin, dönen değerleri onaylayın. Alımlar ortalama faktör yerine bu değerlerle hesaplanır." actions={<><Button icon={<Plus size={16} />} disabled={!s.partners.length || !s.materials.length} onClick={() => setReview({ name: 'Elle eklenen değer', drafts: [], blank: [] })}>Belgeyi elle gir</Button><Button kind="primary" icon={<FileDown size={16} />} disabled={!s.partners.length} onClick={() => setForm('')}>Form oluştur</Button></>}>
    {!s.partners.length ? <Panel><Empty title="Önce tedarikçileri ekleyin" action={<Button kind="primary" onClick={() => go('anaveri', 'tedarikci')}>Tedarikçilere git</Button>}>Tedarikçileri ana veriye ekleyin ya da SAP'den çekin, malzemelere bağlayın.</Empty></Panel> : <>
      <label className={`drop slimdrop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); run(open(e.dataTransfer.files[0])) }}>
        <Upload size={26} aria-hidden /><strong>Tedarikçiden dönen formu buraya bırakın ya da seçin</strong><span>Değerler siz onaylamadan hesaba girmez.</span>
        <input type="file" accept=".xlsx" onChange={e => { run(open(e.target.files?.[0])); e.target.value = '' }} /></label>
      <SentPanel onReview={openAnswer} onLink={setLink} onConnect={() => setConnect(true)} />
      <ApiPanel onShow={setApi} />
      {!!due.length && <Notes items={[{ level: 'uyari', text: `${due.map(f => `${f.name} (${periodLabel(f.supplier!.to!)})`).slice(0, 4).join(', ')}${due.length > 4 ? ` ve ${nf(due.length - 4)} belge daha` : ''}: belgenin süresi doldu ya da dolmak üzere. Sonraki aylar ortalama faktörle hesaplanır, tedarikçiden yenisini isteyin.` }]} />}
      {late > 0 && <Panel title={`${nf(late)} alım kaydı tedarikçi değerine geçebilir`} sub="Bu kayıtlar ortalama faktörle duruyor, tedarikçilerinin onaylı değeri var." actions={<Button kind="primary" onClick={() => update(x => relink(x, factorMap(x)).state, `${nf(late)} kayıt tedarikçi değerine geçti`)}>Kayıtlara uygula</Button>}>{null}</Panel>}
      <Panel title={`Satın alma emisyonu, ${year}`} sub="Kategori 1: satın alınan mal ve hizmetler">
        {share.share == null ? <p className="muted">{year} yılında satın alma kaydı yok.</p> : <>
          <p className="big">{pct(share.share, 0)}<small> tedarikçi verisiyle</small></p>
          <span className="sharebar" role="img" aria-label={`Tedarikçi verisi ${tons(share.real)} t, ortalama faktör ${tons(share.total - share.real)} t`}><i style={{ flexGrow: share.share }} /><i style={{ flexGrow: 1 - share.share }} /></span>
          <p className="muted">Toplam {tons(share.total)} t CO₂e. {tons(share.real)} t tedarikçi verisiyle, {tons(share.total - share.real)} t ortalama faktörle hesaplandı.{list.rest > 0 && ` ${tons(list.rest)} t alımın tedarikçisi belli değil.`}</p></>}</Panel>
      <Panel title="Tedarikçiler" sub="Emisyonu en yüksek olandan başlayın" actions={list.partners.length > 8 && <input aria-label="Tedarikçi ara" placeholder="Ara" value={q} onChange={e => setQ(e.target.value)} />}>
        <LongTable label="Tedarikçiler" rows={shown} head={<><th>Tedarikçi</th><th className="r">Malzeme</th><th className="r">{year}, t CO₂e</th><th className="r">Tedarikçi verisi</th><th>Durum</th><th /></>} row={({ p, n, v, all, real }) => <tr key={p.id}>
          <td>{p.name}<small>{[p.code, p.country].filter(Boolean).join(' · ')}</small></td><td className="r">{nf(n)}</td><td className="r">{all ? tons(all) : ''}</td><td className="r">{all > 0 ? pct(real / all, 0) : ''}</td>
          <td>{v ? <span className="state ok">{nf(v)} geçerli değer</span> : n ? <span className="state tekrar">Değer yok</span> : <span className="muted">Malzemesi yok</span>}</td>
          <td className="r"><Button aria-label={`${p.name} için form oluştur`} onClick={() => setForm(p.id)}>Form oluştur</Button></td></tr>} /></Panel>
      <Panel title="Onaylı değerler" sub="Onaylanan değer değişmez. Yeni belge geçerli olduğu aydan başlar, önceki aylar eski değerini korur.">
        {!values.length ? <Empty title="Henüz onaylı değer yok">Tedarikçiye form gönderin ya da elinizdeki EPD belgesini elle girin.</Empty> :
          <LongTable label="Onaylı değerler" rows={values} head={<><th>Malzeme</th><th className="r">kg CO₂e</th><th className="r">Ortalama</th><th>Geçerlilik</th><th>Belge</th><th className="r">Kayıt</th><th /></>} row={f => {
            const x = f.supplier!, m = s.materials.find(o => o.id === x.materialId), p = s.partners.find(o => o.id === x.partnerId), st = validity(f, now), avg = m && resolveMaterial(m, factors), v = unitEmission(f, s.company.gwp).co2e
            return <tr key={f.id}><td>{m?.name ?? f.name}<small>{p?.name}</small></td><td className="r">{exact(v)}<small>/ {f.unit}</small></td><td className="r">{avg?.factor ? exact(avg.rate * unitEmission(avg.factor, s.company.gwp).co2e) : ''}</td>
              <td><span className={`state ${STATE[st][0]}`}>{STATE[st][1]}</span><small>{span(x.from, x.to)}</small></td><td>{f.source}<small>{[x.calc, x.boundary === 'kismi' ? 'Beşikten kapıya değil' : '', x.transport ? 'Nakliye dahil' : ''].filter(Boolean).join('. ')}</small></td><td className="r">{nf(used.get(f.id) ?? 0)}</td>
              <td className="r"><Button kind="ghost" aria-label={`${f.name} değerini kaldır`} title="Kaldır: kayıtlar ortalama faktöre döner" icon={<Trash2 size={15} />} onClick={() => remove(f)} /></td></tr>
          }} />}</Panel></>}
    {form !== null && <FormModal start={form} onClose={() => setForm(null)} onSent={x => { setForm(null); setLink(x) }} onApi={x => { setForm(null); setApi(x) }} onConnect={() => { setForm(null); setConnect(true) }} />}
    {api && <ApiModal api={api} onClose={() => setApi(null)} />}
    {link && <LinkModal sent={link} onClose={() => setLink(null)} />}
    {connect && <ConnectModal onClose={() => setConnect(false)} />}
  </Page>
}

function FormModal({ start, onClose, onSent, onApi, onConnect }: { start: string; onClose: () => void; onSent: (s: Sent) => void; onApi: (a: ApiAccess) => void; onConnect: () => void }) {
  const { url: web, keys } = useForms(), [way, setWay] = useState<'web' | 'excel' | 'api'>(web ? 'web' : 'excel'), [days, setDays] = useState('30'), [term, setTerm] = useState('365'), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const s = useApp(), factors = useFactors(), [id, setId] = useState(start || s.partners[0].id), [year, setYear] = useState<number | null>(s.company.year), [q, setQ] = useState('')
  const abroad = (p?: Partner) => !!p?.country && !/^(tr|tur|turkiye|turkey)$/.test(fold(p.country))
  const [lang, setLang] = useState<FormLang>(() => abroad(s.partners.find(p => p.id === (start || s.partners[0].id))) ? 'en' : 'tr')
  const held = way === 'api' ? keys.find(k => k.form.partner.code === s.partners.find(p => p.id === id)?.code) : undefined
  const own = useMemo(() => { const c = new Set(held?.form.mats.map(m => m.code)); return new Set([...materialsOf(s, factors, id).map(m => m.id), ...s.materials.filter(m => c.has(m.code)).map(m => m.id)]) }, [s, factors, id, held]), [mine, setMine] = useState<Record<string, boolean>>({})
  const on = (m: string) => mine[m] ?? own.has(m), all = s.materials.filter(m => isBought(m, factors)), picked = all.filter(m => on(m.id))
  const list = all.filter(m => !q || fold(`${m.code} ${m.name}`).includes(fold(q))).sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id))), p = s.partners.find(x => x.id === id)!
  const save = async () => { await saveForm(`tedarikci-formu-${fold(p.code || p.name).replace(/[^a-z0-9]+/g, '-')}-${year}.xlsx`, buildForm(s, id, picked, year ?? s.company.year, lang)); onClose() }
  const send = async () => { setBusy(true); try { onSent(await sendForm(webForm(s, id, picked, year ?? s.company.year, lang, note), days)) } finally { setBusy(false) } }
  const sendApi = async () => { setBusy(true); try { onApi(await saveApi(webForm(s, id, picked, year ?? s.company.year, lang), term)) } finally { setBusy(false) } }
  return <Modal title="Tedarikçi formu oluştur" onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button>{way !== 'excel' && !web ? <Button kind="primary" onClick={onConnect}>İnternet formunu bağla</Button> : <Button kind="primary" disabled={!picked.length || !year || busy} onClick={() => run(way === 'web' ? send() : way === 'api' ? sendApi() : save())}>{!picked.length ? 'Malzeme seçin' : way === 'api' ? busy ? 'Hazırlanıyor' : held ? `${nf(picked.length)} malzemeyle anahtarı güncelle` : `${nf(picked.length)} malzemeyle anahtar oluştur` : way === 'web' ? busy ? 'Hazırlanıyor' : `${nf(picked.length)} malzemeyle bağlantı hazırla` : `${nf(picked.length)} malzemeyle formu kaydet`}</Button>}</>}>
    {native && <div className="field way"><Segmented label="Gönderme yolu" value={way} onChange={setWay} options={[{ value: 'web', label: 'İnternet bağlantısı' }, { value: 'excel', label: 'Excel dosyası' }, { value: 'api', label: 'API' }]} /></div>}
    <div className="form"><Select label="Tedarikçi" span={2} value={id} onChange={v => { setId(v); setMine({}); setLang(abroad(s.partners.find(x => x.id === v)) ? 'en' : 'tr') }} options={s.partners.map(x => ({ value: x.id, label: `${x.code} ${x.name}` }))} />
      {way !== 'api' && <Num year label="Yıl" value={year} onChange={setYear} nullable />}<div className="field"><label>{way === 'api' ? 'Kılavuzun dili' : 'Formun dili'}</label><Segmented label={way === 'api' ? 'Kılavuzun dili' : 'Formun dili'} value={lang} onChange={setLang} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'İngilizce' }]} /></div>
      <Text label="Malzemeler" span={2} value={q} onChange={setQ} placeholder="Ara" hint="Bu tedarikçiye bağlı olanlar seçili gelir. Yakıtlar listede yoktur, yanma emisyonu Kapsam 1'de hesaplanır." /></div>
    <div className="checks">{list.slice(0, 200).map(m => <label key={m.id} className="check"><input type="checkbox" checked={on(m.id)} onChange={e => setMine({ ...mine, [m.id]: e.target.checked })} /><span>{m.name} <small className="muted">{m.code} · {m.unit}</small></span></label>)}{!list.length && <p className="muted">Malzeme bulunamadı.</p>}</div>
    {list.length > 200 && <p className="muted">{nf(list.length)} malzemeden ilk 200'ü listede. Kalanı aramayla bulun.</p>}
    {way === 'excel' ? <p className="muted">Dosyayı tedarikçiye e-postayla gönderin. Doldurup gönderdiğinde bu ekrana bırakın.</p> : web && way === 'api' ? <div className="form"><Select label="Anahtarın süresi" value={term} onChange={setTerm} options={API_DAYS} /><p className="muted">{held ? 'Bu tedarikçinin anahtarı var. Anahtar değişmez, malzeme listesi ve süresi yenilenir.' : 'Tedarikçinin sistemi değerleri bu anahtarla kendisi gönderir.'}</p></div> : web ? <div className="form"><Select label="Geçerlilik" value={days} onChange={setDays} options={DAYS} /><Text label="Tedarikçiye not" value={note} onChange={setNote} placeholder="İsteğe bağlı" /></div>
      : <p className="muted">Tedarikçinin internetten göndermesi için önce Supabase projenizi bir kez bağlayın.</p>}</Modal>
}

function Review({ name, drafts: first, blank, web, onClose, onSent }: { name: string; drafts: Draft[]; blank: string[]; web?: SentForm; onClose: () => void; onSent: (s: Sent) => void }) {
  const [fix, setFix] = useState(false), linked = !!useForms().url
  const s = useApp(), factors = useFactors(), now = currentPeriod(new Date()), manual = !first.length
  const [drafts, setDrafts] = useState(first), [mine, setMine] = useState<Record<string, boolean>>({}), [edit, setEdit] = useState<Draft | null>(manual ? emptyDraft(uid(), s.company.year) : null)
  const list = useMemo(() => drafts.map(d => ({ d, c: checkDraft(s, factors, d, now) })).sort((a, b) => ORDER.indexOf(a.c.status) - ORDER.indexOf(b.c.status)), [drafts, s, factors, now])
  const can = (c: Check) => c.status === 'hazir' || c.status === 'kontrol', on = (x: { d: Draft; c: Check }) => can(x.c) && (mine[x.d.key] ?? x.c.status === 'hazir')
  const picks = list.filter(on), at = useMemo(() => new Date().toISOString(), [])
  const fx = useMemo(() => { let i = 0; const b = approve(s, factors, picks.map(x => ({ draft: x.d, co2e: x.c.co2e! })), () => `t${i++}`, at); return effect(s, b, factors, factorMap(b)) }, [s, factors, list, mine])
  const save = () => { update(x => approve(x, factorMap(x), picks.map(p => ({ draft: p.d, co2e: p.c.co2e! })), uid, new Date().toISOString()), `${nf(picks.length)} tedarikçi değeri onaylandı`, { src: name }); if (web) run(native!.forms.seen(web.id).then(loadForms)); onClose() }
  const wait = list.filter(x => x.c.status === 'kontrol' && !on(x)).length
  return <Page title={manual ? 'Belgeyi elle gir' : 'Dönen formu inceleyin'} sub={manual ? undefined : name} actions={<><Button onClick={onClose}>Vazgeç</Button>{web && linked && <Button onClick={() => setFix(true)}>Düzeltme iste</Button>}<Button kind="primary" disabled={!picks.length} onClick={save}>{picks.length ? `${nf(picks.length)} değeri onayla` : 'Onayla'}</Button></>}>
    <Panel title="Gelen değerler" sub={fx.count ? `Geçerli olduğu aylardaki ${nf(fx.count)} alım kaydı bu değerlere geçer: ${exact(fx.before / 1000)} t yerine ${exact(fx.after / 1000)} t CO₂e` : 'Bu değerlerle değişecek kayıtlı alım yok. Sonraki aktarımlarda kullanılır.'} actions={<Button icon={<Plus size={15} />} onClick={() => setEdit(emptyDraft(uid(), s.company.year))}>Değer ekle</Button>}>
      <Notes items={[...(wait ? [{ level: 'uyari' as const, text: `${nf(wait)} değeri gözden geçirin. Doğruysa kutusunu işaretleyin.` }] : []), ...(blank.length ? [{ level: 'bilgi' as const, text: `Boş bırakılan ${nf(blank.length)} malzeme ortalama faktörle hesaplanır: ${blank.slice(0, 5).join(', ')}${blank.length > 5 ? '…' : ''}` }] : [])]} />
      {!list.length ? <Empty title="Değer eklenmedi">"Değer ekle" ile belgedeki bilgileri girin.</Empty> : <div className="scroll"><table className="fmap"><thead><tr><th aria-label="Onayla" /><th>Malzeme</th><th className="r">Gelen değer</th><th className="r">Ortalama</th><th className="r">Fark</th><th>Belge ve geçerlilik</th><th>Durum</th><th /></tr></thead><tbody>{list.map(x => {
        const { d, c } = x, m = s.materials.find(o => o.id === d.materialId), p = s.partners.find(o => o.id === d.partnerId), k = c.co2e != null && c.average ? c.co2e / c.average - 1 : null
        return <tr key={d.key}><td><input type="checkbox" aria-label={`${m?.name ?? d.label} değerini onayla`} checked={on(x)} disabled={!can(c)} onChange={e => setMine({ ...mine, [d.key]: e.target.checked })} /></td>
          <td>{m?.name ?? d.label}<small>{p?.name ?? d.partnerText}</small></td><td className="r">{c.co2e == null ? '' : <>{exact(c.co2e)}<small>kg CO₂e / {m?.unit}</small></>}</td><td className="r">{c.average ? exact(c.average) : ''}</td><td className="r">{k == null ? '' : `${k < 0 ? '−' : '+'}${pct(Math.abs(k), 0)}`}</td>
          <td>{d.prod ? 'Üretim verisinden hesap' : [d.docType, d.docNo].filter(Boolean).join(' ') || 'Belge yok'}<small>{d.from ? span(d.from, d.to || undefined) : ''}{d.verifier ? `, ${d.verifier}` : ''}</small></td>
          <td className="why"><span className={`state ${CHECK[c.status][0]}`}>{CHECK[c.status][1]}</span>{c.notes.map((n, i) => <small key={i} className={n.level}>{n.text}</small>)}</td>
          <td className="r"><Button kind="ghost" aria-label={`${m?.name ?? d.label} değerini düzelt`} title="Düzelt" icon={<Pencil size={15} />} onClick={() => setEdit(d)} /></td></tr> })}</tbody></table></div>}
    </Panel>
    {fix && <FixModal item={web!} onClose={() => setFix(false)} onSent={onSent} />}
    {edit && <DraftForm value={edit} onClose={() => { setEdit(null); if (!drafts.length) onClose() }} onSave={d => { setDrafts(drafts.some(x => x.key === d.key) ? drafts.map(x => x.key === d.key ? d : x) : [...drafts, d]); setEdit(null) }} />}
  </Page>
}

const PER = (unit: string) => [...new Set([`kg CO2e / ${unit}`, `t CO2e / ${unit}`, 'kg CO2e / kg', 'kg CO2e / t', 't CO2e / t'])].map(v => ({ value: v, label: v.replace('CO2e', 'CO₂e') }))
function DraftForm({ value, onClose, onSave }: { value: Draft; onClose: () => void; onSave: (d: Draft) => void }) {
  const s = useApp(), factors = useFactors(), [d, setD] = useState<Draft>(value), set = (p: Partial<Draft>) => setD({ ...d, problems: [], ...p })
  const mats = s.materials.filter(m => isBought(m, factors) || m.id === d.materialId), m = s.materials.find(x => x.id === d.materialId), c = checkDraft(s, factors, d, currentPeriod(new Date())), per = PER(m?.unit ?? 't')
  const raws = useMemo(() => [...factors.values()].filter(f => !f.supplier && f.scope === 3 && f.s3cat === 1).map(f => ({ value: f.id, label: `${f.name} (${f.unit})` })), [factors]), pr = d.prod
  const input = (key: string, x: { qty?: number; factorId?: string }) => set({ prod: { ...pr!, inputs: pr!.inputs.map(i => i.key === key ? { ...i, ...x } : i) } })
  return <Modal wide title={m ? m.name : 'Tedarikçi değeri'} onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={!d.partnerId || !d.materialId} onClick={() => onSave(d)}>Tamam</Button></>}>
    <div className="form four">
      <Select label="Tedarikçi" span={2} value={d.partnerId} onChange={partnerId => set({ partnerId, country: d.country || s.partners.find(p => p.id === partnerId)?.country || '' })} empty="Seçin" options={s.partners.map(x => ({ value: x.id, label: `${x.code} ${x.name}` }))} hint={!d.partnerId && d.partnerText ? `Formda yazan kod: ${d.partnerText}` : undefined} />
      <Select label="Malzeme" span={2} value={d.materialId} onChange={id => { const u = s.materials.find(x => x.id === id)?.unit; set({ materialId: id, per: d.per || `kg CO2e / ${u}` }) }} empty="Seçin" options={mats.map(x => ({ value: x.id, label: `${x.code} ${x.name} (${x.unit})` }))} hint={!d.materialId && d.label ? `Formda yazan: ${d.label}` : undefined} />
      {!pr && <><Num label="Karbon ayak izi" nullable value={d.value} onChange={v => set({ value: v })} /><Select label="Değerin birimi" value={d.per} onChange={x => set({ per: x })} empty="Seçin" options={d.per && !per.some(o => o.value === d.per) ? [{ value: d.per, label: d.per }, ...per] : per} />
        <Select label="Sınır" value={d.boundary} onChange={x => set({ boundary: x as Draft['boundary'] })} empty="Yazılmamış" options={[{ value: 'kapi', label: 'Beşikten kapıya' }, { value: 'kismi', label: 'Daha dar' }]} /><Select label="Bize nakliye dahil mi?" value={d.transport} onChange={x => set({ transport: x as Draft['transport'] })} empty="Bilinmiyor" options={[{ value: 'hayir', label: 'Hayır' }, { value: 'evet', label: 'Evet' }]} />
        <Select label="Belge türü" value={d.docType} onChange={docType => set({ docType })} empty="Seçin" options={[...(d.docType && !DOCS.tr.includes(d.docType) ? [d.docType] : []), ...DOCS.tr].map(x => ({ value: x, label: x }))} /><Text label="Belge no" value={d.docNo} onChange={docNo => set({ docNo })} /><Text label="Doğrulayan kuruluş" span={2} value={d.verifier} onChange={verifier => set({ verifier })} /></>}
      <Text label="Geçerli olduğu ilk ay" type="month" value={d.from} onChange={from => set({ from })} /><Text label="Son ay" type="month" value={d.to} onChange={to => set({ to })} hint="Boşsa yeni belgeye kadar" />
      <Text label={pr ? 'Üretildiği ülke' : 'Menşe ülke'} value={d.country} onChange={country => set({ country })} />{pr ? <Num label="Elektrik faktörü" nullable unit="kg / kWh" value={pr.grid} onChange={grid => set({ prod: { ...pr, grid } })} hint="Üretim Türkiye'deyse boş bırakın" /> : <Text label="Üreten tesis" value={d.installation} onChange={installation => set({ installation })} />}
      {!pr && <><Text label="CN kodu" value={d.cn} onChange={cn => set({ cn })} hint="CBAM için" /><Num label="CBAM doğrudan" nullable unit="t / t" value={d.seeDirect} onChange={v => set({ seeDirect: v })} /><Num label="CBAM dolaylı" nullable unit="t / t" value={d.seeIndirect} onChange={v => set({ seeIndirect: v })} /></>}
    </div>
    {pr && <><h3>Üretim verisi</h3><table className="edit"><thead><tr><th>Kalem</th><th>Miktar</th><th>Emisyon faktörü</th><th className="r">kg CO₂e</th></tr></thead><tbody>
      <tr><td>Üretim miktarı</td><td><NumInput aria-label="Üretim miktarı" unit={m?.unit} value={pr.output} onChange={v => set({ prod: { ...pr, output: v ?? 0 } })} /></td><td /><td /></tr>
      {pr.inputs.map(i => <tr key={i.key}><td>{i.name}</td><td><NumInput aria-label={`${i.name} miktarı`} unit={i.unit} value={i.qty} onChange={v => input(i.key, { qty: v ?? 0 })} /></td><td>{i.key.startsWith('raw') ? <select aria-label={`${i.name} emisyon faktörü`} value={i.factorId} onChange={e => input(i.key, { factorId: e.target.value })}><option value="">Seçin</option>{raws.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : i.key === 'el' && pr.grid != null ? 'Formdaki elektrik faktörü' : factors.get(i.factorId)?.name}</td><td className="r">{c.parts?.find(x => x.name === i.name) ? num(c.parts.find(x => x.name === i.name)!.kg) : ''}</td></tr>)}
      {!!pr.processT && <tr><td>Proses emisyonu</td><td><NumInput aria-label="Proses emisyonu" unit="t CO₂" value={pr.processT} onChange={v => set({ prod: { ...pr, processT: v ?? 0 } })} /></td><td /><td className="r">{num(pr.processT * 1000)}</td></tr>}</tbody></table></>}
    {c.co2e != null && m && <p className="calc">Hesapta kullanılacak değer <b>{exact(c.co2e)} kg CO₂e / {m.unit}</b>{!!c.average && <small>Malzemenin ortalama değeri {exact(c.average)} kg CO₂e / {m.unit}</small>}</p>}
    {(d.materialId || d.problems.length > 0) && <Notes items={c.notes} />}</Modal>
}
