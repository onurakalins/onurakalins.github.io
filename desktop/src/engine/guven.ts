import { unknownPlates } from './arac'
import { ay, exact, nf, pct } from './bicim'
import { computeRows, siteShare, sumRows, type Row } from './calc'
import { computeFlow } from './flow'
import { fold } from './importer'
import { dataOf, type Notes } from './iso'
import { byCategory, categoryOf, reasonKey } from './kapsam'
import { freightCalculator, freightWarnings, NO_OWNER } from './tasima'
import { expiring } from './tedarikci'
import type { AppState, Factor } from './types'

/* ---------- Veri kontrolü ---------- */
/** hata: toplam yanlış ya da eksik olabilir. uyari: bakılması gerekir. bilgi: raporda açıklanması iyi olur */
export type Level = 'hata' | 'uyari' | 'bilgi'
export interface Target { page: 'faaliyet' | 'filo' | 'sevkiyat' | 'faktor' | 'kurulus' | 'akis' | 'tedarikci' | 'iso' | 'gri' | 'anaveri'; id?: string }
export interface Finding { key: string; level: Level; title: string; why: string; count: number; go: Target; items: { text: string; go?: Target }[]; /** Kuruluşun bu durumu kabul etme gerekçesi */ accepted?: string }

const GRID = new Set(['el-dist', 'el-trans']), TR = /^(tr|tur|turkiye|turkey)$/
/** Türkiye şebeke faktörü başka ülkedeki tesiste kullanılıyor mu */
export const foreignGrid = (country: string | undefined, factorId: string) => GRID.has(factorId) && !!country?.trim() && !TR.test(fold(country).replace(/[^a-z]/g, ''))
const acceptKey = (year: number, key: string) => `kabul ${year} ${key}`
const shown = <T,>(list: T[], f: (x: T) => { text: string; go?: Target }) => list.slice(0, 8).map(f)
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** Yılın bitmiş son ayı; bitmemiş ayın boş olması eksik sayılmaz */
export const lastMonth = (year: number, now: string) => { const [y, m] = now.split('-').map(Number); return year < y ? 12 : year > y ? 0 : m - 1 }

export interface Coverage { siteId: string; site: string; factorId: string; name: string; scope: number; kg: number; months: number[]; missing: number[] }
/** Tesis ve kaynak başına hangi ayda kayıt var. Tek seferlik alımlar eksik sayılmasın diye en az üç ayı dolu kaynaklara bakılır. */
export function coverage(s: AppState, rows: Row[], year: number, now: string): Coverage[] {
  const end = lastMonth(year, now), m = new Map<string, Coverage>(), sites = new Map(s.sites.map(x => [x.id, x.name]))
  for (const r of rows) {
    if (r.shipmentId) continue
    const k = `${r.activity.siteId}|${r.factor.id}`, month = +r.activity.period.slice(5)
    let c = m.get(k); if (!c) m.set(k, c = { siteId: r.activity.siteId, site: sites.get(r.activity.siteId) ?? '—', factorId: r.factor.id, name: r.factor.name, scope: r.scope, kg: 0, months: [], missing: [] })
    c.kg += r.kg; if (!c.months.includes(month)) c.months.push(month)
  }
  for (const c of m.values()) { c.months.sort((a, b) => a - b); if (c.months.length >= 3) for (let i = 1; i <= end; i++) if (!c.months.includes(i)) c.missing.push(i) }
  return [...m.values()].sort((a, b) => a.scope - b.scope || b.kg - a.kg)
}

