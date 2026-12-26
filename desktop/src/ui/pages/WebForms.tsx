import { useState } from 'react'
import { Copy, ExternalLink, Eye, Link2, Mail, RefreshCw, Trash2 } from 'lucide-react'
import { cleanAnswer, sentState, type ApiKey, type FormLang, type SentForm, type SentState, type WebForm } from '../../engine/tedarikci'
import { getState, loadForms, native, nf, run, toast, useAuth, useForms, type ApiAccess } from '../../store'
import { Button, LongTable, Modal, Notes, Panel, Select, Text } from '../kit'

const day = (iso: string) => new Date(iso).toLocaleDateString('tr-TR')
const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => toast(done), () => toast('Kopyalanamadı, metni elle seçip kopyalayın.', 'hata'))
const STATE: Record<SentState, [string, string]> = { bekliyor: ['', 'Açılmadı'], acildi: ['tekrar', 'Açıldı, cevap bekleniyor'], geldi: ['ok', 'Cevap geldi'], okunamadi: ['hata', 'Cevap okunamadı'], bitti: ['ok', 'İncelendi'], doldu: ['hata', 'Süresi doldu'] }
export const DAYS = [14, 30, 60, 90].map(n => ({ value: String(n), label: `${n} gün` }))
const SQL = 'select yaprak.form_kodu();'

const MAIL: Record<FormLang, (co: string, year: number, link: string, end: string) => { subject: string; body: string }> = {
  tr: (co, year, link, end) => ({ subject: `${co}: ${year} karbon ayak izi bilgi formu`, body: `Merhaba,\n\nSizden aldığımız malzemelerin ${year} karbon ayak izi bilgisine ihtiyacımız var. Formu aşağıdaki bağlantıdan doldurabilirsiniz. Kurulum ya da hesap gerekmez.\n\n${link}\n\nBağlantı ${end} tarihine kadar geçerlidir ve yalnızca sizin içindir, lütfen başkasıyla paylaşmayın.\n\nTeşekkürler,\n${co}` }),
  en: (co, year, link, end) => ({ subject: `${co}: ${year} carbon footprint data request`, body: `Hello,\n\nWe need the ${year} carbon footprint of the materials we buy from you. Please fill in the form at the link below. No installation or account is needed.\n\n${link}\n\nThe link is valid until ${end} and is meant for you only, so please do not share it.\n\nKind regards,\n${co}` }),
}
export interface Sent { form: WebForm; link: string; expires: string }
export async function sendForm(form: WebForm, days: string): Promise<Sent> { const r = await native!.forms.send(form, Number(days)); await loadForms(); return { form, ...r } }

