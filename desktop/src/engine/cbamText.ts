import { SECTORS, type CbamResult, type Lang } from './cbam'
import type { AppState } from './types'

/** Rapor metinleri. İngilizce terimler (AB) 2023/956 ve 2025/2547 sayılı tüzüklerdeki karşılıklardır. */
export const TEXT = {
  tr: {
    title: 'CBAM emisyon özeti', demo: 'Bu rapor kurgusal örnek verilerle üretilmiştir.', none: 'Girilmedi', noPre: 'Öncül madde girilmedi.',
    h: ['1. İşletmeci ve tesis', '2. Özgül gömülü emisyonlar', '3. Miktarlar', '4. Öncül maddeler', '5. Yöntem'], unit: 'Değerler t CO₂e / t ürün.', open: 'Açık noktalar',
    period: 'Raporlama dönemi', operator: 'İşletmeci', reg: 'Sicil no', site: 'Tesis', registry: 'CBAM Sicil tesis kimliği', address: 'Adres', locode: 'UN/LOCODE', coords: 'Koordinatlar', verifier: 'Doğrulayıcı',
    good: 'Mal', cn: 'CN kodu', sector: 'Sektör', route: 'Rota', ownD: 'Tesis içi doğrudan', ownI: 'Tesis içi dolaylı', preD: 'Öncül doğrudan', preI: 'Öncül dolaylı', totD: 'Toplam doğrudan', totI: 'Toplam dolaylı', rel: 'Yükümlülüğe esas',
    prod: 'Üretim, t', exp: 'AB ihracatı, t', tot: 'Toplam gömülü, t CO₂e', def: 'Varsayılan değer payı', price: 'Ödenen karbon fiyatı, €',
    pre: 'Öncül', origin: 'Menşe', from: 'Üreten tesis', ratio: 't / t ürün', dir: 'Doğrudan', ind: 'Dolaylı', basis: 'Dayanak', actual: 'Gerçek', deflt: 'Varsayılan',
    method: [
      'Tesis içi emisyon, enerji akışındaki sayaç okumalarıyla üretim adımlarına, oradan üretim kütlesiyle ürünlere dağıtıldı.',
      "Yakıt emisyonunda yalnızca CO₂ sayıldı. Satın alınan ısı doğrudan, elektrik dolaylı emisyondur. Biyokütle CO₂'si sıfır alındı; sürdürülebilirlik ölçütlerini ayrıca belgelemeniz gerekir.",
      'Özgül gömülü emisyon = tesis içi emisyon + Σ (öncül oranı × öncülün özgül emisyonu).',
    ],
    grid: (v: string | null) => `Dolaylı emisyon şebeke faktörü: ${v ? `${v} kg CO₂/MWh, kuruluşça girildi` : 'emisyon faktörü kütüphanesindeki değer'}.`,
    note: "Bu belge (AB) 2025/2547 sayılı Uygulama Tüzüğü'nün işletmeci raporu için istediği temel bilgileri özetler. Komisyon'un resmi rapor şablonunun ve akredite doğrulayıcı raporunun yerine geçmez.",
    sheets: ['Tesis', 'Mallar', 'Öncüller', 'Uyarılar'], field: 'Alan', value: 'Değer', warning: 'Uyarı',
  },
  en: {
    title: 'CBAM emissions summary', demo: 'This report was produced with fictitious sample data.', none: 'Not provided', noPre: 'No precursors entered.',
    h: ['1. Operator and installation', '2. Specific embedded emissions', '3. Quantities', '4. Precursors', '5. Methodology'], unit: 'Values in t CO₂e per tonne of goods.', open: 'Open points',
    period: 'Reporting period', operator: 'Operator', reg: 'Registration number', site: 'Installation', registry: 'Installation identifier in the CBAM Registry', address: 'Address', locode: 'UN/LOCODE', coords: 'Coordinates (latitude, longitude)', verifier: 'Verifier',
    good: 'Good', cn: 'CN code', sector: 'Sector', route: 'Production route', ownD: 'Installation, direct', ownI: 'Installation, indirect', preD: 'Precursors, direct', preI: 'Precursors, indirect', totD: 'Total direct', totI: 'Total indirect', rel: 'Relevant for obligation',
    prod: 'Production, t', exp: 'Exported to EU, t', tot: 'Total embedded, t CO₂e', def: 'Share of default values', price: 'Carbon price paid, €',
    pre: 'Precursor', origin: 'Country of origin', from: 'Producing installation', ratio: 't per t of goods', dir: 'Direct', ind: 'Indirect', basis: 'Basis', actual: 'Actual', deflt: 'Default',
    method: [
      'Emissions at the installation were attributed to production steps using meter readings in the energy flow, and from there to goods by production mass.',
      'Only CO₂ is counted for fuel combustion. Purchased heat is treated as direct emissions and electricity as indirect emissions. CO₂ from biomass is counted as zero; compliance with the sustainability criteria must be documented separately.',
      'Specific embedded emissions = emissions at the installation + Σ (precursor ratio × specific embedded emissions of the precursor).',
    ],
    grid: (v: string | null) => `Grid emission factor for indirect emissions: ${v ? `${v} kg CO₂/MWh, entered by the operator` : 'value from the emission factor library of the software'}.`,
    note: "This document summarises key information required for the operator's emissions report under Implementing Regulation (EU) 2025/2547. It does not replace the official Commission template or the report of an accredited verifier.",
    sheets: ['Installation', 'Goods', 'Precursors', 'Open points'], field: 'Field', value: 'Value', warning: 'Open point',
  },
}