/** now: içinde bulunulan ay, YYYY-AA */
export function checkData(s: AppState, factors: Map<string, Factor>, year: number, now: string): Finding[] {
  const out: Finding[] = [], y = String(year), notes = s.gri.notes, acts = s.activities.filter(a => a.period.startsWith(y)), rows = computeRows(s, factors, { year }), t = sumRows(rows)
  const add = (level: Level, key: string, count: number, title: string, why: string, go: Target, items: Finding['items'] = []) => { if (count) out.push({ key, level, title, why, count, go, items, accepted: notes[acceptKey(year, key)]?.trim() || undefined }) }
  const name = (id: string) => factors.get(id)?.name ?? 'bilinmeyen kaynak', site = new Map(s.sites.map(x => [x.id, x])), rec = (a: { id: string; factorId: string; siteId: string; period: string }, more = '') => ({ text: `${name(a.factorId)}, ${site.get(a.siteId)?.name ?? 'tesis yok'}, ${ay(a.period)}${more}`, go: { page: 'faaliyet' as const, id: a.id } })

  const noFactor = acts.filter(a => !factors.has(a.factorId))
  add('hata', 'faktör yok', noFactor.length, `${nf(noFactor.length)} kaydın emisyon faktörü bulunamıyor`, 'Bu kayıtlar toplama girmiyor. Faktörü silinmiş ya da paketi kaldırılmış olabilir.', { page: 'faktor' }, shown(noFactor, a => ({ text: `${ay(a.period)}, ${exact(a.quantity)}${a.ref ? `, belge ${a.ref}` : ''}`, go: { page: 'faaliyet', id: a.id } })))
  const noSite = acts.filter(a => !site.has(a.siteId))
  add('hata', 'tesis yok', noSite.length, `${nf(noSite.length)} kaydın tesisi bulunamıyor`, 'Tesisi olmayan kayıt sıfır sayılır. Kaydı açıp tesisini seçin.', { page: 'faaliyet' }, shown(noSite, a => rec(a)))
  const out0 = s.sites.filter(x => !siteShare(s, x.id) && acts.some(a => a.siteId === x.id))
  add('uyari', 'pay sıfır', out0.length, `${nf(out0.length)} tesisin kayıtları toplama girmiyor`, 'Tesisin payı 0 olarak girilmiş. Hesap sınırının dışındaysa raporda yazın, değilse payını düzeltin.', { page: 'anaveri', id: 'tesis' }, shown(out0, x => ({ text: x.name })))
  const wrong = acts.filter(a => !Number.isFinite(a.quantity) || a.quantity < 0)
  add('hata', 'eksi miktar', wrong.length, `${nf(wrong.length)} kaydın miktarı eksi`, 'Eksi miktar toplamı düşürür. İade ya da düzeltme faturası değilse kaydı düzeltin.', { page: 'faaliyet' }, shown(wrong, a => rec(a, `: ${exact(a.quantity)}`)))
  const future = acts.filter(a => a.period > now)
  add('hata', 'gelecek ay', future.length, `${nf(future.length)} kayıt henüz gelmemiş bir aya ait`, 'Dönemi yanlış girilmiş olabilir.', { page: 'faaliyet' }, shown(future, a => rec(a)))

  const twins = new Map<string, typeof acts>()
  for (const a of acts) { const k = [a.siteId, a.period, a.factorId, a.materialId ?? '', a.partnerId ?? '', a.quantity, a.ref ?? ''].join('|'), l = twins.get(k); if (l) l.push(a); else twins.set(k, [a]) }
  const same = [...twins.values()].filter(l => l.length > 1)
  add('hata', 'çift kayıt', same.length, `${nf(same.length)} kayıt birden çok kez girilmiş görünüyor`, 'Tesisi, ayı, kaynağı, miktarı ve belge numarası aynı. Aynı fatura iki kez girildiyse fazlasını silin.', { page: 'faaliyet' }, shown(same, l => rec(l[0], `: ${exact(l[0].quantity)}, ${l.length} kez`)))

  const lost = unknownPlates(s, factors, year)
  add('hata', 'plaka', lost.length, `${nf(lost.length)} aracın sahipliği belli değil`, 'Sahipliği bilinmeyen aracın yakıtı ve seferi doğru kapsama yazılamaz.', { page: 'filo', id: 'sor' }, shown(lost, x => ({ text: x.plate })))
  const trips = s.shipments.filter(x => x.date.startsWith(y))
  if (trips.length) {
    const calc = freightCalculator(s, factors), bad = trips.filter(x => { const e = calc(x).error; return e && e !== NO_OWNER })
    add('hata', 'sevkiyat', bad.length, `${nf(bad.length)} sevkiyat hesaplanamıyor`, 'Güzergâhı, mesafesi ya da araç tipi eksik. Bu sevkiyatlar toplama eksik giriyor.', { page: 'sevkiyat' }, shown(bad, x => ({ text: `${x.no}: ${calc(x).error}`, go: { page: 'sevkiyat', id: x.id } })))
    const fw = freightWarnings(s, factors, year, f => categoryOf(f) === '1.hareketli')
    for (const w of fw) add('uyari', `taşıma ${w.text.replace(/[\d.,]+/g, '#').slice(0, 60)}`, 1, 'Taşımada iki kez sayma olasılığı', w.text, { page: w.page ?? 'sevkiyat' })
  }

  // Aylık seyirden çok sapan değerler: birim karışıklığı (kWh yerine MWh) ve virgül hatası böyle görünür
  const series = new Map<string, Map<string, number>>()
  for (const r of rows) if (!r.shipmentId) { const k = `${r.activity.siteId}|${r.factor.id}`, m = series.get(k) ?? new Map<string, number>(); m.set(r.activity.period, (m.get(r.activity.period) ?? 0) + r.activity.quantity); series.set(k, m) }
  const odd: { siteId: string; factorId: string; period: string; q: number; mid: number }[] = []
  for (const [k, m] of series) { if (m.size < 4) continue; const mid = median([...m.values()]), [siteId, factorId] = k.split('|'); if (mid > 0) for (const [period, q] of m) if (q > mid * 4 || q < mid / 4) odd.push({ siteId, factorId, period, q, mid }) }
  odd.sort((a, b) => Math.abs(Math.log(Math.max(b.q, 1e-9) / b.mid)) - Math.abs(Math.log(Math.max(a.q, 1e-9) / a.mid)))
  add('uyari', 'sapma', odd.length, `${nf(odd.length)} ayın miktarı diğer aylardan çok farklı`, 'O kaynağın ortanca ayının dört katından büyük ya da dörtte birinden küçük. Birimi ve virgülü kontrol edin.', { page: 'faaliyet' }, shown(odd, o => { const a = acts.find(a => a.siteId === o.siteId && a.factorId === o.factorId && a.period === o.period), u = factors.get(o.factorId)?.unit ?? ''; return { text: `${name(o.factorId)}, ${site.get(o.siteId)?.name ?? '—'}, ${ay(o.period)}: ${exact(o.q)} ${u}, olağan ay ${exact(o.mid)} ${u}`, go: a && { page: 'faaliyet', id: a.id } } }))

  const gaps = coverage(s, rows, year, now).filter(c => c.missing.length)
  add('uyari', 'eksik ay', gaps.length, `${nf(gaps.length)} kaynakta eksik ay var`, 'Diğer aylarda kaydı olan kaynağın bazı ayları boş. Tüketim yoksa kabul edin, unutulduysa ekleyin.', { page: 'faaliyet' }, shown(gaps, c => ({ text: `${c.name}, ${c.site}: ${c.missing.map(m => ay(`${y}-${String(m).padStart(2, '0')}`).slice(0, 3)).join(', ')}` })))
  const cats = byCategory(rows)
  if (acts.length) add('hata', 'elektrik yok', cats.find(c => c.category.key === '2.elektrik')?.count ? 0 : 1, 'Satın alınan elektrik kaydı yok', 'Neredeyse her kuruluşta elektrik tüketimi vardır. Kaydı ekleyin ya da nedenini yazarak kabul edin.', { page: 'faaliyet' })
  const silent = cats.filter(c => !c.count && !notes[reasonKey(c.category.key)]?.trim())
  if (acts.length) add('bilgi', 'gerekçe', silent.length, `${nf(silent.length)} kategoride kayıt da gerekçe de yok`, 'Doğrulayıcı, dışarıda bırakılan her kategorinin nedenini sorar. Gerekçeyi GRI raporunda yazın.', { page: 'gri' }, shown(silent, c => ({ text: `Kapsam ${c.category.scope}: ${c.category.name}` })))

  const abroad = acts.filter(a => foreignGrid(site.get(a.siteId)?.country, a.factorId)), lands = [...new Set(abroad.map(a => a.siteId))]
  add('hata', 'ülke', abroad.length, `${nf(abroad.length)} elektrik kaydı yanlış ülkenin faktörüyle hesaplanıyor`, 'Tesis yurt dışında ama Türkiye şebeke faktörü kullanılıyor. O ülkenin faktörünü Emisyon faktörlerine ekleyip kayıtta seçin.', { page: 'faktor' }, shown(lands, id => ({ text: `${site.get(id)?.name}, ${site.get(id)?.country}` })))
  const used = [...new Map(rows.map(r => [r.factor.id, r.factor])).values()], kgOf = (keep: (r: Row) => boolean) => rows.reduce((a, r) => keep(r) ? a + Math.abs(r.kg) : a, 0), sum = kgOf(() => true), part = (kg: number) => sum ? pct(kg / sum) : pct(0)
  const weak = used.filter(f => f.verification === 'ikincil'), weakIds = new Set(weak.map(f => f.id))
  add('uyari', 'doğrulanmamış faktör', weak.length, `${nf(weak.length)} faktör resmi belgeyle doğrulanmamış`, `Emisyonun ${part(kgOf(r => weakIds.has(r.factor.id)))} kadarı bu faktörlere dayanıyor. Kendi analiz raporunuz ya da resmi belgeyle değiştirin.`, { page: 'faktor' }, shown(weak, f => ({ text: `${f.name}: ${f.source}`, go: { page: 'faktor', id: f.id } })))
  const old = used.filter(f => !f.supplier && f.year && year - f.year >= 2 && !/ipcc/i.test(f.source))
  add('bilgi', 'eski faktör', old.length, `${nf(old.length)} faktör raporlama yılından en az iki yıl eski`, 'Yenisi yayımlandıysa güncelleyin, yayımlanmadıysa raporda belirtin.', { page: 'faktor' }, shown(old, f => ({ text: `${f.name}, ${f.year}`, go: { page: 'faktor', id: f.id } })))
  const due = expiring(factors, now).filter(f => used.includes(f))
  add('uyari', 'belge süresi', due.length, `${nf(due.length)} tedarikçi belgesinin süresi doluyor ya da doldu`, 'Tedarikçiden yeni belge isteyin.', { page: 'tedarikci' }, shown(due, f => ({ text: f.name })))

  const bare = acts.filter(a => !a.ref?.trim() && a.source === 'elle'), bareIds = new Set(bare.map(a => a.id))
  add('uyari', 'belge yok', bare.length, `Elle girilen ${nf(bare.length)} kayıtta belge numarası yok`, `Emisyonun ${part(kgOf(r => bareIds.has(r.activity.id)))} kadarı. Doğrulayıcı her miktarın dayandığı faturayı ya da tutanağı ister.`, { page: 'faaliyet' }, shown(bare, a => rec(a)))
  const guess = kgOf(r => dataOf(r.factor.id, notes) === 'Tahmin'), blank = used.filter(f => !dataOf(f.id, notes))
  add('bilgi', 'tahmin', sum && guess / sum > .05 ? 1 : 0, `Emisyonun ${part(guess)} kadarı tahmine dayanıyor`, 'Ölçüm ya da faturayla değiştirdikçe sonucun güvenilirliği artar.', { page: 'iso' })
  add('bilgi', 'veri türü', blank.length, `${nf(blank.length)} kaynağın veri türü seçilmedi`, 'Miktarın ölçüm mü, fatura mı, tahmin mi olduğunu ISO 14064-1 raporunun 6. bölümünde seçin.', { page: 'iso' }, shown(blank, f => ({ text: f.name })))
  const u = uncertainty(rows, notes)
  if (t.total) add('bilgi', 'belirsizlik', u.covered < .8 ? 1 : 0, 'Belirsizlik hesabı yapılmadı ya da eksik', `Belirsizlik oranı girilen kaynaklar emisyonun ${pct(u.covered)} kadarını karşılıyor. Oranları ISO 14064-1 raporunun 6. bölümünde girin.`, { page: 'iso' })

  for (const f of s.flows.filter(f => f.year === year)) { const bad = computeFlow(s, f, factors, s.company.gwp).issues.filter(i => i.level === 'hata'); add('uyari', `akış ${f.id}`, bad.length, `"${f.name}" enerji akışında ${nf(bad.length)} hata var`, 'Kurumsal toplamı değiştirmez, ürün ayak izini ve CBAM sonucunu etkiler.', { page: 'akis', id: f.id }, shown(bad, i => ({ text: i.text }))) }
  const rank = { hata: 0, uyari: 1, bilgi: 2 }
  return out.sort((a, b) => +!!a.accepted - +!!b.accepted || rank[a.level] - rank[b.level])
}