export function LinkModal({ sent, onClose }: { sent: Sent; onClose: () => void }) {
  const { form, link, expires } = sent, m = MAIL[form.lang](form.co, form.year, link, form.lang === 'tr' ? day(expires) : new Date(expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
  return <Modal title={`${form.partner.name} için bağlantı`} onClose={onClose} footer={<><Button onClick={onClose}>Kapat</Button><Button icon={<Copy size={16} />} onClick={() => copy(m.body, 'E-posta metni kopyalandı')}>Metni kopyala</Button><Button kind="primary" icon={<Mail size={16} />} onClick={() => run(native!.forms.mail(m.subject, m.body))}>E-posta programında aç</Button></>}>
    <div className="stack"><div className="code"><output className="link">{link}</output><Button icon={<Copy size={16} />} onClick={() => copy(link, 'Bağlantı kopyalandı')}>Bağlantıyı kopyala</Button></div>
      <p className="muted">{day(expires)} tarihine kadar açılır. Bağlantıyı bilen herkes formu görüp doldurabilir, yalnızca tedarikçinize gönderin.</p>
      <pre className="mailtext">{m.body}</pre></div></Modal>
}

/* ---------- API anahtarı ---------- */
export const API_DAYS = [90, 180, 365].map(n => ({ value: String(n), label: n === 365 ? '1 yıl' : `${n} gün` }))
const API_MAIL: Record<FormLang, (a: ApiAccess, end: string) => { subject: string; body: string }> = {
  tr: ({ form, address, guide }, end) => ({ subject: `${form.co}: karbon ayak izi API bilgileri`, body: `Merhaba,\n\nSizden aldığımız malzemelerin karbon ayak izini sisteminizden doğrudan gönderebilirsiniz.\n\nAdres: ${address}\nKılavuz: ${guide}\nAnahtarın son günü: ${end}\n\nAPI anahtarını ayrı bir yoldan ileteceğim. İstenen malzemeleri aynı adresten GET isteğiyle okuyabilirsiniz.\n\nTeşekkürler,\n${form.co}` }),
  en: ({ form, address, guide }, end) => ({ subject: `${form.co}: carbon footprint API details`, body: `Hello,\n\nYou can send the carbon footprint of the materials we buy from you directly from your system.\n\nAddress: ${address}\nGuide: ${guide}\nKey valid until: ${end}\n\nI will send you the API key separately. A GET request to the same address returns the list of requested materials.\n\nKind regards,\n${form.co}` }),
}
export async function saveApi(form: WebForm, days: string): Promise<ApiAccess> { const r = await native!.forms.apiSave(form, Number(days)); await loadForms(); if (!r.fresh) toast('Malzeme listesi ve süre yenilendi, anahtar aynı kaldı'); return native!.forms.apiShow(r.id) }

export function ApiModal({ api, onClose }: { api: ApiAccess; onClose: () => void }) {
  const { form, key, expires, guide } = api, [show, setShow] = useState(false), m = API_MAIL[form.lang](api, form.lang === 'tr' ? day(expires) : new Date(expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
  return <Modal title={`${form.partner.name} için API erişimi`} onClose={onClose} footer={<><Button onClick={onClose}>Kapat</Button><Button icon={<Copy size={16} />} onClick={() => copy(m.body, 'E-posta metni kopyalandı')}>Metni kopyala</Button><Button kind="primary" icon={<Mail size={16} />} onClick={() => run(native!.forms.mail(m.subject, m.body))}>E-posta programında aç</Button></>}>
    <div className="stack">
      <div className="field"><label>API anahtarı</label><div className="code"><output className="link">{show ? key : `yaprak_${'•'.repeat(16)}`}</output>{!show && <Button icon={<Eye size={16} />} onClick={() => setShow(true)}>Göster</Button>}<Button icon={<Copy size={16} />} onClick={() => copy(key, 'API anahtarı kopyalandı')}>Anahtarı kopyala</Button></div>
        <small>Anahtarı e-posta metniyle birlikte göndermeyin, telefon ya da mesaj gibi ayrı bir yoldan iletin.</small></div>
      <div className="field"><label>Tedarikçiye gidecek metin</label><pre className="mailtext">{m.body}</pre></div>
      <p className="muted">{nf(form.mats.length)} malzeme için {day(expires)} tarihine kadar geçerli. Gelen değerler siz onaylamadan hesaba girmez.</p>
      <p><a className="linkish" href={guide} target="_blank" rel="noreferrer">Tedarikçinin göreceği API kılavuzu</a></p></div></Modal>
}

export function ApiPanel({ onShow }: { onShow: (a: ApiAccess) => void }) {
  const { keys } = useForms(), [ask, setAsk] = useState<ApiKey | null>(null), [busy, setBusy] = useState(false), now = Date.now()
  if (!keys.length) return null
  const remove = async (k: ApiKey) => { setAsk(null); setBusy(true); try { await native!.forms.check().catch(() => 0); await native!.forms.apiRemove(k.id) } finally { setBusy(false); await loadForms() } }
  return <Panel title="API ile gönderen tedarikçiler" sub="Tedarikçinin sistemi değerleri kendisi gönderir">
    <LongTable label="API anahtarları" rows={keys} head={<><th>Tedarikçi</th><th className="r">Malzeme</th><th>Son veri</th><th className="r">Gönderim</th><th>Anahtar</th><th /></>} row={k => {
      const left = Date.parse(k.expires) - now, st = left <= 0 ? ['hata', 'Süresi doldu'] : left < 30 * 86400000 ? ['tekrar', 'Süresi doluyor'] : k.used ? ['ok', 'Kullanılıyor'] : ['', 'Henüz kullanılmadı']
      return <tr key={k.id}><td>{k.form.partner.name}<small>{k.form.partner.code}</small></td><td className="r">{nf(k.form.mats.length)}</td><td>{k.last ? day(k.last) : ''}</td><td className="r">{nf(k.count ?? 0)}</td><td><span className={`state ${st[0]}`}>{st[1]}</span><small>{day(k.expires)} tarihine kadar</small></td>
        <td className="r"><Button aria-label={`${k.form.partner.name} API bilgilerini göster`} onClick={() => run(native!.forms.apiShow(k.id).then(onShow))}>Bilgiler</Button> <Button kind="ghost" aria-label={`${k.form.partner.name} API anahtarını sil`} title="Anahtarı sil" icon={<Trash2 size={15} />} disabled={busy} onClick={() => setAsk(k)} /></td></tr>
    }} />
    {ask && <Modal title="API anahtarını sil" onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>Vazgeç</Button><Button kind="danger" onClick={() => run(remove(ask))}>Anahtarı sil</Button></>}><p>{ask.form.partner.name} bu anahtarla artık değer gönderemez. Gelmiş cevaplar ve onayladığınız değerler kalır.</p></Modal>}
  </Panel>
}

export function ConnectModal({ title = 'İnternet formunu bağla', onClose, onDone }: { title?: string; onClose: () => void; onDone?: () => void }) {
  const [url, setUrl] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), ref = url.trim().match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/)?.[1]
  const save = async () => { setBusy(true); setError(''); try { await native!.forms.connect(url, code); await loadForms(); toast('Supabase bağlandı'); onClose(); onDone?.() } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  return <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={busy || !url.trim() || !code.trim()} onClick={() => void save()}>{busy ? 'Bağlanıyor' : 'Bağla'}</Button></>}>
    <div className="stack">{error && <div role="alert"><Notes items={[{ level: 'hata', text: error }]} /></div>}
      <p>İnternet formu, tedarikçi API'si ve Veritabanı sayfası aynı bağlantıyı kullanır. Bu bilgisayar için bir kez yapılır.</p>
      <Text label="1. Proje adresi" value={url} onChange={setUrl} placeholder="https://….supabase.co" />
      <div className="field"><label>2. Bağlantı kodunu alın</label><div className="code"><output>{SQL}</output><Button icon={<Copy size={16} />} onClick={() => copy(SQL, 'Komut kopyalandı')}>Kopyala</Button>{ref && <a className="btn" href={`https://supabase.com/dashboard/project/${ref}/sql/new`} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />SQL Editor'ü aç</a>}</div><small>Supabase panelindeki SQL Editor'e yapıştırıp Run'a basın, çıkan kodu aşağıya yazın.</small></div>
      <Text label="3. Bağlantı kodu" value={code} onChange={setCode} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" hint="24 saat geçerli, tek kullanımlık" />
      <p className="muted">Formlar ve cevaplar şifreli gider, Supabase'de okunamaz. Tüketimleriniz ve sonuçlarınız yalnızca Veritabanı sayfasından taşırsanız yazılır.</p></div></Modal>
}

export function SentPanel({ onReview, onLink, onConnect }: { onReview: (x: SentForm) => void; onLink: (s: Sent) => void; onConnect: () => void }) {
  const { url, items } = useForms(), admin = useAuth()?.user?.role === 'yonetici', [busy, setBusy] = useState(false), [ask, setAsk] = useState<SentForm | 'ayir' | null>(null), now = Date.now()
  if (!native) return null
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn() } finally { setBusy(false); await loadForms() } }
  const check = () => run(act(async () => { if (!await native!.forms.check()) toast('Yeni cevap yok') }))
  const remove = (x: SentForm) => { setAsk(null); run(act(() => native!.forms.remove(x.id))) }
  if (!url && !items.length) return <Panel title="Formu internetten doldurtun" sub="Tedarikçi Excel yerine bağlantıyı açıp tarayıcıda doldurur, cevap buraya kendiliğinden düşer." actions={admin && <Button icon={<Link2 size={16} />} onClick={onConnect}>İnternet formunu bağla</Button>}>{!admin && <p className="muted">Bağlantıyı yönetici kurar.</p>}</Panel>
  return <Panel title="Formlar ve cevaplar" sub={url ? 'Cevaplar program açıkken beş dakikada bir denetlenir' : 'İnternet formu bağlı değil, yeni cevap alınmaz'} actions={<>{admin && (url ? <Button disabled={busy} onClick={() => setAsk('ayir')}>Bağlantıyı kaldır</Button> : <Button icon={<Link2 size={16} />} onClick={onConnect}>İnternet formunu bağla</Button>)}{url && <Button icon={<RefreshCw size={16} className={busy ? 'spin' : ''} />} disabled={busy} onClick={check}>Cevapları denetle</Button>}</>}>
    {!items.length ? <p className="muted">Henüz form gönderilmedi. "Form oluştur" ile tedarikçiye bağlantı hazırlayın.</p> :
      <LongTable label="Formlar ve cevaplar" rows={items} head={<><th>Tedarikçi</th><th className="r">Malzeme</th><th>Gönderildi</th><th>Son gün</th><th>Durum</th><th /></>} row={x => {
        const st = sentState(x, now), open = st === 'bekliyor' || st === 'acildi'
        return <tr key={x.id}><td>{x.form.partner.name}<small>{x.form.partner.code} · {x.form.year}</small></td><td className="r">{nf(x.form.mats.length)}</td><td>{x.api ? 'API ile geldi' : day(x.created)}</td><td>{x.api ? '' : day(x.expires)}</td>
          <td><span className={`state ${STATE[st][0]}`}>{STATE[st][1]}</span>{x.answered && <small>{day(x.answered)}</small>}</td>
          <td className="r">{(st === 'geldi' || st === 'bitti') && <Button kind={st === 'geldi' ? 'primary' : 'plain'} aria-label={`${x.form.partner.name} cevabını incele`} onClick={() => onReview(x)}>İncele</Button>}{open && url && <Button aria-label={`${x.form.partner.name} bağlantısını göster`} onClick={() => run(native!.forms.link(x.id).then(link => onLink({ form: x.form, link, expires: x.expires })))}>Bağlantı</Button>} <Button kind="ghost" aria-label={`${x.form.partner.name} formunu kaldır`} title="Kaldır" icon={<Trash2 size={15} />} disabled={busy} onClick={() => setAsk(x)} /></td></tr>
      }} />}
    {ask && ask !== 'ayir' && <Modal title="Formu kaldır" onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>Vazgeç</Button><Button kind="danger" onClick={() => remove(ask)}>Formu kaldır</Button></>}><p>{ask.answered ? `${ask.form.partner.name} cevabı bu listeden silinir. Onayladığınız değerler kalır.` : `${ask.form.partner.name} için gönderilen bağlantı artık açılmaz.`}</p></Modal>}
    {ask === 'ayir' && <Modal title="İnternet formu bağlantısını kaldır" onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>Vazgeç</Button><Button kind="danger" onClick={() => { setAsk(null); run(act(async () => { if (await native!.forms.disconnect()) toast('Bağlantı kaldırıldı'); else toast("Bağlantı bu bilgisayardan kaldırıldı. Supabase'e ulaşılamadığı için oradaki formlar süreleri dolunca silinir.", 'hata') })) }}>Bağlantıyı kaldır</Button></>}><p>Tedarikçilerdeki açık bağlantılar ve API anahtarları artık çalışmaz. Karbon verisinin Supabase'e yazılması da durur, yazılmış tablolar kalır. Gelmiş cevaplar ve onayladığınız değerler kalır.</p></Modal>}
  </Panel>
}

