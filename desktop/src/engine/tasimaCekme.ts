import type { RawRow } from './importer'
import { dotted, flatten } from './master'
import { DEFAULT_SCHEDULE, hasToken, pullWindow, rowLimitHit } from './sync'
import { CHILD, guessShipColumns, planShipments, SHIP_FIELDS, type ShipOptions, type ShipPlan } from './tasima'
import type { AppState, Connection, ShipMap } from './types'

const PICK = 'DeliveryDocument,ActualGoodsMovementDate,ActualDeliveryRoute,IncotermsClassification,ShippingType', ITEM = ['Plant', 'Material', 'ItemGrossWeight', 'ItemWeightUnit'].map(x => `to_DeliveryDocumentItem/${x}`).join(',')
const deliveries = (service: string, set: string, extra: string) => `/sap/opu/odata/sap/${service}/${set}?$select=${PICK},${extra},${ITEM}&$expand=to_DeliveryDocumentItem&$filter=ActualGoodsMovementDate ge datetime'{baslangic}' and ActualGoodsMovementDate le datetime'{bitis}'&$inlinecount=allpages`
/** S/4HANA'nın standart teslimat servisleri. Yalnızca mal çıkışı ya da girişi yapılmış teslimatlar gelir. */
export const S4_SHIP = { giden: deliveries('API_OUTBOUND_DELIVERY_SRV', 'A_OutbDeliveryHeader', 'ShipToParty,ReceivingPlant'), gelen: deliveries('API_INBOUND_DELIVERY_SRV', 'A_InbDeliveryHeader', 'Supplier') } as const

/** Teslimatın içindeki kalemler ayrı satırlara açılır, başlık alanları her satırda yinelenir. */
export function explode(rows: RawRow[]): RawRow[] {
  return rows.flatMap(r => {
    const lists = Object.entries(r).flatMap(([k, v]) => { const l = Array.isArray(v) ? v : Array.isArray((v as { results?: unknown } | null)?.results) ? (v as { results: unknown[] }).results : null, o = l?.filter((x): x is RawRow => !!x && typeof x === 'object'); return o?.length && !('Language' in o[0]) ? [[k, o] as const] : [] })
    // Hem kalem hem ayak listesi gelirse en uzun olan açılır; ikisini çarpmak ağırlığı katlardı
    const [key, list] = lists.sort((a, b) => b[1].length - a[1].length)[0] ?? []
    if (!key || !list) return [flatten(r)]
    const { [key]: _, ...head } = r, top = flatten(head)
    return list.map((x, i) => ({ ...top, ...flatten(x, `${key}.`), ...(i && { [CHILD]: `${key}.` }) }))
  })
}
export const shipColumns = (rows: RawRow[]) => [...new Set(rows.slice(0, 200).flatMap(r => Object.keys(r)))].filter(c => c !== CHILD)
/** Bağlantının ilk eşlemesi. Standart serviste yön adresten bellidir. */
export function startShipMap(c: Connection, columns: string[]): ShipMap {
  const direction = /A_OutbDelivery/i.test(c.url) ? 'giden' as const : /A_InbDelivery/i.test(c.url) ? 'gelen' as const : undefined
  return { cols: guessShipColumns(columns), fixed: direction ? { direction } : {}, vehicles: {}, km: {} }
}
/** Satırlar sevkiyata benziyor mu */
export const looksShipped = (columns: string[]) => { const g = guessShipColumns(columns); return !!(g.no && g.date && g.weight && (g.route || g.vehicle || g.origin || g.carrier || g.payer)) }

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** Sorguda tarih aralığı yoksa neyin silindiği bilinemez, aralık verilmez */
export function shipOptions(c: Connection, now: Date): ShipOptions {
  const w = pullWindow({ months: c.schedule?.months ?? DEFAULT_SCHEDULE.months, current: true }, now)
  return { source: 'api', conn: c.type === 'webhook' ? undefined : c.id, dot: dotted(c), span: hasToken(c) ? [day(w.start), day(w.end)] : undefined }
}
export const shipWrites = (p: ShipPlan) => p.items.filter(i => i.status === 'yeni' || i.status === 'guncel' || i.status === 'silinecek').length
export function describeShipments(p: ShipPlan): string {
  const c = (x: ShipPlan['items'][number]['status']) => p.items.filter(i => i.status === x).length, parts = [[c('yeni'), 'yeni sevkiyat'], [c('guncel'), 'güncellendi'], [c('silinecek'), 'silindi']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`), clash = c('cakisma')
  return (parts.join(', ') || 'Yeni sevkiyat yok') + (clash ? `. ${clash} sevkiyat başka kaynaktan girildiği için atlandı` : '')
}
/**
 * Otomatik çekilen sevkiyatların gözetimsiz yazılıp yazılamayacağı. hold: hiçbir şey yazılmaz.
 * wait: eksiği olmayanlar yazılır, kalanı gelen kutusunda bekler; sevkiyatlar birbirinden bağımsızdır.
 */
export function decideShipments(s: AppState, c: Connection, rows: RawRow[], now: Date): { hold: string } | { ships: ShipPlan; wait?: string } {
  const m = c.shipMap; if (!m) return { hold: 'Sütunlar henüz eşlenmedi' }
  const limit = rowLimitHit(c, rows.length); if (limit) return { hold: `Yanıt ${limit} satırlık sınıra dayandı, eksik olabilir. Parametrelere daha büyük bir RowCount ekleyin` }
  const have = new Set(rows.flatMap(r => Object.keys(r))), gone = SHIP_FIELDS.filter(f => m.cols[f.key] && !have.has(m.cols[f.key]!)).map(f => m.cols[f.key])
  if (gone.length) return { hold: `Beklenen sütun gelmedi: ${gone.join(', ')}` }
  const p = planShipments(s, rows, m, shipOptions(c, now)), bad = p.items.filter(i => i.status === 'hata'), lost = p.items.filter(i => i.status === 'silinecek').length, jump = p.items.find(i => i.jump)
  if (p.items.every(i => i.status === 'hata' || i.status === 'silinecek')) return { hold: `Hiçbir sevkiyat alınamadı. ${bad[0]?.message ?? ''}` }
  if (lost) return { hold: `Daha önce gelen ${lost} sevkiyat artık kaynakta yok` }
  if (jump) return { hold: `${jump.no}: ağırlık ya da mesafe %50'den fazla değişti` }
  if (c.schedule?.approve && shipWrites(p)) return { hold: `${shipWrites(p)} sevkiyat onayınızı bekliyor` }
  return { ships: p, ...(bad.length && { wait: `${bad.length} sevkiyat bilgi bekliyor. ${bad[0].message}` }) }
}