/** Kabul edilen durum gerekçesiyle saklanır, boş gerekçe kabulü kaldırır */
export const accept = (s: AppState, year: number, key: string, reason: string): AppState => { const notes = { ...s.gri.notes }, k = acceptKey(year, key); if (reason.trim()) notes[k] = reason.trim(); else delete notes[k]; return { ...s, gri: { ...s.gri, notes } } }

/* ---------- Belirsizlik ---------- */
/** Kuruluşun girdiği oranlar, ±%. Program değer önermez: oran sayaç belgesinden, faktörün kaynağından ya da uzman görüşünden gelir. */
export const uncKey = (kind: 'miktar' | 'faktör', factorId: string) => `iso belirsiz ${kind} ${factorId}`
export const uncOf = (kind: 'miktar' | 'faktör', factorId: string, n: Notes): number | null => { const t = n[uncKey(kind, factorId)]?.trim(), v = Number(t); return t && Number.isFinite(v) && v >= 0 ? v : null }
/**
 * IPCC 2006 cilt 1 bölüm 3, hata yayılımı (yaklaşım 1): kaynağın belirsizliği √(miktar² + faktör²),
 * toplamınki √Σ(belirsizlik × emisyon)² / Σ emisyon. Oranı girilmeyen kaynak hesaba girmez, covered ne kadarının girdiğini söyler.
 */
