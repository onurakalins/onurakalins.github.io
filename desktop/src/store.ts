import { useMemo, useSyncExternalStore } from 'react'
import { FACTORS } from './data/factors'
import { emptyState } from './data/bos'
import { diffState, replaced, type LogItem, type Why } from './engine/gunluk'
import type { ApiKey, SentForm, WebForm } from './engine/tedarikci'
import type { AppState, Factor, Scope } from './engine/types'
import type { Changes, Tables } from './engine/veritabani'

export interface Inbox { id: string; connectionId: string; at: string; text: string; reason?: string }
export interface ServerInfo { enabled: boolean; lan: boolean; running: boolean; port: number; token: string | null; hosts: string[] }
/** Karbon verisinin durduğu Supabase projesi. pc: bu bilgisayarın kimliği, old: 0.22 sürümünün yazdığı şirket */
export interface DataCopy { url: string | null; on: boolean; at: string | null; error: string | null; old: string | null; pc: string }
export interface CompanyRow { id: string; ad: string | null; ornek: boolean | null; at: string | null; kayit: number }
export interface SharedLogRow { bilgisayar: string; sira: number; zaman: string; kullanici: string | null; ad_soyad: string | null; islem: string; kayit_turu: string; kayit: string; degisiklikler: LogItem['ch'] | null; kaynak: string | null; ozet: string }
export interface Background { background: boolean; login: boolean; loginSupported: boolean; working: boolean }
export interface NewVersion { version: string; size: number; url: string }
export interface User { username: string; name: string; role: 'yonetici' | 'kullanici'; mustChange: boolean; mustVerify?: boolean; email: string; emailOk: boolean; offline?: boolean }
export interface Account extends User { active: boolean; createdAt: string; lastLogin: string | null; me: boolean }
/** code: yeni oluşturulan kurtarma kodu, yalnızca bir kez gösterilir */
export interface AuthState { setup: boolean; user: User | null; last: string; mail: boolean; twoStep: boolean; cloud?: boolean; code?: string; error?: string }
export interface MailConfig { host: string; port: number; security: 'tls' | 'starttls' | 'yok'; user: string; from: string }
interface AuthApi {
  state(): Promise<AuthState>
  setup(p: { username: string; name: string; password: string; email: string }): Promise<{ user: User; code: string }>
  /** sentTo doluysa giriş, bu adrese giden kodla tamamlanır */
  login(username: string, password: string): Promise<{ user?: User; sentTo?: string }>
  loginCode(code: string): Promise<{ user: User }>
  forgot(id: string): Promise<void>
  forgotCheck(id: string, code: string): Promise<void>
  forgotDone(id: string, code: string, password: string): Promise<User>
  emailStart(email: string, password?: string): Promise<string>
  emailDone(code: string): Promise<User>
  twoStep(on: boolean): Promise<void>
  logout(): Promise<void>
  password(old: string, next: string): Promise<User>
  recover(code: string, username: string, password: string): Promise<{ user: User; code: string }>
  list(): Promise<Account[]>
  save(p: { username: string; name: string; role: string; active: boolean; password: string; isNew: boolean; email: string }): Promise<Account[]>
  remove(username: string): Promise<Account[]>
  newRecovery(): Promise<string>
}
export interface LogRow extends LogItem { n: number; u: string; a: string; h: string }
interface Native {
  logPut(p: { done: LogItem[]; draft: LogItem[] }): Promise<void>
  logList(): Promise<{ rows: LogRow[]; problems: string[]; seal: string; hidden: number }>
  auth: AuthApi
  cloudInfo(): Promise<{ url: string | null }>
  cloudMove(url: string, code: string): Promise<number>
  cloudConnect(url: string): Promise<void>
  cloudDisconnect(): Promise<void>
  forms: {
    /** url boşsa internet formu bağlı değildir */
    list(): Promise<Forms>
    connect(url: string, code: string): Promise<void>
    /** false: projeye ulaşılamadı, bağlantı yalnızca bu bilgisayardan kalktı */
    disconnect(): Promise<boolean>
    send(form: WebForm, days: number): Promise<{ id: string; link: string; expires: string }>
    link(id: string): Promise<string>
    check(): Promise<number>
    seen(id: string): Promise<void>
    remove(id: string): Promise<void>
    mail(subject: string, body: string): Promise<void>
    /** Tedarikçinin anahtarı varsa listesini ve süresini yeniler */
    apiSave(form: WebForm, days: number): Promise<{ id: string; fresh: boolean }>
    /** Formu tarayıcıda açar */
    open(id: string): Promise<void>
    /** Tedarikçinin sistemi gibi API'ye gönderir */
    apiTry(id: string, body: unknown): Promise<{ status: number; duplicate?: boolean }>
    /** İnternetsiz deneme: cevap gelmiş sayılır */
    sample(form: WebForm, answer: unknown, api: boolean): Promise<string>
    apiShow(id: string): Promise<ApiAccess>
    apiRemove(id: string): Promise<void>
  }
  onForms(cb: (n: number) => void): void
  dataInfo(): Promise<DataCopy>
  dataTurn(on: boolean): Promise<void>
  dataList(): Promise<CompanyRow[]>
  /** Şirketin en son eşitlenen satırları, JSON metni */
  dataBase(id: string): Promise<string | null>
  dataBaseSave(id: string, text: string): Promise<void>
  /** Değişiklikleri yazar, read verilirse bütün tabloları döndürür. yok: şirket Supabase'de bulunmuyor */
  dataSync(id: string, changes: Changes, read: boolean): Promise<{ yok?: boolean; surum?: number; veri?: Partial<Tables> }>
  /** İşlem günlüğünün yeni satırlarını gönderir */
  dataLog(id: string): Promise<void>
  dataLogList(id: string): Promise<SharedLogRow[]>
  dataRemove(id: string, name: string): Promise<void>
  /** Örnek şirketin programın içindeki veri sunucusunu açar, adresini verir */
  sampleStart(): Promise<string>
  mailGet(): Promise<MailConfig & { hasPassword: boolean } | null>
  mailSave(p: MailConfig & { password: string; testTo: string }): Promise<{ persisted: boolean }>
  mailClear(): Promise<void>
  onLock(cb: () => void): void
  load(): Promise<{ state: AppState | null; warning?: string }>
  save(text: string): Promise<void>
  pull(r: { id: string; url: string; auth: string; username?: string }): Promise<{ status: number; ok: boolean; text: string }>
  setSecret(id: string, v: string): Promise<{ persisted: boolean }>
  hasSecret(id: string): Promise<boolean>
  serverInfo(): Promise<ServerInfo>
  serverSet(c: { enabled: boolean; lan: boolean }): Promise<ServerInfo>
  serverRotate(): Promise<ServerInfo>
  inboxList(): Promise<Inbox[]>
  inboxRemove(id: string): Promise<void>
  inboxPut(connectionId: string, text: string, reason: string): Promise<void>
  saveFile(name: string, bytes: Uint8Array): Promise<string | null>
  pdf(name: string, title: string): Promise<string | null>
  onInbox(cb: () => void): () => void
  bgInfo(): Promise<Background>
  bgSet(p: Partial<Pick<Background, 'background' | 'login'>>): Promise<Background>
  bgStatus(s: { active: boolean; attention: number }): Promise<void>
  notify(text: string): Promise<void>
  updateInfo(): Promise<{ version: string; supported: boolean }>
  updateCheck(): Promise<NewVersion | null>
  updateInstall(): Promise<void>
  onUpdate(cb: (percent: number) => void): () => void
  onGoto(cb: (page: PageId) => void): void
  onFlush(cb: () => Promise<void> | void): void
}
declare global { interface Window { yaprak?: Native } }
export const native = window.yaprak
const KEY = 'yaprak-veri'