/** Cevap yerinde duruyorken aynı malzemelerle, önceki cevabı dolu yeni bir bağlantı hazırlar */
export function FixModal({ item, onClose, onSent }: { item: SentForm; onClose: () => void; onSent: (s: Sent) => void }) {
  const [note, setNote] = useState(''), [days, setDays] = useState('30'), [busy, setBusy] = useState(false)
  const send = async () => { setBusy(true); try { const s = await sendForm({ ...item.form, co: getState().company.name, note: note.trim(), prev: cleanAnswer(item.form, item.answer) ?? undefined }, days); await native!.forms.seen(item.id); await loadForms(); onSent(s) } finally { setBusy(false) } }
  return <Modal title="Düzeltme iste" onClose={onClose} footer={<><Button onClick={onClose}>Vazgeç</Button><Button kind="primary" disabled={busy || !note.trim()} onClick={() => run(send())}>{busy ? 'Hazırlanıyor' : 'Yeni bağlantı hazırla'}</Button></>}>
    <div className="stack"><p>{item.form.partner.name} önceki cevabını dolu olarak görür, yalnızca yanlış yerleri düzeltir.{item.api && ' İsterse düzeltilmiş değeri API ile yeniden de gönderebilir.'}</p>
      <div className="field"><label htmlFor="fixnote">Neyi düzeltmeli?</label><textarea id="fixnote" rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder={item.form.lang === 'en' ? 'Please check the unit of the coil value.' : 'Rulo sac değerinin birimini denetleyin.'} /><small>Bu not formun başında görünür.</small></div>
      <Select label="Geçerlilik" value={days} onChange={setDays} options={DAYS} /></div></Modal>
}
