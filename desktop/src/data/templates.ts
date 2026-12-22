import type { Flow, FlowEdge, FlowNode } from '../engine/types'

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

export const extrusionFlow = (year: number, siteId: string): Flow => ({
  id: 'flow-ekstruzyon', name: 'Ekstrüzyon hattı enerji akışı', siteId, year,
  nodes: [
    { id: 'n-gaz', kind: 'kaynak', name: 'Doğal gaz', icon: 'gaz', x: 0, y: 60, factorId: 'ng-m3', qtyMode: 'faaliyet' },
    { id: 'n-el', kind: 'kaynak', name: 'Elektrik', icon: 'elektrik', x: 0, y: 440, factorId: 'el-dist', qtyMode: 'faaliyet' },
    { id: 'n-g1', kind: 'sayac', name: 'Biyet fırını gaz', tag: 'NG-FRN-01', x: 220, y: 0, readingMode: 'okuma', unit: 'm³' },
    { id: 'n-g2', kind: 'sayac', name: 'Yaşlandırma gaz', tag: 'NG-YSL-01', x: 220, y: 150, readingMode: 'okuma', unit: 'm³' },
    { id: 'n-e1', kind: 'sayac', name: 'Pres elektrik', tag: 'EL-PRS-01', x: 220, y: 330, readingMode: 'okuma', unit: 'MWh' },
    { id: 'n-e2', kind: 'sayac', name: 'Kompresör elektrik', tag: 'EL-KMP-01', x: 220, y: 480, readingMode: 'okuma', unit: 'MWh' },
    { id: 'n-e3', kind: 'sayac', name: 'Paketleme elektrik', tag: 'EL-PKT-01', x: 220, y: 630, readingMode: 'okuma', unit: 'MWh' },
    { id: 'n-komp', assetId: 'e-komp', kind: 'altyapi', name: 'Basınçlı hava', icon: 'hava', x: 440, y: 480, unit: 'm³' },
    { id: 'n-h1', kind: 'sayac', name: 'Hava, pres', tag: 'HV-PRS-01', x: 660, y: 400, reading: 620000, unit: 'm³' },
    { id: 'n-h2', kind: 'sayac', name: 'Hava, paketleme', tag: 'HV-PKT-01', x: 660, y: 550, reading: 180000, unit: 'm³' },
    { id: 'n-firin', assetId: 'e-firin', kind: 'hat', name: 'Biyet ısıtma', icon: 'firin', x: 890, y: 0, productIds: ['p-profil', 'p-boru'] },
    { id: 'n-pres', assetId: 'e-pres', kind: 'hat', name: 'Ekstrüzyon presi', icon: 'pres', x: 890, y: 290, productIds: ['p-profil', 'p-boru'] },
    { id: 'n-yas', assetId: 'e-yas', kind: 'hat', name: 'Yaşlandırma', icon: 'firin', x: 890, y: 150, productIds: ['p-profil'] },
    { id: 'n-paket', assetId: 'e-paket', kind: 'hat', name: 'Kesim ve paketleme', icon: 'paket', x: 890, y: 600, productIds: ['p-profil', 'p-boru'] },
  ],
  edges: [e('n-gaz', 'n-g1'), e('n-gaz', 'n-g2'), e('n-el', 'n-e1'), e('n-el', 'n-e2'), e('n-el', 'n-e3'), e('n-g1', 'n-firin'), e('n-g2', 'n-yas'), e('n-e1', 'n-pres'),
    e('n-e2', 'n-komp'), e('n-komp', 'n-h1'), e('n-komp', 'n-h2'), e('n-h1', 'n-pres'), e('n-h2', 'n-paket'), e('n-e3', 'n-paket')],
})
