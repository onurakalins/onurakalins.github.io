import { T } from './dil'
import { parsePayload, rowsFromJson, type RawRow } from './engine/importer'
import { applyMaster, decideMaster, describeMaster, flatten, writes } from './engine/master'
import { applyShipments } from './engine/tasima'
import { decideShipments, describeShipments, explode, shipWrites } from './engine/tasimaCekme'
import { applySync, buildUrl, changes, decideAuto, describe, isDue } from './engine/sync'
import type { Connection, RunLevel } from './engine/types'
import { sync } from './esitleme'
import { factorMap, getDataCopy, getState, go, native, subscribe, toast, uid, update, type DataCopy } from './store'

/** Tekrar denemek işe yaramaz, SAP hesabını kilitleyebilir. */
export class AuthError extends Error {}

export async function pullText(c: Connection): Promise<string> {
  if (!native) throw new Error('Sistem bağlantıları masaüstü sürümünde çalışır.')
  if (c.auth !== 'none' && !await native.hasSecret(c.id)) throw new AuthError('Parola ya da anahtar kayıtlı değil. Bağlantıyı açıp yeniden girin.')
  const first = buildUrl(c), text = await get(c, first)
  return text.trimStart().startsWith('<') ? text : follow(c, first, text)
}

const MAX_TEXT = 25 * 1024 * 1024
interface Feed { d?: { __next?: string; __count?: string | number }; '@odata.nextLink'?: string; '@odata.count'?: number }
/** SAP Gateway uzun listeyi sayfalara böler. Bütün sayfalar tek yanıtta birleştirilir; bir sayfa bile alınamazsa çekme başarısız sayılır. */
async function follow(c: Connection, first: string, text: string): Promise<string> {
  let page: Feed
  try { page = JSON.parse(text) } catch { throw new Error('Yanıt geçerli bir JSON ya da XML değil.') }
  if (!page || typeof page !== 'object') return text
  const all = page, rows = rowsFromJson(page, c.rowPath), total = Number(page.d?.__count ?? page['@odata.count'] ?? 0), seen = new Set([first])
  let next = page.d?.__next ?? page['@odata.nextLink'], at = first, size = text.length
  while (next) {
    // Bağlantı sunucunun iç adını taşıyabilir. Parola başka sunucuya gitmesin diye yalnızca yol ve sorgu alınır.
    const u = new URL(next, at)
    at = new URL(u.pathname + u.search, new URL(first).origin).href
    if (seen.has(at) || seen.size >= 500) throw new Error('Sunucu aynı sayfayı yineliyor, liste tamamlanamadı.')
    seen.add(at)
    const t = await get(c, at)
    if ((size += t.length) > MAX_TEXT) throw new Error('Liste 25 MB sınırını aşıyor. Adrese $select ve $filter ekleyerek daraltın.')
    page = JSON.parse(t)
    for (const r of rowsFromJson(page, c.rowPath)) rows.push(r)
    next = page.d?.__next ?? page['@odata.nextLink']
  }
  if (total > rows.length && !/[?&](\$|%24)(top|skip)=/i.test(first)) throw new Error(`Sunucu ${total} kaydın yalnızca ${rows.length} tanesini gönderdi. Liste eksik olduğu için alınmadı.`)
  if (seen.size === 1) return text
  delete all.d?.__next; delete all['@odata.nextLink']
  return JSON.stringify(all)
}
/** Bağlantının satırları; ana veride iç içe alanlar düz sütuna iner. */
export const rowsOf = (c: Connection, text: string): RawRow[] => { const rows = parsePayload(text, c.rowPath); return c.ships ? explode(rows) : c.master ? rows.map(r => flatten(r)) : rows }

/** Kayıt gelmediyse nedenini söyler: yanlış kayıt yolu en sık karşılaşılan durumdur. */
export const noRows = (c: Connection, text: string) => c.rowPath?.trim() && parsePayload(text).length
  ? `Yanıtta "${c.rowPath}" adlı kayıt yolu yok ama kayıt var. Bağlantıyı açıp "Kayıt yolu" alanını boş bırakın, program kayıtları kendisi bulur.`
  : 'Yanıtta kayıt bulunamadı. Seçilen aralıkta veri olmayabilir, adresi ve sorguyu kontrol edin.'

async function get(c: Connection, url: string): Promise<string> {
  const r = await native!.pull({ id: c.id, url, auth: c.auth, username: c.username })
  if (r.status === 401 || r.status === 403) throw new AuthError(`Sunucu erişimi reddetti (${r.status}). Kullanıcı adı, parola ve yetkileri kontrol edin.`)
  if (!r.ok) throw new Error(`Sunucu ${r.status} hatası döndürdü.`)
  if (/^\s*(<!doctype html|<html)/i.test(r.text)) throw new AuthError('Sunucu veri yerine bir web sayfası döndürdü. Oturum açma sayfası olabilir; kullanıcı adı ve parolayı kontrol edin.')
  return r.text
}

const auto = (c: Connection) => ({ src: c.name, auto: true })
export function mark(id: string, scheduled: boolean, level: RunLevel, text: string, extra: Partial<Connection> = {}) {
  const at = new Date().toISOString()
  update(x => ({ ...x, connections: x.connections.map(c => c.id === id ? { ...c, ...extra, lastRun: at, lastStatus: text, lastLevel: level, log: [{ at, auto: scheduled, level, text }, ...(c.log ?? [])].slice(0, 20) } : c) }), undefined, scheduled ? { src: getState().connections.find(c => c.id === id)?.name, auto: true } : {})
}

