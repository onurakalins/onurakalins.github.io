import { parsePayload } from './engine/importer'
import { applySync, buildUrl, changes, decideAuto, describe, isDue } from './engine/sync'
import type { Connection, RunLevel } from './engine/types'
import { factorMap, getState, native, toast, uid, update } from './store'

/** Tekrar denemek işe yaramaz, SAP hesabını kilitleyebilir. */
export class AuthError extends Error {}

export async function pullText(c: Connection): Promise<string> {
  if (!native) throw new Error('Sistem bağlantıları masaüstü sürümünde çalışır.')
  if (c.auth !== 'none' && !await native.hasSecret(c.id)) throw new AuthError('Parola ya da anahtar kayıtlı değil. Bağlantıyı açıp yeniden girin.')
  const r = await native.pull({ id: c.id, url: buildUrl(c), auth: c.auth, username: c.username })
  if (r.status === 401 || r.status === 403) throw new AuthError(`Sunucu erişimi reddetti (${r.status}). Kullanıcı adı, parola ve yetkileri kontrol edin.`)
  if (!r.ok) throw new Error(`Sunucu ${r.status} hatası döndürdü.`)
  if (/^\s*(<!doctype html|<html)/i.test(r.text)) throw new AuthError('Sunucu veri yerine bir web sayfası döndürdü. Oturum açma sayfası olabilir; kullanıcı adı ve parolayı kontrol edin.')
  return r.text
}

export function mark(id: string, auto: boolean, level: RunLevel, text: string, extra: Partial<Connection> = {}) {
  const at = new Date().toISOString()
  update(x => ({ ...x, connections: x.connections.map(c => c.id === id ? { ...c, ...extra, lastRun: at, lastStatus: text, lastLevel: level, log: [{ at, auto, level, text }, ...(c.log ?? [])].slice(0, 20) } : c) }))
}

const retry = new Map<string, { at: number; n: number }>()
export const clearRetry = (id: string) => { retry.delete(id) }

async function runAuto(c: Connection) {
  try {
    const text = await pullText(c)
    // Çekme sürerken bağlantı silinmiş ya da değişmiş olabilir
    const s = getState(), now = s?.connections.find(x => x.id === c.id)
    if (!now?.schedule) return
    const rows = parsePayload(text, now.rowPath)
    if (!rows.length) throw new Error('Yanıtta kayıt bulunamadı.')
    const factors = factorMap(s), d = decideAuto(s, now, rows, factors, new Date())
    retry.delete(c.id)
    const done = { lastAuto: new Date().toISOString() }
    if ('hold' in d) {
      await native!.inboxPut(c.id, text, d.hold)
      mark(c.id, true, 'bekliyor', d.hold, done)
      toast(`${now.name}: ${d.hold}. Sistem bağlantılarından inceleyin.`, 'hata')
      return
    }
    if (d.items.length) update(x => applySync(x, d.items, now, now.mapping!.target, uid))
    mark(c.id, true, 'ok', describe(d.items), done)
    if (changes(d.items)) toast(`${now.name}: ${describe(d.items)}`)
  } catch (e) {
    if (!getState()?.connections.some(x => x.id === c.id)) return
    const msg = (e as Error).message
    if (e instanceof AuthError) { mark(c.id, true, 'hata', msg, { paused: msg }); toast(`${c.name}: otomatik çekme durduruldu. ${msg}`, 'hata'); return }
    const n = (retry.get(c.id)?.n ?? 0) + 1
    retry.set(c.id, { n, at: Date.now() + Math.min(240, 15 * 2 ** (n - 1)) * 60000 })
    mark(c.id, true, 'hata', msg)
    if (n === 1) toast(`${c.name}: ${msg} Otomatik olarak yeniden denenecek.`, 'hata')
  }
}

let busy = false
export async function tick() {
  const s = getState()
  if (busy || !native || !s) return
  busy = true
  try {
    for (const c of s.connections) if (isDue(c, new Date()) && Date.now() >= (retry.get(c.id)?.at ?? 0)) await runAuto(c)
  } finally { busy = false }
}
/** Program açıkken yarım dakikada bir takvime bakar; açılışta kaçırılan çekmeyi yapar. */
export function startScheduler() {
  if (!native) return
  setTimeout(tick, 3000)
  setInterval(tick, 30000)
}
