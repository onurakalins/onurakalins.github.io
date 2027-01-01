import type { AppState } from '../engine/types'

export const emptyState = (): AppState => ({
  schema: 1, demo: false,
  company: { name: '', sector: '', address: '', country: 'Türkiye', contact: '', consolidation: 'operasyonel', gwp: 'AR6', year: 2026, baseYear: 2025, baseline: null, baseYearReason: '', target: null, revenueMTRY: 0, employees: 0 },
  sites: [], materials: [], meters: [], assets: [], partners: [], customFactors: [], packs: [], factorOverrides: {}, activities: [], products: [], flows: [], readings: [], vehicles: [], carriers: [], trucks: [], fuelLogs: [], routes: [], shipments: [],
  cbam: { operator: '', regNo: '', installationSiteId: '', registryId: '', verifier: '', certPrice: 0, gridFactor: null, goods: [] },
  connections: [], mappings: [], batches: [], gri: { edition: '2025', notes: {} },
})
