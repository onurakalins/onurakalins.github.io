import { isBlank } from './data/ornek'
import { toTables } from './engine/veritabani'
import { factorMap, getAuth, getState, loadData, native, subscribe } from './store'

const WAIT = 15000, RETRY = 5 * 60000
/** Karbon verisinin güncel hâlini Supabase'e yazar. Boş program kopyayı silmesin diye hiçbir şey göndermez. */
export async function writeCopy(force = false): Promise<boolean> {
  const s = getState()
  if (!native || !s) return false
  if (isBlank(s)) { if (force) throw new Error('Programda yazılacak veri yok.'); return false }
  try { return await native.dataSave(toTables(s, factorMap(s)), force) } finally { await loadData() }
}
/** Yazma açıkken her değişiklikten kısa süre sonra kopyayı günceller */
export function startCopy() {
  if (!native) return
  let seen: unknown = null, user: string | undefined, timer: ReturnType<typeof setTimeout> | undefined
  const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(async () => {
    if (!getAuth()?.user) return
    try { if ((await native!.dataInfo()).on) await writeCopy() } catch { later(RETRY) }
  }, ms) }
  const look = () => { const s = getState(), u = getAuth()?.user?.username; if (u && s && (s !== seen || u !== user)) { seen = s; later(WAIT) } user = u }
  subscribe(look); look()
}