let state: AppState | null = null
let loaded = false
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const uid = () => crypto.randomUUID()

export interface Toast { id: number; text: string; kind: 'ok' | 'hata'; undo?: AppState }
let toasts: Toast[] = [], toastId = 0
export function toast(text: string, kind: Toast['kind'] = 'ok', undo?: AppState) {
  const t = { id: ++toastId, text, kind, undo }
  toasts = [...toasts.slice(-2), t]
  emit()
  setTimeout(() => dismiss(t.id), undo || kind === 'hata' ? 9000 : 4000)
}
export const dismiss = (id: number) => { toasts = toasts.filter(t => t.id !== id); emit() }
export const useToasts = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => toasts)

let timer: ReturnType<typeof setTimeout> | null = null
async function persist() {
  timer = null
  if (!state) return
  const text = JSON.stringify(state)
  try { if (native) await native.save(text); else localStorage.setItem(KEY, text) }
  catch (e) { toast(`Kaydedilemedi: ${(e as Error).message}`, 'hata') }
  await putLog()
}
native?.onFlush(() => sealLog())

/* ---------- İşlem günlüğü ---------- */
// Yazılan metnin her harfi ayrı satır olmasın: beş saniye ara verilince ya da değişikliğin kaynağı değişince satır kesinleşir.
// O ana kadarki hali taslak olarak diskte durur, program çökse de kaybolmaz.
let base: AppState | null = null, why: Why = {}, changed = '', done: LogItem[] = [], idle: ReturnType<typeof setTimeout> | undefined
function cut() {
  clearTimeout(idle)
  if (base && state && base !== state) done.push(...diffState(base, state, why, changed))
  base = state
}
async function putLog() {
  if (!native) { done = []; return }
  const sent = done; done = []
  try { await native.logPut({ done: sent, draft: base && state && base !== state ? diffState(base, state, why, changed) : [] }) }
  catch (e) { done = [...sent, ...done]; toast(`İşlem günlüğüne yazılamadı: ${(e as Error).message}`, 'hata') }
}
/** Bekleyen kaydı ve günlük satırlarını hemen yazar. */
export async function sealLog() { cut(); if (timer) { clearTimeout(timer); await persist() } else await putLog() }
/** Karbon verisinin dışında kalan bir işlemi yazar; parola ve anahtarın kendisi verilmez. */
export function note(op: string, kind: string, rec: string, ch: LogItem['ch'] = []) { cut(); done.push({ t: new Date().toISOString(), op, kind, rec, ch }); void putLog() }