export function uncertainty(rows: Row[], n: Notes): { pct: number | null; covered: number; by: Map<string, number> } {
  const kg = new Map<string, number>(), by = new Map<string, number>()
  let all = 0, known = 0, sq = 0
  for (const r of rows) kg.set(r.factor.id, (kg.get(r.factor.id) ?? 0) + r.kg)
  for (const [id, v] of kg) { all += Math.abs(v); const q = uncOf('miktar', id, n), f = uncOf('faktör', id, n); if (q == null || f == null) continue; const u = Math.hypot(q, f); by.set(id, u); known += Math.abs(v); sq += (u * v) ** 2 }
  return { pct: known ? Math.sqrt(sq) / known : null, covered: all ? known / all : 0, by }
}

/* ---------- Yıl onayı ---------- */
export interface Lock { at: string; by: string; gwp: string; n: number; s1: number; s2: number; s2m: number; s3: number; hash: string; /** kaynak, kapsam, birim değer, kg */ lines: [string, number, number, number][] }
const LOCK = 'kilit '
export const lockKey = (year: number | string) => LOCK + year
const parse = (t: string | undefined): Lock | null => { try { const l = JSON.parse(t ?? '') as Lock; return l && typeof l.hash === 'string' && Array.isArray(l.lines) ? l : null } catch { return null } }
export const lockOf = (s: Pick<AppState, 'gri'>, year: number): Lock | null => parse(s.gri.notes[lockKey(year)])
export const lockedYears = (notes: Notes): string[] => Object.keys(notes).filter(k => k.startsWith(LOCK) && parse(notes[k])).map(k => k.slice(LOCK.length))

