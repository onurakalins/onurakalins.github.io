import { useEffect, useState, type ReactNode } from 'react'
import { BarChart3, ChartPie, Route as RouteIcon, History, Boxes, Building2, ClipboardCheck, ClipboardList, Cloud, Database, Mail, Download, LogOut, FileSpreadsheet, FileText, Fuel, Gauge, Handshake, Home, Leaf, Library, ListChecks, PanelLeft, Plug, Ship, Truck, UserCog, UserRound, ShieldCheck, X } from 'lucide-react'
import { dismiss, go, native, replaceState, run, uid, update, useApp, useAuth, useLoaded, useRoute, useStore, useToasts, type PageId } from '../store'
import { emptyState } from '../data/bos'
import { isSample } from '../data/ornek'
import { setReportLang, T, useLang } from '../dil'
import { LangSwitch } from './Dil'
import { Button, Num, Text } from './kit'
import { AccountModal, AuthScreen, signOut, VerifyScreen } from './Auth'
import { FactorPicker } from './FactorPicker'
import { HomePage } from './pages/Home'
import { Dashboard } from './pages/Dashboard'
import { Activities } from './pages/Activities'
import { ImportPage } from './pages/Import'
import { Connections } from './pages/Connections'
import { FlowPage } from './pages/Flow'
import { Products } from './pages/Products'
import { Control } from './pages/Control'
import { Cbam } from './pages/Cbam'
import { GriReport } from './pages/Gri'
import { IsoReport } from './pages/Iso'
import { Factors } from './pages/Factors'
import { Master } from './pages/Master'
import { Org } from './pages/Org'
import { UpdatePage } from './pages/Update'
import { CloudPage } from './pages/Cloud'
import { MailPage } from './pages/Mail'
import { LogPage } from './pages/Log'
import { DatabasePage } from './pages/Database'
import { SampleOffer, SamplePage, useSampleServer } from './pages/Sample'
import { Freight } from './pages/Freight'
import { isFleet, isFreight } from '../engine/master'
import { Fleet } from './pages/Fleet'
import { Shipments } from './pages/Shipments'
import { Suppliers } from './pages/Suppliers'
import { Users } from './pages/Users'

const I = 18
export const NAV: { group: string; admin?: boolean; items: { id: PageId; label: string; icon: ReactNode; sample?: boolean }[] }[] = [
  { group: '', items: [{ id: 'ana', label: 'Ana sayfa', icon: <Home size={I} /> }, { id: 'ornek', label: 'Örnek süreç', icon: <ListChecks size={I} />, sample: true }, { id: 'pano', label: 'Karbon panosu', icon: <BarChart3 size={I} /> }, { id: 'kontrol', label: 'Veri kontrolü', icon: <ShieldCheck size={I} /> }] },
  { group: 'Ana veri', items: [{ id: 'anaveri', label: 'Ana veri kayıtları', icon: <Database size={I} /> }, { id: 'faktor', label: 'Emisyon faktörleri', icon: <Library size={I} /> }] },
  { group: 'Veri', items: [{ id: 'faaliyet', label: 'Faaliyet verileri', icon: <ClipboardList size={I} /> }, { id: 'aktarim', label: 'Excel aktarımı', icon: <FileSpreadsheet size={I} /> }, { id: 'tedarikci', label: 'Tedarikçi verisi', icon: <Handshake size={I} /> }, { id: 'baglanti', label: 'Sistem bağlantıları', icon: <Plug size={I} /> }] },
  { group: 'Taşıma', items: [{ id: 'tasima', label: 'Taşıma özeti', icon: <ChartPie size={I} /> }, { id: 'sevkiyat', label: 'Sevkiyatlar', icon: <Truck size={I} /> }, { id: 'filo', label: 'Araçlar ve yakıt', icon: <Fuel size={I} /> }, { id: 'tasimaveri', label: 'Güzergâhlar', icon: <RouteIcon size={I} /> }] },
  { group: 'Ürün ve süreç', items: [{ id: 'akis', label: 'Enerji akışı', icon: <Gauge size={I} /> }, { id: 'urun', label: 'Ürün ayak izi', icon: <Boxes size={I} /> }] },
  { group: 'Raporlar', items: [{ id: 'gri', label: 'GRI raporu', icon: <FileText size={I} /> }, { id: 'iso', label: 'ISO 14064-1', icon: <ClipboardCheck size={I} /> }, { id: 'cbam', label: 'CBAM', icon: <Ship size={I} /> }, { id: 'gunluk', label: 'İşlem günlüğü', icon: <History size={I} /> }] },
  { group: 'Ayarlar', items: [{ id: 'kurulus', label: 'Kuruluş ayarları', icon: <Building2 size={I} /> }, { id: 'guncelleme', label: 'Güncelleme', icon: <Download size={I} /> }] },
  { group: 'Yönetim', admin: true, items: [{ id: 'kullanicilar', label: 'Kullanıcılar', icon: <UserCog size={I} /> }, { id: 'eposta', label: 'E-posta ayarları', icon: <Mail size={I} /> }, { id: 'hesapyeri', label: 'Hesapların yeri', icon: <Cloud size={I} /> }, { id: 'veritabani', label: 'Veritabanı', icon: <Database size={I} /> }] },
]