export const needsYou = (cs: Connection[]) => cs.filter(c => c.paused || c.lastLevel === 'hata' || c.lastLevel === 'bekliyor').length

const retry = new Map<string, { at: number; n: number }>()
export const clearRetry = (id: string) => { retry.delete(id) }

/** Pencere kapalıysa işletim sistemi bildirimi de gösterilir. */
const alarm = (text: string) => { toast(text, 'hata'); void native!.notify(T(text)).catch(() => {}) }

async function runAuto(c: Connection) {
  try {
    const text = await pullText(c)
    // Çekme sürerken bağlantı silinmiş ya da değişmiş olabilir
    const s = getState(), now = s?.connections.find(x => x.id === c.id)
    if (!now?.schedule) return
    const rows = rowsOf(now, text)
    if (!rows.length) throw new Error(noRows(now, text))
    const factors = factorMap(s), d = now.ships ? decideShipments(s, now, rows, new Date()) : now.master ? decideMaster(s, now, rows, factors) : decideAuto(s, now, rows, factors, new Date())
    retry.delete(c.id)
    const done = { lastAuto: new Date().toISOString() }
    if ('hold' in d) {
      await native!.inboxPut(c.id, text, d.hold)
      mark(c.id, true, 'bekliyor', d.hold, done)
      alarm(`${now.name}: ${d.hold}. Sistem bağlantılarından inceleyin.`)
      return
    }
    if ('ships' in d) {
      const n = shipWrites(d.ships), said = describeShipments(d.ships)
      if (n) update(x => applyShipments(x, d.ships, uid), undefined, auto(now))
      if (d.wait) await native!.inboxPut(c.id, text, d.wait)
      mark(c.id, true, d.wait ? 'bekliyor' : 'ok', d.wait ? `${said}. ${d.wait}` : said, done)
      if (d.wait) alarm(`${now.name}: ${d.wait}. Sistem bağlantılarından tamamlayın.`)
      else if (n) toast(`${now.name}: ${said}`)
      return
    }
    if ('plan' in d) {
      const n = writes(d.plan).length, text = describeMaster(d.plan)
      if (n) update(x => applyMaster(x, now.master!, d.plan, uid), undefined, auto(now))
      mark(c.id, true, 'ok', text, done)
      if (n) toast(`${now.name}: ${text}`)
      return
    }
    if (d.items.length) update(x => applySync(x, d.items, now, now.mapping!.target, uid), undefined, auto(now))
    mark(c.id, true, 'ok', describe(d.items), done)
    if (changes(d.items)) toast(`${now.name}: ${describe(d.items)}`)
  } catch (e) {
    if (!getState()?.connections.some(x => x.id === c.id)) return
    const msg = (e as Error).message
    if (e instanceof AuthError) { mark(c.id, true, 'hata', msg, { paused: msg }); alarm(`${c.name}: otomatik çekme durduruldu. ${msg}`); return }
    const n = (retry.get(c.id)?.n ?? 0) + 1
    retry.set(c.id, { n, at: Date.now() + Math.min(240, 15 * 2 ** (n - 1)) * 60000 })
    mark(c.id, true, 'hata', msg)
    if (n === 1) alarm(`${c.name}: ${msg} Otomatik olarak yeniden denenecek.`)
  }
}

/** Veri Supabase'deyken takvimi yalnızca kuran bilgisayar yürütür; parola da yalnızca ondadır */
export const elsewhere = (c: Connection, info: DataCopy | null) => !!info?.on && !!c.schedule?.pc && c.schedule.pc !== info.pc
let busy = false
export async function tick() {
  const s = getState()
  if (busy || !native || !s) return
  busy = true
  try {
    // Malzeme tedarikçiyi, sayaç tesisi, tüketim malzemeyi arar: önce onlar güncellensin
    const rank = (c: Connection) => !c.master ? 2 : c.master === 'tesis' || c.master === 'tedarikci' ? 0 : 1
    const info = getDataCopy(), due = (c: Connection) => isDue(c, new Date()) && Date.now() >= (retry.get(c.id)?.at ?? 0) && !elsewhere(c, info)
    if (!s.connections.some(due)) return
    // Başka bilgisayarda yapılan değişikliğin üzerine değil, Supabase'deki güncel veriye eklensin
    if (info?.on) await sync(true).catch(() => {})
    for (const c of [...getState().connections].sort((a, b) => rank(a) - rank(b))) if (due(c)) await runAuto(c)
  } finally { busy = false }
}
/** Program açıkken yarım dakikada bir takvime bakar; açılışta kaçırılan çekmeyi yapar. */
export function startScheduler() {
  if (!native) return
  let last = ''
  const report = () => {
    const cs = getState()?.connections ?? [], st = { active: cs.some(c => c.schedule && c.type !== 'webhook'), attention: needsYou(cs) }, k = JSON.stringify(st)
    if (k !== last) { last = k; void native!.bgStatus(st).catch(() => {}) }
  }
  subscribe(report); report()
  native.onGoto(p => go(p))
  setTimeout(tick, 3000)
  setInterval(tick, 30000)
}
