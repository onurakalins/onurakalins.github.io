import { computeRows, unitEmission } from './calc'
import { computeFlow } from './flow'
import { computePcf, STAGES } from './product'
import type { AppState, Factor } from './types'

/** Supabase'deki tablolar, ekranda görünen adlarıyla. Sütunlar supabase/migrations içindeki tabloyla aynıdır. */
export const TABLES = {
  sirketler: 'Şirket', tesisler: 'Tesisler', tedarikciler: 'Tedarikçiler', malzemeler: 'Malzemeler', urunler: 'Ürünler', sayaclar: 'Sayaçlar', ekipmanlar: 'Ekipman', emisyon_faktorleri: 'Kullanılan emisyon faktörleri',
  faaliyetler: 'Aylık tüketim ve alımlar', sayac_okumalari: 'Sayaç okumaları', urun_uretimleri: 'Yıllık üretim', urun_receteleri: 'Reçete kalemleri', enerji_akislari: 'Enerji akışları', akis_adimlari: 'Akış adımları', akis_baglantilari: 'Akış hatları', urun_ayak_izleri: 'Ürün ayak izleri',
} as const
export type TableName = keyof typeof TABLES
type Cell = string | number | null
export type Tables = Record<TableName, Record<string, Cell>[]>

const SOURCE = { elle: 'Elle', excel: 'Excel', api: 'Sistem' }, KIND = { kaynak: 'Kaynak', sayac: 'Sayaç', altyapi: 'Altyapı', hat: 'Üretim adımı' }
const VERIFIED: Record<string, string> = { standart: 'Standart', veritabani: 'Veri tabanı', ikincil: 'Doğrulanmalı', kullanici: 'Kuruluşun değeri', paket: 'Paket', tedarikci: 'Tedarikçi belgesi' }
const text = (v: unknown): string | null => { const t = String(v ?? '').trim(); return t || null }
/** Kayan nokta artığı satırı her yazımda değişmiş göstermesin */
const n = (v: number | null | undefined): number | null => v == null || !Number.isFinite(v) ? null : +v.toPrecision(12)