const migrate = (s: AppState): AppState => {
  const e = emptyState()
  return { ...e, ...s, company: { ...e.company, ...s.company }, cbam: { ...e.cbam, ...s.cbam }, gri: { ...e.gri, ...s.gri } }
}
export async function load() {
  try {
    if (native) {
      const r = await native.load()
      state = r.state && migrate(r.state)
      if (r.warning) toast(r.warning, 'hata')
    } else { const t = localStorage.getItem(KEY); state = t ? migrate(JSON.parse(t)) : null }
  } catch (e) { toast(`Veri açılamadı: ${(e as Error).message}`, 'hata') }
  if (native) { try { auth = await native.auth.state() } catch (e) { auth = { setup: false, user: null, last: '', mail: false, twoStep: false, error: (e as Error).message } } }
  base = state
  loaded = true
  emit()
}
/** all verilirse tek tek farklar yerine verinin tamamının değiştiği yazılır */
export function replaceState(s: AppState, w: Why & { all?: [op: string, rec: string] }) {
  cut()
  const prev = state; state = migrate(s); changed = new Date().toISOString()
  if (w.all) { done.push(replaced(prev, state, ...w.all, changed)); base = state } else { why = w; cut(); why = {} }
  toasts = toasts.filter(t => !t.undo); emit(); void persist()
}
/** Veriyi Supabase'e bağlayan alanları değiştirir. Kullanıcının işlemi değildir: günlüğe yazılmaz, geri alma bildirimini kapatmaz. */
export function link(fn: (s: AppState) => AppState) { cut(); state = base = fn(state!); emit(); void persist() }
/** Durumu değiştirir ve kaydı planlar. undoText verilirse geri alınabilir bildirim gösterir. */
export function update(fn: (s: AppState) => AppState, undoText?: string, w: Why = {}) {
  if (w.src !== why.src || w.auto !== why.auto || w.op !== why.op) { cut(); why = w }
  const prev = state!
  state = fn(prev)
  // Eski bir geri alma, arada yapılan değişiklikleri de silerdi
  toasts = toasts.filter(t => !t.undo)
  if (timer) clearTimeout(timer)
  timer = setTimeout(persist, 400)
  changed = new Date().toISOString(); clearTimeout(idle); idle = setTimeout(() => { cut(); void putLog() }, 5000)
  if (undoText) toast(undoText, 'ok', prev); else emit()
}
export const getState = () => state!
export const useStore = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => state)
export const useLoaded = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => loaded)
export const useApp = () => useStore()!

export const factorMap = (s: Pick<AppState, 'customFactors' | 'factorOverrides'>): Map<string, Factor> =>
  new Map([...FACTORS.map(f => s.factorOverrides[f.id] ? { ...f, ...s.factorOverrides[f.id] } as Factor : f), ...s.customFactors].map(f => [f.id, f]))
export function useFactors() {
  const s = useApp()
  return useMemo(() => factorMap(s), [s.customFactors, s.factorOverrides])
}

/* ---------- Faktör arama penceresi ---------- */
export interface PickerRequest { title?: string; scopes?: Scope[]; packId?: string; query?: string; done: (id: string) => void }
let picker: PickerRequest | null = null
/** Bu oturumda aranıp seçilen paket faktörleri; büyük paketlerde açılır listelerde yalnızca kullanılanlarla birlikte bunlar görünür */
export const picked = new Set<string>()
export const openPicker = (r: PickerRequest | null) => { picker = r; emit() }
export const usePicker = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => picker)
export const SEARCH = 'ara:'
/** Açılır listeden gelen değer "Faktör ara" ise pencereyi açar, değilse doğrudan uygular */
export const choose = (v: string, done: (id: string) => void, r: Omit<PickerRequest, 'done'> = {}) => v === SEARCH ? openPicker({ ...r, done }) : done(v)