/** İngilizce raporda Türkçe kalacak alanlar */
export function untranslated(state: AppState): string[] {
  const out: string[] = []
  for (const g of state.cbam.goods) {
    const name = state.products.find(p => p.id === g.productId)?.name ?? 'Mal'
    if (!g.nameEn?.trim()) out.push(`${name}: malın adı`)
    if (g.route.trim() && !g.routeEn?.trim()) out.push(`${name}: üretim rotası`)
    for (const p of g.precursors) if (p.name.trim() && !p.nameEn?.trim()) out.push(`${name}: ${p.name}`)
  }
  return out
}

const pick = (lang: Lang, tr: string, en?: string) => (lang === 'en' && en?.trim()) || tr
export function installationRows(s: AppState, lang: Lang): [string, string][] {
  const t = TEXT[lang], c = s.cbam, site = s.sites.find(x => x.id === c.installationSiteId)
  return [[t.operator, c.operator], [t.reg, c.regNo], [t.site, site?.name ?? ''], [t.registry, c.registryId],
    [t.address, site ? [site.address, site.city, site.country].filter(Boolean).join(', ') : ''], [t.locode, site?.unlocode ?? ''],
    [t.coords, site?.lat && site.lon ? `${site.lat}, ${site.lon}` : ''], [t.verifier, c.verifier]]
}
export const sectorName = (r: CbamResult, lang: Lang) => lang === 'en' ? SECTORS[r.good.sector].en : SECTORS[r.good.sector].label
export const routeName = (r: CbamResult, lang: Lang) => pick(lang, r.good.route, r.good.routeEn)
export const precursorRows = (res: CbamResult[], lang: Lang) => res.flatMap(r => r.good.precursors.map(p => ({ ...p, good: r.productName, label: pick(lang, p.name, p.nameEn), basisText: p.basis === 'gercek' ? TEXT[lang].actual : TEXT[lang].deflt })))

export function cbamSheets(s: AppState, res: CbamResult[], lang: Lang) {
  const t = TEXT[lang], y = s.company.year, intro = s.demo ? [t.demo] : []
  return [
    { name: t.sheets[0], intro: [...intro, t.note], head: [t.field, t.value], rows: [[t.period, `01.01.${y} - 31.12.${y}`], ...installationRows(s, lang).map(([k, v]) => [k, v || t.none])] },
    { name: t.sheets[1], intro: [...intro, t.unit], head: [t.good, t.cn, t.sector, t.route, t.prod, t.exp, t.ownD, t.ownI, t.preD, t.preI, t.totD, t.totI, t.rel, t.tot, t.def, t.price],
      rows: res.map(r => [r.productName, r.good.cn, sectorName(r, lang), routeName(r, lang), r.productionT, r.good.exportedT, r.ownDirect, r.ownIndirect, r.preDirect, r.preIndirect, r.seeDirect, r.seeIndirect, r.seeRelevant, r.totalT, r.defaultShare, r.good.carbonPricePaid]) },
    { name: t.sheets[2], intro, head: [t.good, t.pre, t.cn, t.origin, t.from, t.ratio, t.dir, t.ind, t.basis], rows: precursorRows(res, lang).map(p => [p.good, p.label, p.cn, p.country, p.installation, p.ratio, p.seeDirect, p.seeIndirect, p.basisText]) },
    { name: t.sheets[3], intro, head: [t.good, t.warning], rows: res.flatMap(r => r.warnings.map(w => [r.productName, w])) },
  ]
}
