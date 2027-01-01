import { useEffect, useState, type ReactNode } from 'react'
import { Check, ExternalLink, Play } from 'lucide-react'
import { addFlow, addRecipes, answerLost, approved, expected, finishedSample, hasFlow, hasRecipes, isSample, LOST, lostPlates, MASTER_IDS, missingFreight, MONTH_IDS, pointTo, REPLIES, results, sampleAnswer, sampleBody, sampleForm, sampleRows, startSample, takeRows, withLinks, YEAR, type Reply } from '../../data/ornek'
import { countRecords } from '../../engine/master'
import type { AppState } from '../../engine/types'
import { pullText, rowsOf } from '../../scheduler'
import { factorMap, getState, go, loadForms, native, nf, replaceState, run, toast, uid, update, useApp, useFactors, useForms, type PageId } from '../../store'
import { Button, Modal, Notes, Page, Panel } from '../kit'

const base = () => native ? native.sampleStart() : Promise.resolve('http://127.0.0.1')
/** Yerine geçtiği veri geri alınabilir */
const put = (s: AppState, rec: string, page: PageId) => { const prev = getState() as AppState | null; replaceState(s, { all: ['Başlangıç', rec] }); go(page); toast('Örnek şirket açıldı', 'ok', prev ?? undefined) }
export const beginSample = async () => put(startSample(await base()), 'Örnek şirket, adım adım', 'ornek')
export const openSample = async () => put(finishedSample(await base()), 'Örnek şirket, hazır sonuç', 'ana')
/** Program açılınca örnek şirketin veri sunucusu da açılır */
export function useSampleServer(on: boolean) {
  useEffect(() => { if (on && native) run(native.sampleStart().then(b => { const s = getState(); if (s && pointTo(s, b) !== s) update(x => pointTo(x, b), undefined, { op: 'Örnek sunucu' }) })) }, [on])
}

export function SampleOffer({ dark }: { dark?: boolean }) {
  const [busy, setBusy] = useState(false), act = (fn: () => Promise<void>) => { setBusy(true); run(fn().finally(() => setBusy(false))) }
  return <div className="actions"><Button className={dark ? 'onDark' : ''} kind={dark ? 'plain' : 'primary'} disabled={busy} onClick={() => act(beginSample)}>Örnek şirketi adım adım deneyin</Button>
    <Button className={dark ? 'line' : ''} disabled={busy} onClick={() => act(openSample)}>Hazır sonucu açın</Button></div>
}

async function pull(ids: string[]) {
  const said: string[] = [], b = await base(); if (withLinks(getState(), b) !== getState()) update(x => withLinks(x, b), undefined, { op: 'Örnek sunucu' })
  for (const id of ids) {
    const c = getState().connections.find(x => x.id === id)
    if (!c) throw new Error('Örnek bağlantı silinmiş. Örneği baştan başlatın.')
    const rows = native ? rowsOf(c, await pullText(c)) : sampleRows(id), r = takeRows(getState(), factorMap(getState()), id, rows, uid)
    update(() => r.state, undefined, { src: c.name }); said.push(`${c.name}: ${r.text}`)
  }
  return said
}

