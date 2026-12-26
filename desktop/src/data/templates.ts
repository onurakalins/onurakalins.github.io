import type { FlowEdge, FlowNode } from '../engine/types'

const e = (from: string, to: string): FlowEdge => ({ id: `${from}-${to}`, from, to })

/** Tam sayaçlı hesap: her dalda sayaç var, emisyon okumalar oranında dağılır. */
export const fullyMetered = (): { nodes: FlowNode[]; edges: FlowEdge[] } => ({
  nodes: [
    { id: 'gaz', kind: 'kaynak', name: 'Doğal gaz', icon: 'gaz', x: 0, y: 120, factorId: 'ng-m3', qtyMode: 'elle', quantity: 500, manualKg: 1000 },
    { id: 's1', kind: 'sayac', name: 'Sayaç 1', tag: 'GAZ-01', x: 220, y: 20, reading: 400, unit: 'm³' },
    { id: 's2', kind: 'sayac', name: 'Sayaç 2', tag: 'GAZ-02', x: 220, y: 240, reading: 100, unit: 'm³' },
    { id: 'sogutma', kind: 'altyapi', name: 'Soğutma sistemi', icon: 'sogutma', x: 440, y: 240 },
    { id: 's3', kind: 'sayac', name: 'Sayaç 3', tag: 'SOG-01', x: 660, y: 160, reading: 75, unit: 'L' },
    { id: 's4', kind: 'sayac', name: 'Sayaç 4', tag: 'SOG-02', x: 660, y: 320, reading: 25, unit: 'L' },
    { id: 'firin', kind: 'hat', name: 'Fırın', icon: 'firin', x: 890, y: 20, productIds: [] },
    { id: 'cikolata', kind: 'hat', name: 'Çikolatalı kek montajı', icon: 'robot', x: 890, y: 160, productIds: [] },
    { id: 'meyve', kind: 'hat', name: 'Meyveli kek montajı', icon: 'robot', x: 890, y: 320, productIds: [] },
  ],
  edges: [e('gaz', 's1'), e('gaz', 's2'), e('s1', 'firin'), e('s2', 'sogutma'), e('sogutma', 's3'), e('sogutma', 's4'), e('s3', 'cikolata'), e('s4', 'meyve')],
})
