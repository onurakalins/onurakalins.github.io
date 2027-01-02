import { lang } from '../dil'

/** Bu sütunlarda iki basamak değeri bozar */
const FINE = /fakt[öo]r|factor|değer|value|\/ birim|içeriği/i
/** Excel sütununun sayı biçimi. Küsuratlı tek değer varsa bütün sütun iki basamakla yazılır; yıl gibi tam sayı sütunları olduğu gibi kalır (null). */
export function columnFormat(head: string, values: unknown[]): string | null {
  const n = values.filter((v): v is number => typeof v === 'number')
  if (n.every(Number.isInteger)) return null
  return FINE.test(head) || n.some(v => v !== 0 && Math.abs(v) < .005) ? '#,##0.00####' : '#,##0.00'
}

/* ---------- Ekrandaki sayılar ---------- */
/** Sayı ve tarih düzeni ekran diline uyar: 1.234,56 ya da 1,234.56 */
export const loc = () => lang() === 'en' ? 'en-GB' : 'tr-TR'
/** İngilizcede ay adıyla yazılır, 02/01 gün mü ay mı diye düşündürmez */
export const shortDate = () => lang() === 'en' ? 'medium' as const : 'short' as const
export const nf = (n: number, d = 0) => (Object.is(n, -0) ? 0 : n).toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d })
/** Büyüklüğe göre anlamlı hane */
export const num = (n: number) => { const a = Math.abs(n); return nf(n, a === 0 || a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 3 : 5) }
/** Miktar, okuma ve akış değerleri: virgülden sonra hep iki basamak, Excel çıktısıyla aynı. Yuvarlanınca sıfır görünecek kadar küçükse anlamlı hanesi yazılır. */
export const exact = (n: number) => n !== 0 && Math.abs(n) < .005 ? num(n) : nf(n, 2)
/** Emisyon faktörü: çarpım elle denetlenebilsin diye dört haneye kadar */
export const rate = (n: number) => n !== 0 && Math.abs(n) < .0005 ? num(n) : n.toLocaleString(loc(), { maximumFractionDigits: 4 })
/** Birim emisyon değeri: miktarla çarpılınca ekrandaki toplam çıksın diye küçük değerler yuvarlanmaz */
export const unitValue = (n: number) => n !== 0 && Math.abs(n) < .00005 ? num(n) : n.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(n) >= 100 ? 2 : 6 })
export const tons = (kg: number) => num(kg / 1000)
/** 2026-03-05 tarihinin okunan hali */
export const gun = (d: string) => lang() === 'en' ? `${+d.slice(8, 10)} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : d.slice(0, 10).split('-').reverse().join('.')
const MON = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
export const monthName = (m: number) => MON[m]
/** YYYY-AA döneminin okunan hali */
export const ay = (p: string) => `${MON[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`
export const pct = (x: number, d = 1) => lang() === 'en' ? `${nf(x * 100, d)}%` : `%${nf(x * 100, d)}`

/**
 * Elle yazılan sayı. Türkçede virgül ondalıktır, nokta binlik ayırır (İngilizcede tersi); ama "12.5" gibi binlik düzenine uymayan tek nokta
 * ondalık sayılır, yoksa miktar on katına çıkardı. Boş metin null, sayı olmayan NaN döner.
 */
export function parseTyped(text: string): number | null {
  const t = text.replace(/[\s\u00a0\u202f']/g, '')
  if (!t) return null
  const dot = t.lastIndexOf('.'), comma = t.lastIndexOf(',')
  if (lang() === 'en') return dot >= 0 && comma > dot ? Number(t.replace(/\./g, '').replace(',', '.')) : /^[-−]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t) || dot >= 0 ? Number(t.replace(/,/g, '').replace('−', '-')) : Number(t.replace(',', '.').replace('−', '-'))
  if (comma >= 0 && dot > comma) return Number(t.replace(/,/g, ''))
  if (comma >= 0) return Number(t.replace(/\./g, '').replace(',', '.'))
  return /^[-−]?[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '').replace('−', '-')) : Number(t.replace('−', '-'))
}