export function SamplePage() {
  const s = useApp(), factors = useFactors(), forms = useForms(), [busy, setBusy] = useState(''), [said, setSaid] = useState<Record<string, string[]>>({}), [again, setAgain] = useState(false)
  useEffect(() => { void loadForms().catch(() => {}) }, [])
  if (!isSample(s)) return <Page title="Örnek süreç" sub="Örnek şirket açık değil."><Panel><p>Örnek şirketi Kuruluş ayarlarındaki "Yedek ve sıfırlama" bölümünden açabilirsiniz.</p></Panel></Page>
  const act = (key: string, fn: () => Promise<string[] | void>) => { setBusy(key); run(fn().then(t => { if (t) setSaid(x => ({ ...x, [key]: t })) }).finally(() => setBusy(''))) }
  const master = countRecords(s), months = new Set(s.activities.filter(a => a.period.startsWith(String(YEAR))).map(a => a.period)).size
  const okays = REPLIES.filter(r => approved(s, r)), answered = (r: Reply) => forms.items.some(i => i.answered && !i.seen && i.form.partner.code === r.code), sent = (r: Reply) => forms.items.find(i => !i.answered && Date.parse(i.expires) > Date.now() && i.form.partner.code === r.code && i.form.note.startsWith('Bu bir denemedir'))
  const made = s.materials.length > 0 && s.products.length > 0 && s.meters.length > 0, done = [made && !missingFreight(s).length, made && months === 12 && s.readings.length > 0 && s.products.some(p => p.production[YEAR]) && s.shipments.length > 0 && s.fuelLogs.length > 0, s.fuelLogs.length > 0 && !lostPlates(s, factors).length, okays.length === REPLIES.length || REPLIES.every(r => approved(s, r) || answered(r)), okays.length === REPLIES.length, hasFlow(s), hasRecipes(s)]
  const now = results(s, factors), goal = expected(), same = now.every((r, i) => Math.abs(r.value - goal[i].value) <= Math.max(.005, Math.abs(goal[i].value) * 1e-9)), at = [...done, same].findIndex(x => !x)

  const offline = async (r: Reply) => { const f = sampleForm(getState(), factorMap(getState()), r.code), { prev: _, ...form } = f; await native!.forms.sample(form, sampleAnswer(r.code, f), r.by === 'api'); await loadForms(); return [`${f.partner.name}: örnek cevap geldi, onayınızı bekliyor`] }
  const sendForm = async (r: Reply) => { const id = sent(r)?.id ?? (await native!.forms.send(sampleForm(getState(), factorMap(getState()), r.code), 30)).id; await loadForms(); await native!.forms.open(id); return ['Form tarayıcıda açıldı. Tedarikçi rolünde gözden geçirip "Cevabı gönder" düğmesine basın, sonra buradan cevabı alın.'] }
  const sendApi = async (r: Reply) => { const { prev: _, ...form } = sampleForm(getState(), factorMap(getState()), r.code), k = await native!.forms.apiSave(form, 30), a = await native!.forms.apiTry(k.id, sampleBody(r.code)); await native!.forms.check(); await loadForms(); return [a.duplicate ? 'API aynı veriyi daha önce almıştı, yeniden kaydetmedi.' : 'Değer API ile gönderildi, sunucuda denetlendi ve programa geldi.'] }
  const check = async () => { const n = await native!.forms.check(); await loadForms(); return [n ? `${nf(n)} cevap geldi` : 'Henüz cevap yok. Tarayıcıda formu gönderdiğinizden emin olun.'] }

  const step = (i: number, key: string, title: string, text: ReactNode, buttons: ReactNode, more?: ReactNode) => <li className={done[i] ? 'done' : i === at ? 'now' : ''}><span className="no" aria-hidden>{done[i] ? <Check size={16} /> : i + 1}</span><div>
    <h2>{title}{done[i] && <span className="state ok">Tamam</span>}</h2><p>{text}</p>{more}<div className="actions">{buttons}</div>{said[key]?.map(t => <small key={t} className="muted">{t}</small>)}</div></li>
  const see = (page: PageId, label: string, id?: string) => <Button onClick={() => go(page, id)}>{label}</Button>
  const main = (key: string, i: number, label: string, fn: () => Promise<string[] | void>, off = false) => <Button kind={i === at ? 'primary' : 'plain'} icon={<Play size={15} />} disabled={!!busy || off} onClick={() => act(key, fn)}>{busy === key ? 'Çalışıyor' : label}</Button>
  return <Page db={['faaliyetler', 'malzemeler', 'urunler', 'sayaclar']} title="Örnek süreç" sub={`${s.company.name} kurgusal bir şirkettir. ${YEAR} yılının on iki ayını SAP'den çekip ürün ayak izine kadar götürün.`} actions={<Button onClick={() => setAgain(true)}>Baştan başla</Button>}>
    <ol className="steps">
      {step(0, 'ana', 'Ana verileri SAP\'den çekin', 'Dokuz bağlantı hazır: 2 tesis, 3 tedarikçi, 5 malzeme, 2 ürün, 9 sayaç, 6 ekipman, 4 nakliyeci, 19 güzergâh, 4 araç. Malzemeler emisyon faktörü ve tedarikçisiyle gelir.', <>{main('ana', 0, 'Ana verileri çek', () => pull(MASTER_IDS))}{see('anaveri', `Ana veri kayıtları (${nf(master)})`)}{see('baglanti', 'Bağlantıları gör')}</>)}
      {step(1, 'aylik', 'On iki ayın tüketimini, sayaçlarını, üretimini ve sevkiyatlarını çekin', '205 tüketim satırı, 108 sayaç okuması, 24 üretim satırı, 641 sevkiyat ve 5 plakanın aylık yakıtı gelir. Her satır tesisine, faktörüne, tedarikçisine ve plakasına kendiliğinden eşlenir.', <>{main('aylik', 1, '12 ayı çek', () => pull([...missingFreight(getState()), ...MONTH_IDS]), !made)}{see('faaliyet', 'Faaliyet verileri')}{see('sevkiyat', 'Sevkiyatlar')}{see('tasimaveri', 'Güzergâh haritası')}{see('pano', 'Karbon panosu')}</>)}
      {step(2, 'arac', 'Sahipliği eksik aracı tamamlayın', <>{LOST} plakası hem yakıt kartında hem nakliyecinin sevkiyatlarında geçiyor, SAP'nin araç listesinde yok. Program karar vermez, size sorar. Bu örnekte cevap: nakliyecinin aracı, mazotu biz veriyoruz.</>, <><Button kind={at === 2 ? 'primary' : 'plain'} disabled={!done[1] || done[2]} onClick={() => go('filo', 'sor')}>Soruyu aç</Button>{main('arac', 9, 'Örnek cevabı ver', async () => { update(x => answerLost(x, factors, uid)) }, !done[1] || done[2])}{see('filo', 'Sefer, yakıt ve araç listeleri')}</>)}
      {step(3, 'cevap', 'Tedarikçilerden gerçek değer alın', <>Şu an metaller ortalama faktörle hesaplanıyor. Dökümhane internet formunu doldurur, izabenin sistemi API ile gönderir.{native && !forms.url && ' İnternet formu bağlı olmadığı için cevaplar örnek olarak eklenir.'}</>, null, <div className="scroll"><table><thead><tr><th>Tedarikçi ve malzeme</th><th className="r">Ortalama</th><th className="r">Gelecek değer</th><th>Durum</th><th /></tr></thead><tbody>{REPLIES.map(r => {
        const m = s.materials.find(x => x.code === r.material), f = m && factors.get(m.factorId), p = s.partners.find(x => x.code === r.code), st = approved(s, r) ? ['ok', 'Onaylandı'] : answered(r) ? ['tekrar', 'Onay bekliyor'] : sent(r) ? ['', 'Form gönderildi'] : ['', done[1] ? 'Ortalama kullanılıyor' : ''], open = !approved(s, r) && !answered(r), wait = !!busy || !done[1]
        return <tr key={r.code}><td>{p?.name ?? r.code}<small>{m?.name ?? r.material}, {r.docType}</small></td><td className="r">{f?.basis.kind === 'direct' ? nf(f.basis.co2e, 2) : ''}</td><td className="r">{nf(r.value, 2)}<small>kg CO₂e / t</small></td><td><span className={`state ${st[0]}`}>{st[1]}</span></td>
          <td className="r">{open && native && <div className="actions end">{forms.url && (r.by === 'form' ? <><Button icon={<ExternalLink size={15} />} disabled={wait} onClick={() => act('cevap', () => sendForm(r))}>{sent(r) ? 'Formu yeniden aç' : 'Form gönder ve aç'}</Button>{sent(r) && <Button disabled={wait} onClick={() => act('cevap', check)}>Cevabı al</Button>}</> : <Button disabled={wait} onClick={() => act('cevap', () => sendApi(r))}>API ile gönder</Button>)}
            <Button kind={forms.url ? 'ghost' : 'plain'} disabled={wait} onClick={() => act('cevap', () => offline(r))}>{forms.url ? 'İnternetsiz dene' : 'Örnek cevabı getir'}</Button></div>}</td></tr> })}</tbody></table></div>)}
      {step(4, 'onay', 'Gelen değerleri onaylayın', 'Onaylamadan hiçbir değer hesaba girmez. "İncele" ile açın, ortalamayla farkına bakın ve onaylayın. O tedarikçinin on iki aylık alımı yeni değere geçer.', see('tedarikci', 'Onay ekranını aç'))}
      {step(5, 'akis', 'Enerjiyi sayaçlarla üretime dağıtın', 'Gaz ve elektrik, sayaç okumaları oranında fırına, prese ve paketlemeye bölünür. Akış hazır gelir, açıp değiştirebilirsiniz.', <>{main('akis', 5, 'Akışı kur', async () => { update(addFlow) }, !done[1] || done[5])}{done[5] && see('akis', 'Akışı aç', s.flows.find(f => f.id === 'ornek-akis')?.id)}</>)}
      {step(6, 'recete', 'Reçeteleri ve CBAM bilgilerini ekleyin', 'Bir ton profil için 0,75 t ikincil ve 0,30 t birincil alüminyum, karton, film ve palet. Alımlar üretim ile reçetenin çarpımına eşittir.', <>{main('recete', 6, 'Reçeteleri ekle', async () => { update(addRecipes) }, !done[1] || done[6])}{done[6] && see('urun', 'Ürün ayak izi')}</>)}
      <li className={same ? 'done' : at === 7 ? 'now' : ''}><span className="no" aria-hidden>{same ? <Check size={16} /> : 8}</span><div><h2>Sonucu karşılaştırın{same && <span className="state ok">Tutuyor</span>}</h2><p>{same ? 'Bütün adımlar tamam, rakamlar beklenen sonuçla aynı.' : 'Bütün adımlar bitince iki sütun aynı olur.'}</p>
        <div className="scroll"><table><thead><tr><th>Sonuç, {YEAR}</th><th className="r">Şu an</th><th className="r">Beklenen</th><th>Birim</th></tr></thead><tbody>{now.map((r, i) => <tr key={r.key}><td>{r.label}</td><td className="r">{nf(r.value, 2)}</td><td className="r">{nf(goal[i].value, 2)}</td><td>{r.unit}</td></tr>)}</tbody></table></div>
        <div className="actions">{see('pano', 'Karbon panosu')}{see('gri', 'GRI raporu')}{see('cbam', 'CBAM')}{native && see('veritabani', 'Supabase\'e taşı')}</div></div></li>
    </ol>
    {again && <Modal title="Örneği baştan başlat" onClose={() => setAgain(false)} footer={<><Button onClick={() => setAgain(false)}>Vazgeç</Button><Button onClick={() => { setAgain(false); run(openSample()) }}>Hazır sonucu aç</Button><Button kind="primary" onClick={() => { setAgain(false); setSaid({}); run(beginSample()) }}>Baştan başlat</Button></>}><p>Örnek şirkette yaptığınız değişiklikler silinir.</p><Notes items={[{ level: 'bilgi', text: 'Gönderdiğiniz formlar Tedarikçi verisi sayfasında kalır.' }]} /></Modal>}
  </Page>
}
