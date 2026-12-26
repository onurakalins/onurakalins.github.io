import { isBlank } from './data/ornek'
import { applyChanges, countChanges, diffTables, fromTables, received, toTables, type Tables } from './engine/veritabani'
import type { AppState } from './engine/types'
import { factorMap, getAuth, getState, link, loadData, native, replaceState, subscribe, uid, update } from './store'

const WAIT = 3000, RETRY = 5 * 60000
/** Supabase'de en son görülen satırlar; programdaki veriyle farkı gönderilmeyi bekleyen değişikliktir */
let base: { id: string; t: Partial<Tables> } | null = null
let busy = 0, state = { busy: false, waiting: false }
const subs = new Set<() => void>()
export const syncState = () => state
export const onSync = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
const tell = (p: Partial<typeof state>) => { state = { ...state, ...p }; subs.forEach(f => f()) }

const tables = (s: AppState) => toTables(s, factorMap(s))
const keep = async (id: string, t: Partial<Tables>) => { base = { id, t }; await native!.dataBaseSave(id, JSON.stringify(t)) }
const recall = async (id: string) => { if (base?.id === id) return base.t; const text = await native!.dataBase(id); if (!text) return null; const t = JSON.parse(text) as Partial<Tables>; base = { id, t }; return t }

/** Adresi başka bir sunucuya çevrilen bağlantının kayıtlı parolası yeni sunucuya gitmesin */
async function dropSecrets(a: AppState, b: AppState) {
  const host = (u: string) => { try { return new URL(u).origin } catch { return '' } }
  for (const c of b.connections) { const was = a.connections.find(x => x.id === c.id); if (was && host(was.url) !== host(c.url)) await native!.setSecret(c.id, '') }
}

async function work(read: boolean): Promise<number> {
  const info = await native!.dataInfo()
  if (!info.on || !getState()) return 0
  if (!getState().sirket) {
    // Boş program Supabase'de boş bir şirket açmaz
    if (isBlank(getState())) return 0
    link(x => ({ ...x, sirket: info.old ?? uid() }))
  }
  if (getState().connections.some(c => c.schedule && !c.schedule.pc)) link(x => ({ ...x, connections: x.connections.map(c => c.schedule && !c.schedule.pc ? { ...c, schedule: { ...c.schedule, pc: info.pc } } : c) }))
  const s = getState(), id = s.sirket!, local = tables(s)
  let from = await recall(id)
  if (!from) {
    const r = await native!.dataSync(id, {}, true)
    // Şirket orada yoksa ya da eski sürümün tek yönlü kopyasıysa programdaki veri yazılır; değilse Supabase'deki geçerlidir
    from = r.yok ? {} : received(r.veri!)
    if (!r.yok && r.surum === 2) return adopt(id, from, s, local, s)
  }
  const ch = diffTables(from, local), count = countChanges(ch)
  if (!count && !read) return 0
  const r = await native!.dataSync(id, ch, read)
  if (r.yok) {
    await native!.dataTurn(false); link(({ sirket: _, ...x }) => x); base = null
    throw new Error("Bu şirket Supabase'den silinmiş. Veri bu bilgisayarda duruyor. Yeniden yazmak için Veritabanı sayfasını açın.")
  }
  if (!read) { await keep(id, applyChanges(from, ch)); return count }
  return adopt(id, received(r.veri!), s, local, getState())
}
/** Supabase'den gelen satırları programa alır. İstek sürerken yapılan değişiklikler korunur. */
async function adopt(id: string, rows: Partial<Tables>, asked: AppState, local: Tables, now: AppState): Promise<number> {
  if (now.sirket !== id) return 0
  const mine = now === asked ? local : tables(now), next = fromTables(now === asked ? rows : applyChanges(rows, diffTables(local, mine)), now, mine)
  if (next !== now) update(() => next, undefined, { src: 'Supabase', auto: true })
  await keep(id, rows); await dropSecrets(now, next)
  // Tabloda elle değişen bir miktarın emisyonu yeniden hesaplanıp geri yazılır
  const full = next === now ? mine : tables(next), ch = diffTables(rows, full)
  if (countChanges(ch)) { await native!.dataSync(id, ch, false); await keep(id, applyChanges(rows, ch)) }
  return countChanges(diffTables(mine, full))
}

let running: Promise<unknown> = Promise.resolve()
const queue = <T,>(fn: () => Promise<T>): Promise<T> => {
  const r = running.then(async () => { busy++; tell({ busy: true }); try { return await fn() } finally { busy--; tell({ busy: busy > 0 }); await loadData() } })
  running = r.catch(() => {}); return r
}
/** Bekleyen değişiklikleri yazar; read verilirse bütün tabloları yeniden okur. Dönen sayı değişen satırdır. */
export const sync = (read: boolean) => queue(async () => {
  const n = await work(read); tell({ waiting: false })
  const id = getState()?.sirket
  if (read && id && (await native!.dataInfo()).on) await native!.dataLog(id)
  return n
})
/** Supabase'deki bir şirketi açar; programdaki verinin yerine geçer */
export const openCompany = (id: string, name: string) => queue(async () => {
  const r = await native!.dataSync(id, {}, true)
  if (r.yok) throw new Error("Bu şirket Supabase'de artık yok.")
  const rows = received(r.veri!), prev = getState() as AppState | null, next = { ...fromTables(rows, null), sirket: id }
  await native!.dataTurn(true); await keep(id, rows)
  replaceState(next, { all: ["Supabase'den açma", name] }); if (prev) await dropSecrets(prev, next)
  return prev
})
/** Şu anki veriyi Supabase'de yeni bir şirket olarak başlatır */
export const newCompany = async () => { await native!.dataTurn(true); link(x => ({ ...x, sirket: undefined })); return sync(true) }

/** Açılışta ve girişte Supabase'den okur, her değişiklikten kısa süre sonra yazar */
export function startSync() {
  if (!native) return
  let seen: AppState | null = null, user: string | undefined, timer: ReturnType<typeof setTimeout> | undefined, first = true
  const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(async () => {
    if (!getAuth()?.user) return
    try { const read = first; await sync(read); first = false } catch { later(RETRY) }
  }, ms) }
  const look = () => {
    const s = getState(), u = getAuth()?.user?.username
    if (u !== user) { user = u; first = true; if (u && s) { seen = s; later(0) } }
    else if (u && s && s !== seen) { seen = s; if (s.sirket) tell({ waiting: true }); later(WAIT) }
  }
  subscribe(look); look()
}
