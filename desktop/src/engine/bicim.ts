/** Bu sütunlarda iki basamak değeri bozar */
const FINE = /fakt[öo]r|factor|değer|value|\/ birim|içeriği/i
/** Excel sütununun sayı biçimi. Küsuratlı tek değer varsa bütün sütun iki basamakla yazılır; yıl gibi tam sayı sütunları olduğu gibi kalır (null). */
export function columnFormat(head: string, values: unknown[]): string | null {
  const n = values.filter((v): v is number => typeof v === 'number')
  if (n.every(Number.isInteger)) return null
  return FINE.test(head) || n.some(v => v !== 0 && Math.abs(v) < .005) ? '#,##0.00####' : '#,##0.00'
}