const p10 = (v: number) => +v.toPrecision(10)
/** Yılın bütün satırlarının özeti. Bir kaydın miktarı, tesisi, faktörü ya da birim değeri değişirse özet de değişir. */
export async function digest(s: AppState, factors: Map<string, Factor>, year: number): Promise<string> {
  const text = JSON.stringify([year, s.company.gwp, s.company.consolidation, ...computeRows(s, factors, { year }).map(r => [r.activity.id, r.activity.siteId, r.activity.period, r.factor.id, p10(r.activity.quantity), p10(r.unitKg), p10(r.kg), p10(r.marketKg)].join('|')).sort()])
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('')
}
export async function makeLock(s: AppState, factors: Map<string, Factor>, year: number, by: string, at: string): Promise<Lock> {
  const rows = computeRows(s, factors, { year }), t = sumRows(rows), m = new Map<string, [string, number, number, number]>()
  // Aynı araç tipinin gelen ve giden taşıması ayrı faktördür, adı ve birim değeri aynıdır
  for (const r of rows) { const k = `${r.scope}|${r.factor.name}`, l = m.get(k); if (l) l[3] += r.kg; else m.set(k, [r.factor.name, r.scope, p10(r.unitKg), r.kg]) }
  return { at, by, gwp: s.company.gwp, n: rows.length, s1: p10(t.s1), s2: p10(t.s2), s2m: p10(t.s2m), s3: p10(t.s3), hash: await digest(s, factors, year), lines: [...m.values()].map(l => [l[0], l[1], l[2], p10(l[3])]) }
}
export const withLock = (s: AppState, year: number, lock: Lock | null): AppState => { const notes = { ...s.gri.notes }; if (lock) notes[lockKey(year)] = JSON.stringify(lock); else delete notes[lockKey(year)]; return { ...s, gri: { ...s.gri, notes } } }
/** Onaylanan ile güncel hesabın farkı, kaynak kaynak */
export function lockDiff(lock: Lock, s: AppState, factors: Map<string, Factor>, year: number): { total: number; was: number; lines: { name: string; was: number; now: number; unit: boolean }[] } {
  const now = new Map<string, [number, number]>(), old = new Map(lock.lines.map(l => [`${l[1]}|${l[0]}`, l])), rows = computeRows(s, factors, { year })
  for (const r of rows) { const k = `${r.scope}|${r.factor.name}`, v = now.get(k); if (v) v[0] += r.kg; else now.set(k, [r.kg, p10(r.unitKg)]) }
  const lines = [...new Set([...old.keys(), ...now.keys()])].map(k => ({ name: k.slice(2), was: old.get(k)?.[3] ?? 0, now: now.get(k)?.[0] ?? 0, unit: !!old.get(k) && !!now.get(k) && old.get(k)![2] !== now.get(k)![1] }))
  return { total: sumRows(rows).total, was: lock.s1 + lock.s2 + lock.s3, lines: lines.filter(l => Math.abs(l.was - l.now) > Math.max(.005, Math.abs(l.was) * 1e-9)).sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was)) }
}