/* ---------- Yönlendirme ---------- */
export type PageId = 'ana' | 'ornek' | 'veritabani' | 'pano' | 'faaliyet' | 'aktarim' | 'sevkiyat' | 'tedarikci' | 'baglanti' | 'akis' | 'urun' | 'cbam' | 'gri' | 'gunluk' | 'anaveri' | 'faktor' | 'kurulus' | 'guncelleme' | 'kullanicilar' | 'eposta' | 'hesapyeri'
export interface Route { page: PageId; id?: string }
let route: Route = { page: 'ana' }
export const go = (page: PageId, id?: string) => { route = { page, id }; emit(); document.querySelector('main')?.scrollTo(0, 0) }
export const useRoute = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => route)

/* ---------- Oturum: yalnızca masaüstü programında ---------- */
let auth: AuthState | null = null
export function setAuth(a: AuthState) {
  // Sonraki kullanıcı öncekinin değişikliğini geri alamasın, onun açtığı sayfada başlamasın
  if (a.user?.username !== auth?.user?.username) { toasts = []; picker = null; route = { page: 'ana' } }
  auth = a; emit()
}
/** Ana süreçteki güncel durumu alır; code yeni kurtarma kodudur */
export const refreshAuth = async (code?: string) => setAuth({ ...await native!.auth.state(), code })
export const getAuth = () => auth
export const useAuth = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => auth)
native?.onLock(() => { void sealLog(); if (auth?.user) setAuth({ ...auth, user: null, code: undefined, last: auth.user.username }) })

/* ---------- İnternet formları: ana süreçte durur, yedeğe ve veri dosyasına girmez ---------- */
export interface Forms { url: string | null; items: SentForm[]; keys: ApiKey[] }
export interface ApiAccess { id: string; form: WebForm; expires: string; key: string; address: string; guide: string }
let forms: Forms = { url: null, items: [], keys: [] }
export async function loadForms() { if (native) { forms = await native.forms.list(); emit() } }
export const useForms = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => forms)
native?.onForms(n => { if (auth?.user) { void loadForms().catch(() => {}); toast(`${nf(n)} tedarikçi cevabı geldi, Tedarikçi verisi sayfasında onayınızı bekliyor`) } })

let dataCopy: DataCopy | null = null
export async function loadData() { if (native) { dataCopy = await native.dataInfo(); emit() } }
export const getDataCopy = () => dataCopy
export const useDataCopy = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => dataCopy)

/* ---------- Biçim ---------- */
export const nf = (n: number, d = 0) => (Object.is(n, -0) ? 0 : n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d })
/** Büyüklüğe göre anlamlı hane */
export const num = (n: number) => { const a = Math.abs(n); return nf(n, a === 0 || a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 3 : 5) }
/** Miktar, okuma ve akış değerleri: virgülden sonra hep iki basamak, Excel çıktısıyla aynı. Yuvarlanınca sıfır görünecek kadar küçükse anlamlı hanesi yazılır. */
export const exact = (n: number) => n !== 0 && Math.abs(n) < .005 ? num(n) : nf(n, 2)
/** Emisyon faktörü: çarpım elle denetlenebilsin diye dört haneye kadar */
export const rate = (n: number) => n !== 0 && Math.abs(n) < .0005 ? num(n) : n.toLocaleString('tr-TR', { maximumFractionDigits: 4 })
export const tons = (kg: number) => num(kg / 1000)
export const pct = (x: number, d = 1) => `%${nf(x * 100, d)}`
const MON = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
export const monthName = (m: number) => MON[m]
export const periodLabel = (p: string) => `${MON[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`

declare global { interface Window { claude?: { use(name: 'downloads'): Promise<{ save(f: { filename: string; data: Blob }): Promise<unknown> } | null> } } }
export async function savePdf(name: string, title: string) {
  if (native) { const p = await native.pdf(name, title); if (p) toast(`Kaydedildi: ${p}`) }
  else if (window.claude) throw new Error('PDF çıktısı masaüstü sürümünde alınır. Buradan Excel dosyasını indirebilirsiniz.')
  else window.print()
}
export async function saveFile(name: string, bytes: Uint8Array | string) {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes
  if (native) { const p = await native.saveFile(name, data); if (p) toast(`Kaydedildi: ${p}`); return }
  // Yayımlanan önizleme indirmeye yalnızca bu yoldan izin verir
  if (window.claude) {
    const d = await window.claude.use('downloads')
    if (!d) throw new Error('Bu önizlemede dosya indirilemiyor. Masaüstü sürümünü kullanın.')
    await d.save({ filename: name, data: new Blob([data as BlobPart]) })
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data as BlobPart]))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export const run = (p: Promise<unknown>) => { p.catch(e => toast((e as Error).message, 'hata')) }
