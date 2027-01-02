/** Birim tanıma ve çevirme. Her birim bir boyut ve o boyutun temel birimine çarpandır. */
const U: Record<string, [string, number]> = {
  'kWh': ['enerji', 1], 'MWh': ['enerji', 1000], 'GWh': ['enerji', 1e6], 'GJ': ['enerji', 1000 / 3.6], 'MJ': ['enerji', 1 / 3.6], 'TJ': ['enerji', 1e6 / 3.6], 'kcal': ['enerji', 4.1868 / 3600],
  'm³': ['hacim', 1], 'L': ['hacim', 0.001], 'bin m³': ['hacim', 1000],
  'kg': ['kütle', 1], 't': ['kütle', 1000], 'g': ['kütle', 0.001],
  't.km': ['taşıma', 1], 'kg.km': ['taşıma', 0.001],
  'yolcu.km': ['yolcu', 1], 'km': ['mesafe', 1], 'gece': ['konaklama', 1], 'adet': ['adet', 1], 'saat': ['saat', 1],
}
const ALIAS: Record<string, string> = {
  kwh: 'kWh', mwh: 'MWh', gwh: 'GWh', gj: 'GJ', mj: 'MJ', tj: 'TJ', kcal: 'kcal',
  m3: 'm³', 'm³': 'm³', sm3: 'm³', 'sm³': 'm³', nm3: 'm³', 'nm³': 'm³', mtq: 'm³', metreküp: 'm³', 'bin m³': 'bin m³', 'bin m3': 'bin m³',
  'cubic metres': 'm³', 'cubic meters': 'm³', l: 'L', lt: 'L', ltr: 'L', litre: 'L', liter: 'L', litres: 'L',
  kg: 'kg', kgm: 'kg', t: 't', to: 't', ton: 't', tonne: 't', tonnes: 't', tne: 't', kilogram: 'kg', g: 'g', gr: 'g',
  'ton-km': 't.km', 'ton.km': 't.km', tkm: 't.km', 't.km': 't.km', 'tonne.km': 't.km', 'kg.km': 'kg.km',
  'yolcu.km': 'yolcu.km', pkm: 'yolcu.km', 'yolcu-km': 'yolcu.km', 'passenger.km': 'yolcu.km', km: 'km', gece: 'gece', 'oda-gece': 'gece', 'room per night': 'gece',
  adet: 'adet', ad: 'adet', ea: 'adet', pc: 'adet', pcs: 'adet', piece: 'adet', pieces: 'adet', night: 'gece', nights: 'gece', hour: 'saat', hours: 'saat', 'thousand m³': 'bin m³', 'thousand m3': 'bin m³', st: 'adet', saat: 'saat', h: 'saat',
}
export const UNITS = Object.keys(U)
export const normUnit = (s: string): string | null => {
  const t = s.trim()
  if (U[t]) return t
  return ALIAS[t.toLocaleLowerCase('tr')] ?? ALIAS[t.toLowerCase()] ?? null
}
/** Faktör değişince miktar aynı kalmasın: 0,74 t, kg birimli faktörde 740 kg olur. Birimler çevrilemiyorsa miktara dokunmaz. */
export const rebase = (qty: number, from: string | undefined, to: string | undefined): number => { const v = from && to ? convert(qty, from, to) : null; return v == null ? qty : +v.toPrecision(12) }
export function convert(v: number, from: string, to: string): number | null {
  if (from === to) return v
  const a = U[normUnit(from) ?? ''], b = U[normUnit(to) ?? '']
  if (!a || !b || a[0] !== b[0]) return null
  return (v * a[1]) / b[1]
}