/** Programdaki verinin ilişkili tablolara dönüşmüş hâli. Olmayan bir kaydı gösteren kimlikler boş bırakılır. */
export function toTables(s: AppState, factors: Map<string, Factor>): Tables {
  const known = (list: { id: string }[]) => { const ids = new Set(list.map(x => x.id)); return (id: string | undefined) => id && ids.has(id) ? id : null }
  const site = known(s.sites), partner = known(s.partners), material = known(s.materials), asset = known(s.assets), tags = new Map(s.meters.map(m => [m.tag, m]))
  const used = new Set<string>(), factor = (id: string | undefined) => id && factors.has(id) ? (used.add(id), id) : null
  const emission = new Map(computeRows(s, factors).map(r => [r.activity.id, r])), when = (p: string) => ({ donem: p, yil: +p.slice(0, 4), ay: +p.slice(5, 7) })
  const out: Tables = {
    sirketler: [{ id: 'sirket', ad: text(s.company.name) ?? 'Adsız kuruluş', sektor: text(s.company.sector), adres: text(s.company.address), ulke: text(s.company.country), raporlama_yili: s.company.year, temel_yil: s.company.baseYear, gwp_seti: s.company.gwp, konsolidasyon: s.company.consolidation }],
    tesisler: s.sites.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), sehir: text(x.city), ulke: text(x.country), adres: text(x.address), pay_yuzde: n(x.share) })),
    tedarikciler: s.partners.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), ulke: text(x.country) })),
    malzemeler: s.materials.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), birim: text(x.unit), faktor_id: factor(x.factorId), tedarikci_id: partner(x.partnerId) })),
    urunler: s.products.map(x => ({ id: x.id, kod: text(x.sku), ad: text(x.name), birim: text(x.unit), birim_kutle_kg: n(x.massKg), tesis_id: site(x.siteId), cn_kodu: text(x.cn) })),
    sayaclar: s.meters.map(x => ({ id: x.id, etiket: text(x.tag), ad: text(x.name), tesis_id: site(x.siteId), olculen: text(x.medium), birim: text(x.unit) })),
    ekipmanlar: s.assets.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), tesis_id: site(x.siteId), tur: KIND[x.kind] })),
    emisyon_faktorleri: [],
    faaliyetler: s.activities.map(a => { const r = emission.get(a.id), f = factors.get(a.factorId); return { id: a.id, ...when(a.period), tesis_id: site(a.siteId), faktor_id: factor(a.factorId), malzeme_id: material(a.materialId), tedarikci_id: partner(a.partnerId), miktar: n(a.quantity), birim: f?.unit ?? null, kapsam: f?.scope ?? null,
      kg_co2e: n(r?.kg), kg_co2e_pazar: n(r?.marketKg), enerji_gj: n(r?.gj), veri_kaynagi: SOURCE[a.source], belge_no: text(a.ref), aciklama: text(a.note) } }),
    sayac_okumalari: s.readings.map(x => { const m = tags.get(x.tag); return { id: x.id, ...when(x.period), sayac_id: m?.id ?? null, etiket: x.tag, deger: n(x.value), birim: m?.unit ?? null, veri_kaynagi: SOURCE[x.source] } }),
    urun_uretimleri: s.products.flatMap(p => Object.entries(p.production).map(([y, q]) => ({ id: `${p.id}|${y}`, urun_id: p.id, yil: +y, miktar: n(q), birim: text(p.unit) }))),
    urun_receteleri: s.products.flatMap(p => p.lines.map(l => { const m = l.materialId ? s.materials.find(x => x.id === l.materialId) : undefined; return { id: `${p.id}|${l.id}`, urun_id: p.id, asama: STAGES.find(x => x.key === l.stage)!.label, kalem: text(l.name), miktar: n(l.qty), birim: m?.unit ?? factors.get(l.factorId)?.unit ?? null, malzeme_id: material(l.materialId), faktor_id: factor(m?.factorId ?? l.factorId) } })),
    enerji_akislari: s.flows.map(f => ({ id: f.id, ad: text(f.name), tesis_id: site(f.siteId), yil: f.year })),
    akis_adimlari: [], akis_baglantilari: [],
    urun_ayak_izleri: s.products.flatMap(p => Object.entries(p.production).filter(([, q]) => q > 0).map(([y]) => { const x = computePcf(s, factors, p, +y); return { id: `${p.id}|${y}`, urun_id: p.id, yil: +y, birim: text(p.unit), hammadde_kg: n(x.stages.hammadde), tedarik_tasimasi_kg: n(x.stages.tasima), uretim_kg: n(x.stages.uretim), dagitim_kg: n(x.stages.dagitim), kullanim_kg: n(x.stages.kullanim), omur_sonu_kg: n(x.stages.omursonu),
      besikten_kapiya_kg: n(x.gate), besikten_mezara_kg: n(x.grave), tedarikci_verisi_yuzde: x.real == null ? null : n(x.real * 100) } })),
  }
  for (const f of s.flows) {
    const r = computeFlow(s, f, factors, s.company.gwp), ids = new Set(f.nodes.map(x => x.id)), at = (id: string) => `${f.id}|${id}`
    for (const x of f.nodes) out.akis_adimlari.push({ id: at(x.id), akis_id: f.id, ad: text(x.name), tur: KIND[x.kind], sayac_id: x.tag ? tags.get(x.tag)?.id ?? null : null, ekipman_id: asset(x.assetId), faktor_id: factor(x.factorId), kg_co2e: n(r.node[x.id]?.total) })
    for (const e of f.edges) if (ids.has(e.from) && ids.has(e.to)) { const c = r.edge[e.id]; out.akis_baglantilari.push({ id: at(e.id), akis_id: f.id, kaynak_adim_id: at(e.from), hedef_adim_id: at(e.to), pay_yuzde: c ? n(c.share * 100) : null, kg_co2e: c ? n(c.carry.total) : null }) }
  }
  // Onaylı tedarikçi değerleri henüz bir kayıtta kullanılmasa da yazılır
  for (const f of s.customFactors) if (f.supplier) used.add(f.id)
  out.emisyon_faktorleri = [...used].map(id => { const f = factors.get(id)!, p = f.supplier; return { id, ad: f.name, grup: f.group, kapsam: f.scope, kapsam3_kategori: f.s3cat ?? null, birim: f.unit, kg_co2e_birim: n(unitEmission(f, s.company.gwp).co2e), kaynak: text(f.source), yil: f.year, dogrulama: VERIFIED[f.verification] ?? null,
    tedarikci_id: partner(p?.partnerId), malzeme_id: material(p?.materialId), gecerli_ilk_ay: p?.from ?? null, gecerli_son_ay: p?.to ?? null, belge_no: text(p?.docNo) } })
  return out
}