/** Onaylı yılın kayıtlarını korur: değişikliğin o yıla düşen kısmı geri alınır, kalanı geçer. */
export function keepLocked(prev: AppState, next: AppState): { state: AppState; kept: string[] } {
  // Onay bu değişiklikle kalktıysa ya da yenilendiyse (başka bilgisayardan gelen eşitleme) kayıtlar da geçer
  const years = lockedYears(prev.gri.notes).filter(y => prev.gri.notes[lockKey(y)] === next.gri.notes[lockKey(y)])
  if (!years.length) return { state: next, kept: [] }
  const kept = new Set<string>(); let state = next
  const guard = <K extends 'activities' | 'readings' | 'fuelLogs' | 'shipments'>(k: K, when: (r: AppState[K][number]) => string) => {
    if (prev[k] === next[k]) return
    const yearOf = (r: AppState[K][number]) => { const y = when(r).slice(0, 4); return years.includes(y) ? y : '' }
    const old = new Map((prev[k] as AppState[K][number][]).filter(yearOf).map(r => [r.id, r])), list = next[k] as AppState[K][number][], ids = new Set(list.map(r => r.id))
    let hit = false
    const back = list.flatMap(r => { const was = old.get(r.id); if (was) { if (was !== r && JSON.stringify(was) !== JSON.stringify(r)) { hit = true; kept.add(yearOf(was)) } return [was] } const y = yearOf(r); if (y) { hit = true; kept.add(y); return [] } return [r] })
    for (const [id, r] of old) if (!ids.has(id)) { hit = true; kept.add(yearOf(r)); back.push(r) }
    if (hit) state = { ...state, [k]: back }
  }
  guard('activities', r => r.period); guard('readings', r => r.period); guard('fuelLogs', r => r.period); guard('shipments', r => r.date)
  return { state, kept: [...kept] }
}

/* ---------- Para birimi ---------- */
export const CURRENCY = 'para birimi'
export const currencyOf = (n: Notes) => n[CURRENCY]?.trim() || 'TL'
