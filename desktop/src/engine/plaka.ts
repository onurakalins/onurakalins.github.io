import type { Ownership } from './types'

/** Araçta girilebilen yakıtlar. up: yakıtın üretimini veren faktör; bilinmiyorsa yok */
export const FUELS: { id: string; label: string; unit: string; up?: string; guess: RegExp }[] = [
  { id: 'diesel-car', label: 'Motorin', unit: 'L', up: 'wtt-diesel', guess: /motorin|mazot|dizel|diesel/ }, { id: 'petrol-car', label: 'Benzin', unit: 'L', up: 'wtt-petrol', guess: /benzin|petrol|gasoline/ },
  { id: 'lpg-car', label: 'Otogaz (LPG)', unit: 'L', guess: /lpg|otogaz/ }, { id: 'el-dist', label: 'Elektrik', unit: 'kWh', guess: /elektrik|electric/ },
]
export const OWNERS: Record<Ownership, string> = { ozmal: 'Öz mal', kiralik: 'Kiralık', nakliyeci: 'Nakliyeci' }
export const FUEL_BY = { biz: 'Biz', nakliyeci: 'Nakliyeci' } as const

/* ---------- Plaka ---------- */
/** Boşluk, tire ve büyük küçük harf farkı aynı araçtır: "34 abc-123" ile "34ABC123" */
export const plateKey = (t: unknown) => String(t ?? '').replace(/ı/g, 'i').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '')
/** Türk plakası okunaklı yazılır, yabancı plaka geldiği gibi kalır */
export const showPlate = (t: unknown) => { const m = plateKey(t).match(/^(\d\d)([A-Z]{1,3})(\d{2,5})$/); return m ? m.slice(1).join(' ') : String(t ?? '').trim().toUpperCase() }
export const fuelCode = (plate: unknown, period: string, fuelId: string) => `${plateKey(plate)} ${period} ${fuelId}`
