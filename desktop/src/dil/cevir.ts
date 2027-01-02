import EN from './en.json'

/**
 * Türkçe metnin İngilizcesi. Sözlük en.json dosyasındadır: {} değişen yeri, <0> metnin içindeki düğme ya da kalın yazıyı gösterir.
 * {#} yalnızca sayıya uyar. Değişen yerlerin içi de ayrıca çevrilir. Sözlükte olmayan metin (şirket, malzeme, kişi adı) olduğu gibi kalır.
 */
const DICT = EN as Record<string, string>
const lower = (s: string) => s.toLocaleLowerCase('tr')
const exact = new Map<string, string>(), lowered = new Map<string, string>()
interface Pattern { probe: string; weight: number; re: RegExp; to: string }
const patterns: Pattern[] = []
/** Metnin içine gömülü öğe: \uE000 sıra \uE001 */
export const mark = (i: number) => `\uE000${i}\uE001`
const HOLE = /\{#?\}|<\d+>/, esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
/** Değişen yer sözcüğün ortasından başlayamaz: "Ara{}" kalıbı "Araç" sözcüğünü tanımaz */
const hole = (h: string, before: string, after: string) => h === '{#}' ? '([\\d.,]+)' : `(${/\p{L}$/u.test(before) ? '(?!\\p{Ll})' : ''}[\\s\\S]*?)${/^(?!ki )\p{L}/u.test(after) ? '(?<!\\p{L})' : ''}`
for (const [k, v] of Object.entries(DICT)) {
  if (!HOLE.test(k)) { exact.set(k, v); const l = lower(k); if (!lowered.has(l)) lowered.set(l, v); continue }
  const parts = k.split(/\{#?\}|<\d+>/), holes = k.match(/\{#?\}|<\d+>/g)!, still = parts.join('')
  patterns.push({ probe: parts.reduce((a, b) => b.trim().length > a.length ? b.trim() : a, '').split(/\s{2,}/)[0], weight: still.replace(/\s/g, '').length, re: new RegExp(`^${parts.map((p, i) => esc(p) + (!holes[i] ? '' : hole(holes[i], p, parts[i + 1]))).join('')}$`, 'u'), to: v })
}
patterns.sort((a, b) => b.weight - a.weight)

const first = (s: string) => /^[A-ZÇĞİÖŞÜ][^A-ZÇĞİÖŞÜ0-9]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s
const MONTHS: Record<string, string> = { Oca: 'Jan', Şub: 'Feb', Mar: 'Mar', Nis: 'Apr', May: 'May', Haz: 'Jun', Tem: 'Jul', Ağu: 'Aug', Eyl: 'Sep', Eki: 'Oct', Kas: 'Nov', Ara: 'Dec' }
/** "1 records are" gibi tekil kalan sayılar */
const NOUNS = 'records|rows|shipments|plates|vehicles|items|meters|sites|months|factors|values|materials|sources|categories|companies|files|days|tables|problems|replies|documents|routes|transports|trips|packages|mappings|columns|warnings|accounts|users|suppliers|connections|products|groups|conflicts|carriers|names|codes|places|fields|years|times|kinds|errors|selections|suggestions|flows|steps|legs'
const ONE = new RegExp(`(^|[^\\d.,])1 ((?:[a-z-]+ ){0,2}?)(${NOUNS})(?: (are|have|were|appear|belong|need|use|cannot|do|can|stay|cover))?\\b`, 'g')
const VERB: Record<string, string> = { are: 'is', have: 'has', were: 'was', appear: 'appears', belong: 'belongs', need: 'needs', use: 'uses', do: 'does', stay: 'stays', cover: 'covers' }
const single = (s: string) => s.replace(ONE, (_, a, mid, n: string, v?: string) => `${a}1 ${mid}${/ies$/.test(n) ? n.slice(0, -3) + 'y' : n.slice(0, -1)}${v ? ` ${VERB[v] ?? v}` : ''}`)

const cache = new Map<string, string>()
/** Çevrilemeyen metinler; yalnızca denetimde okunur */
export const missing = new Set<string>()

function body(s: string, depth: number): string | null {
  const hit = exact.get(s); if (hit !== undefined) return hit
  const low = lowered.get(s); if (low !== undefined) return first(low)
  // Ay adı kalıplardan önce bakılır: "Ara 2026" aralıktır
  const date = /^([A-ZŞ][a-zğ]{2}) (\d{4})$/.exec(s); if (date && MONTHS[date[1]]) return `${MONTHS[date[1]]} ${date[2]}`
  const month = /^([\s\S]+) ([A-ZŞ][a-zğ]{2} \d{4})$/.exec(s); if (month && MONTHS[month[2].slice(0, 3)]) return part(month[1], depth + 1) + ' ' + body(month[2], depth + 1)
  for (const p of patterns) {
    if (!s.includes(p.probe)) continue
    const m = p.re.exec(s); if (!m) continue
    let i = 0
    return single(p.to.replace(/\{(\d?)\}|<\d+>/g, (_, n?: string) => part(m[(n ? +n : i++) + 1], depth + 1)))
  }
  if (depth > 5) return null
  // Başındaki simge ya da yanındaki düğme yüzünden tanınmayan metin: öğelerin arası ayrı çevrilir
  if (s.includes('\uE000')) return pieces(s, /(\uE000\d+\uE001)/, depth)
  // "102-1 Başlık", "12 sevkiyat", "Tesisler 2", "Tedarikçi:"
  const lead = /^([\d.,-]+ )([\s\S]+)$/.exec(s) ?? /^()([\s\S]+?)(,? [\d.,]+| ?[:…])$/.exec(s)
  if (lead) { const t = body(lead[2], depth + 1); if (t != null) return single(lead[1] + t + (lead[3] ?? '')) }
  // Son çare: virgül, iki nokta, ok ya da cümle sonundan bölünce parçalardan biri tanınıyorsa
  for (const sep of [/(\. |\n+)/, /( → | · |: | \/ | – )/, /(, )/, /(^\(| \(|\)$)/, /( x | × | \+ )/]) {
    const out = pieces(s, sep, depth); if (out != null) return out
  }
  return null
}
function pieces(s: string, sep: RegExp, depth: number): string | null {
  const parts = s.split(sep); if (parts.length < 2) return null
  let any = false
  const out: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i].trim()
    if (i % 2 || !/\p{L}{2}/u.test(w)) { out.push(parts[i]); continue }
    // "Elektrik, dağıtım hattı (Türkiye), 2024": sözlükteki en uzun parça önce denenir
    let j = parts.length - 1, run: string | undefined
    for (j -= j % 2; j > i; j -= 2) { run = exact.get(parts.slice(i, j + 1).join('').trim()); if (run !== undefined) break }
    if (run !== undefined) { out.push(run); any = true; i = j; continue }
    const t = body(w, depth + 1); if (t != null) any = true
    out.push(t == null ? parts[i] : parts[i].replace(w, () => t))
  }
  return any ? out.join('') : null
}
const part = (s: string, depth: number): string => { const t = s?.trim(); if (!t || !/\p{L}{2}/u.test(t)) return s ?? ''; const r = body(t, depth); return r == null ? s : s.replace(t, () => r) }

/** Türkçede başa yazılan yüzde işareti: %12,5 → 12.5% */
const percent = (s: string) => s.replace(/(^|[\s(±,−-])%(<?\d[\d.,]*\d|\d)/g, '$1$2%')
export function en(s: string): string {
  const old = cache.get(s); if (old !== undefined) return old
  const t = s.trim()
  let out = s
  if (/\p{L}{2}/u.test(t)) { const r = body(t, 0); if (r == null) missing.add(t); else out = s.replace(t, () => r) }
  out = percent(out)
  if (cache.size > 30000) cache.clear()
  cache.set(s, out)
  return out
}
