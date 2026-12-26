import type { Mode, Vehicle } from '../engine/types'

const DEFRA = 'UK DESNZ/DEFRA dönüşüm faktörleri 2026'
/** burn: "Freighting goods", upstream: aynı satırın "WTT- delivery vehs & freight" değeri. Kara yolu ortalama doluluk, hava yolu yüksek irtifa etkisi dahil. */
const v = (id: string, mode: Mode, name: string, burn: number, upstream: number): Vehicle => ({ id: `arac-${id.toLowerCase()}`, code: id, name, mode, burn, upstream, source: DEFRA })
export const VEHICLES: Vehicle[] = [
  v('KARA', 'kara', 'Kara yolu, tır ve kamyon ortalaması', .10356, .02359),
  v('TIR-33P', 'kara', 'Tır, 33 ton üzeri', .07835, .01799),
  v('TIR-33', 'kara', 'Tır, 33 tona kadar', .12292, .02731),
  v('TIR-SGK', 'kara', 'Tır, soğutuculu', .09166, .02114),
  v('KMY-17P', 'kara', 'Kamyon, 17 ton üzeri', .17256, .03736),
  v('KMY-17', 'kara', 'Kamyon, 7,5 ile 17 ton arası', .43002, .09246),
  v('KMY-7', 'kara', 'Kamyon, 3,5 ile 7,5 ton arası', .54001, .12296),
  v('KMY-SGK', 'kara', 'Kamyon, soğutuculu', .23753, .05168),
  v('KMT', 'kara', 'Kamyonet, 3,5 tona kadar (dizel)', .63511, .15095),
  v('GEMI-KNT', 'deniz', 'Konteyner gemisi', .01612, .00365),
  v('GEMI-DOK', 'deniz', 'Dökme yük gemisi', .00353, .0008),
  v('GEMI-GNL', 'deniz', 'Genel kargo gemisi', .01321, .003),
  v('GEMI-RORO', 'deniz', 'Ro-Ro gemisi', .05158, .0117),
  v('TREN', 'demir', 'Yük treni', .02583, .00691),
  v('UCAK', 'hava', 'Hava kargo, uluslararası', .89939, .13516),
  v('UCAK-KISA', 'hava', 'Hava kargo, kısa mesafe', 1.27835, .20515),
  v('UCAK-IC', 'hava', 'Hava kargo, yurt içi', 4.60397, .57429),
]