export function App() {
  const loaded = useLoaded(), state = useStore(), auth = useAuth(), dil = useLang(), [later, setLater] = useState('')
  const user = auth?.user
  // Başkası girince yeniden sorulur
  if (!user && later) setLater('')
  return <>{!loaded ? null : native && auth && (!auth.user || auth.user.mustChange || auth.code) ? <AuthScreen key={`${dil} ${auth.code ?? auth.user?.username ?? ''}`} auth={auth} /> : user?.mustVerify ? <VerifyScreen user={user} /> : auth?.mail && user?.email && !user.emailOk && later !== user.username ? <VerifyScreen user={user} skip={() => setLater(user.username)} /> : state ? <Shell dil={dil} /> : <Welcome />}<Toasts /></>
}

function Shell({ dil }: { dil: string }) {
  const s = useApp(), route = useRoute(), auth = useAuth(), user = auth?.user, admin = user?.role === 'yonetici', [change, setChange] = useState(false)
  const [slim, setSlim] = useState(false), sample = isSample(s)
  useSampleServer(sample)
  // Raporun dili yalnızca rapor sayfasında geçerlidir
  useEffect(() => { if (route.page !== 'gri' && route.page !== 'iso') setReportLang(null) }, [route.page])
  const years = [...new Set([...s.activities.map(a => +a.period.slice(0, 4)), ...s.shipments.map(x => +x.date.slice(0, 4)), ...s.fuelLogs.map(x => +x.period.slice(0, 4)), s.company.year, new Date().getFullYear()])].sort((a, b) => b - a)
  // Araç ve yakıt kayıtları nereden açılırsa açılsın kendi sayfasında görünür
  const fleet = (route.page === 'anaveri' || route.page === 'tasimaveri') && isFleet(route.id)
  const page = {
    ana: <HomePage />, ornek: <SamplePage />, pano: <Dashboard />, kontrol: <Control />, faaliyet: <Activities key={route.id} open={route.id} />, aktarim: <ImportPage key={route.id} />, tasima: <Freight />, tasimaveri: <Master id={route.id ?? 'guzergah'} />, sevkiyat: <Shipments key={route.id} id={route.id} />, tedarikci: <Suppliers />, baglanti: <Connections key={route.id} start={route.id} />, akis: <FlowPage id={route.id} />,
    urun: <Products id={route.id} />, cbam: <Cbam />, gri: <GriReport />, iso: <IsoReport />, gunluk: <LogPage />, faktor: <Factors id={route.id} />, anaveri: <Master id={route.id} />, kurulus: <Org />, guncelleme: <UpdatePage />, kullanicilar: admin ? <Users /> : <HomePage />, eposta: admin ? <MailPage /> : <HomePage />, hesapyeri: admin ? <CloudPage /> : <HomePage />, veritabani: admin ? <DatabasePage /> : <HomePage />,
    filo: <Fleet key={route.id} id={route.id} />,
  }[fleet ? 'filo' : route.page]
  // Güzergâh, nakliyeci ve araç tipleri nereden açılırsa açılsın Taşıma bölümünde görünür
  const here = fleet ? 'filo' : route.page === 'anaveri' && isFreight(route.id) ? 'tasimaveri' : route.page
  return <div className={`shell ${slim || route.page === 'akis' && route.id ? 'slim' : ''}`}>
    <header className="bar">
      <Button kind="ghost" aria-label="Menüyü daralt ya da genişlet" icon={<PanelLeft size={18} />} onClick={() => setSlim(!slim)} />
      <button type="button" className="logo" onClick={() => go('ana')}><Leaf size={20} aria-hidden />Yaprak</button>
      <span className="co">{s.company.name || 'Adsız kuruluş'}</span>
      {s.demo && <span className="demo">Örnek veri</span>}
      <label className="year">Raporlama yılı<select value={s.company.year} onChange={e => update(x => ({ ...x, company: { ...x.company, year: +e.target.value } }))}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select></label>
      <LangSwitch />
      {user && <div className="me">{user.offline && <span className="demo">İnternetsiz</span>}<Button kind="ghost" title="Hesabım" icon={<UserRound size={17} />} onClick={() => setChange(true)}>{user.name}</Button><Button kind="ghost" title="Çıkış yap" aria-label="Çıkış yap" icon={<LogOut size={17} />} onClick={() => run(signOut())} /></div>}
    </header>
    <nav aria-label="Ana menü">{NAV.filter(g => !g.admin || admin).map(g => <div key={g.group}>{g.group && <h2>{g.group}</h2>}{g.items.filter(i => !i.sample || sample).map(i =>
      <button type="button" key={i.id} title={i.label} aria-current={here === i.id ? 'page' : undefined} onClick={() => go(i.id)}>{i.icon}<span>{i.label}</span></button>)}</div>)}</nav>
    <main key={dil}>{page}</main>
    <FactorPicker />
    {change && user && <AccountModal user={user} mail={!!auth?.mail} onClose={() => setChange(false)} />}
  </div>
}

function Welcome() {
  const [name, setName] = useState(''), [site, setSite] = useState(''), [year, setYear] = useState<number | null>(new Date().getFullYear())
  const start = () => {
    const e = emptyState(), y = year ?? e.company.year
    replaceState({ ...e, company: { ...e.company, name: name.trim(), year: y, baseYear: y }, sites: [{ id: uid(), code: '1000', name: site.trim() || T('Merkez'), city: '', country: 'Türkiye', share: 100 }] }, { all: ['Başlangıç', 'Yeni kuruluş'] })
  }
  return <div className="welcome"><div>
    <span className="logo"><Leaf size={24} aria-hidden />Yaprak<LangSwitch /></span>
    <h1>Şirketinizin karbon hesabını tutun.</h1>
    <p>Kurumsal ayak izi, ürün ayak izi ve CBAM aynı veriden hesaplanır. Veriler bu bilgisayarda durur, isterseniz kendi Supabase projenize taşınır.</p>
    <SampleOffer dark />
    <p className="fine">Adım adım yolda ana veriler ve on iki aylık tüketim örnek bir SAP sunucusundan çekilir, tedarikçi cevabı onaylanır, ürün ayak izi hesaplanır. Bütün rakamlar uydurmadır.</p>
  </div>
    <form onSubmit={e => { e.preventDefault(); start() }}>
      <h2>Kendi kuruluşunuzla başlayın</h2>
      <Text label="Kuruluş adı" value={name} onChange={setName} />
      <Text label="İlk tesis" value={site} onChange={setSite} placeholder="Örneğin Gebze fabrikası" />
      <Num year label="Raporlama yılı" value={year} onChange={setYear} nullable />
      <button className="btn primary" disabled={!name.trim()}>Kuruluşu oluştur</button>
    </form></div>
}

function Toasts() {
  const list = useToasts()
  return <div className="toasts" role="status">{list.map(t => <div key={t.id} className={t.kind}><span>{t.text}</span>
    {t.undo && <button type="button" onClick={() => { replaceState(t.undo!, { op: 'Geri alma', src: t.text }); dismiss(t.id) }}>Geri al</button>}
    <button type="button" aria-label="Bildirimi kapat" onClick={() => dismiss(t.id)}><X size={15} /></button></div>)}</div>
}
