import { fuelPlan } from './arac'
import { fuelCode, FUELS, FUEL_BY, OWNERS, showPlate } from './plaka'
import { FACTORS } from '../data/factors'
import { emptyState } from '../data/bos'
import { computeRows, unitEmission } from './calc'
import { SECTORS } from './cbam'
import { computeFlow } from './flow'
import { mask } from './gunluk'
import { computePcf, STAGES } from './product'
import { DIRECTIONS, freightCalculator, LEVELS, libraryVehicle, MODES, vehiclesOf } from './tasima'
import type { AppState, Basis, FuelLog, Term, Truck, CbamGood, CbamSector, Connection, Factor, Flow, FlowNode, Leg, Product, Shipment, StageKey } from './types'

/** Supabase'deki tablolar, ekranda görünen adlarıyla. Sütunlar supabase/migrations içindeki tabloyla aynıdır. */
export const TABLES = {
  sirketler: 'Şirket', tesisler: 'Tesisler', tedarikciler: 'Tedarikçiler', malzemeler: 'Malzemeler', urunler: 'Ürünler', sayaclar: 'Sayaçlar', ekipmanlar: 'Ekipman', emisyon_faktorleri: 'Emisyon faktörleri', faktor_paketleri: 'Faktör paketleri',
  faaliyetler: 'Aylık tüketim ve alımlar', sayac_okumalari: 'Sayaç okumaları', urun_uretimleri: 'Yıllık üretim', urun_receteleri: 'Reçete kalemleri', enerji_akislari: 'Enerji akışları', akis_adimlari: 'Akış adımları', akis_baglantilari: 'Akış hatları', urun_ayak_izleri: 'Ürün ayak izleri',
  arac_tipleri: 'Araç tipleri', nakliyeciler: 'Nakliyeciler', guzergahlar: 'Güzergâhlar', araclar: 'Araçlar', arac_yakitlari: 'Araç yakıtı', sevkiyatlar: 'Sevkiyatlar', sevkiyat_ayaklari: 'Sevkiyat ayakları',
  cbam_ayarlari: 'CBAM bilgileri', cbam_mallari: 'CBAM malları', cbam_onculleri: 'CBAM öncülleri', gri_aciklamalari: 'Rapor açıklamaları', baglantilar: 'Sistem bağlantıları', sutun_eslemeleri: 'Sütun eşlemeleri', veri_aktarimlari: 'Veri aktarımları',
} as const
export type TableName = keyof typeof TABLES
export const TABLE_NAMES = Object.keys(TABLES) as TableName[]
export type Cell = string | number | boolean | object | null
export type Line = Record<string, Cell>
export type Tables = Record<TableName, Line[]>
/** Bir tablodaki değişiklik: eklenen bütün satırlar, var olan satırların yalnızca değişen sütunları, silinen kimlikler */
export interface Change { ekle?: Line[]; degistir?: Line[]; sil?: string[] }
export type Changes = Partial<Record<TableName, Change>>

const SOURCE = { elle: 'Elle', excel: 'Excel', api: 'Sistem' }, KIND = { kaynak: 'Kaynak', sayac: 'Sayaç', altyapi: 'Altyapı', hat: 'Üretim adımı' }, TARGET = { faaliyet: 'Faaliyet', okuma: 'Sayaç okuması', uretim: 'Üretim' }
const VERIFIED = { standart: 'Standart', veritabani: 'Veri tabanı', ikincil: 'Doğrulanmalı', kullanici: 'Kuruluşun değeri', paket: 'Paket', tedarikci: 'Tedarikçi belgesi' }
const ENERGY = { fuel: 'Yakıt', electricity: 'Elektrik', heat: 'Isı' }, BASIS = { fuel: 'Yakıt', direct: 'Doğrudan', gas: 'Gaz' }, METHOD = { beyan: 'Tedarikçi beyanı', hesap: 'Üretim verisinden hesap' }, BOUNDARY = { kapi: 'Beşikten kapıya', kismi: 'Daha dar' }
const QTY = { elle: 'Elle', faaliyet: 'Faaliyet verisi' }, READING = { elle: 'Elle', okuma: 'Sayaç okuması' }, PRE = { gercek: 'Gerçek', varsayilan: 'Varsayılan' }
const STAGE = Object.fromEntries(STAGES.map(x => [x.key, x.label])) as Record<StageKey, string>, SECTOR = Object.fromEntries(Object.entries(SECTORS).map(([k, x]) => [k, x.label])) as Record<CbamSector, string>
const back = <K extends string>(map: Record<K, string>, v: Cell | undefined, or: K): K => (Object.keys(map) as K[]).find(k => map[k] === v) ?? or

const LIBRARY = new Map(FACTORS.map(f => [f.id, f]))
/** Programın hesapladığı sütunlar. Tabloda değiştirilseler de programa alınmaz, sonraki yazımda düzelir. */
export const COMPUTED: Partial<Record<TableName, string[]>> = {
  emisyon_faktorleri: ['kg_co2e_birim'], faaliyetler: ['yil', 'ay', 'birim', 'kapsam', 'kg_co2e', 'kg_co2e_pazar', 'enerji_gj'], sayac_okumalari: ['yil', 'ay', 'sayac_id', 'birim'], urun_uretimleri: ['birim'], urun_receteleri: ['birim'],
  sevkiyatlar: ['donem', 'yil', 'ay', 'ton_km', 'kg_co2e', 'kg_co2e_uretim_dahil'], arac_yakitlari: ['yil', 'ay', 'arac_id', 'tesis_id', 'sahiplik', 'birim', 'kapsam', 'kg_co2e', 'toplama_giren_kg_co2e'], sevkiyat_ayaklari: ['sahiplik', 'ton_km', 'kapsam', 'kapsam3_kategori', 'dayanak', 'toplama_girer', 'kg_co2e', 'kg_co2e_uretim_dahil'],
  akis_adimlari: ['sayac_id', 'kg_co2e'], akis_baglantilari: ['pay_yuzde', 'kg_co2e'],
}
const TIMES: Partial<Record<TableName, string[]>> = { emisyon_faktorleri: ['onay_zamani'], faktor_paketleri: ['yuklenme'], baglantilar: ['son_calisma', 'son_otomatik'], veri_aktarimlari: ['zaman'] }

const text = (v: unknown): string | null => { const t = String(v ?? '').trim(); return t || null }
const time = (v: unknown): string | null => { const t = v ? Date.parse(String(v)) : NaN; return Number.isNaN(t) ? null : new Date(t).toISOString() }
/** Hesaplanan değer: kayan nokta artığı satırı her yazımda değişmiş göstermesin */
const n = (v: number | null | undefined): number | null => v == null || !Number.isFinite(v) ? null : +v.toPrecision(12)
/** Girilen değer */
const m = (v: number | null | undefined): number | null => v == null || !Number.isFinite(v) ? null : +v.toPrecision(15)
const whole = (v: number | null | undefined): number | null => v == null || !Number.isFinite(v) ? null : Math.round(v)
const yes = (v: boolean | undefined) => v || null
/** Aracın önceki sahiplik dönemleri, tabloda okunur adlarla */
const pastOut = (t: Term): Line => slim({ sahiplik: OWNERS[t.own], yakiti_alan: t.fuelBy && FUEL_BY[t.fuelBy], baslangic: t.from, bitis: t.to }) as Line
const termIn = (r: Line): Term => slim({ own: back(OWNERS, r.sahiplik, 'nakliyeci'), fuelBy: r.yakiti_alan ? back(FUEL_BY, r.yakiti_alan, 'nakliyeci') : undefined, from: DAY.test(str(r.baslangic)) ? str(r.baslangic).slice(0, 10) : undefined, to: DAY.test(str(r.bitis)) ? str(r.bitis).slice(0, 10) : undefined })
const filled = (o: object) => { const t = JSON.parse(JSON.stringify(o)); return Object.keys(t).length ? t as object : null }

/** Programdaki verinin ilişkili tablolara dönüşmüş hâli. Olmayan bir kaydı gösteren kimlikler boş bırakılır. */
export function toTables(s: AppState, factors: Map<string, Factor>): Tables {
  const known = (list: { id: string }[]) => { const ids = new Set(list.map(x => x.id)); return (id: string | undefined) => id && ids.has(id) ? id : null }
  const site = known(s.sites), partner = known(s.partners), material = known(s.materials), asset = known(s.assets), product = known(s.products), flow = known(s.flows), route = known(s.routes), carrier = known(s.carriers), fuels = fuelPlan(s, factors), vehicle = known(vehiclesOf(s)), pack = known(s.packs), tags = new Map(s.meters.map(x => [x.tag, x])), mats = new Map(s.materials.map(x => [x.id, x]))
  const factor = (id: string | undefined) => id && factors.has(id) ? id : null
  const emission = new Map(computeRows(s, factors).map(r => [r.activity.id, r])), when = (p: string) => ({ donem: p, yil: +p.slice(0, 4), ay: +p.slice(5, 7) }), c = s.company
  const freight = freightCalculator(s, factors), sent = new Map(s.shipments.map(x => [x.id, freight(x)]))
  const out: Tables = {
    sirketler: [{ id: 'sirket', ad: text(c.name), sektor: text(c.sector), adres: text(c.address), ulke: text(c.country), raporlama_yili: whole(c.year), temel_yil: whole(c.baseYear), gwp_seti: c.gwp, konsolidasyon: c.consolidation, iletisim: text(c.contact),
      temel_yil_kapsam1_t: m(c.baseline?.s1), temel_yil_kapsam2_t: m(c.baseline?.s2), temel_yil_kapsam3_t: m(c.baseline?.s3), temel_yil_gerekcesi: text(c.baseYearReason), hedef_yili: whole(c.target?.year), hedef_kapsam12_yuzde: m(c.target?.s12pct), hedef_kapsam3_yuzde: m(c.target?.s3pct),
      ciro_milyon_tl: m(c.revenueMTRY), calisan_sayisi: m(c.employees), gri_surumu: s.gri.edition, ornek_veri: yes(s.demo) }],
    tesisler: s.sites.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), sehir: text(x.city), ulke: text(x.country), adres: text(x.address), pay_yuzde: m(x.share), unlocode: text(x.unlocode), enlem: text(x.lat), boylam: text(x.lon) })),
    tedarikciler: s.partners.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), ulke: text(x.country), iletisim: text(x.contact) })),
    malzemeler: s.materials.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), birim: text(x.unit), faktor_id: factor(x.factorId), tedarikci_id: partner(x.partnerId), birim_katsayisi: m(x.perUnit) })),
    urunler: s.products.map(x => ({ id: x.id, kod: text(x.sku), ad: text(x.name), birim: text(x.unit), birim_kutle_kg: m(x.massKg), tesis_id: site(x.siteId), cn_kodu: text(x.cn), akis_id: flow(x.flowId) })),
    sayaclar: s.meters.map(x => ({ id: x.id, etiket: text(x.tag), ad: text(x.name), tesis_id: site(x.siteId), olculen: text(x.medium), birim: text(x.unit) })),
    ekipmanlar: s.assets.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), tesis_id: site(x.siteId), tur: KIND[x.kind] })),
    emisyon_faktorleri: [...factors.values()].map(f => { const p = f.supplier, b = f.basis; return { id: f.id, ad: f.name, grup: text(f.group), kapsam: f.scope, kapsam3_kategori: f.s3cat ?? null, birim: text(f.unit), kg_co2e_birim: n(unitEmission(f, c.gwp).co2e), kaynak: text(f.source), yil: whole(f.year), dogrulama: VERIFIED[f.verification] ?? null,
      tedarikci_id: partner(p?.partnerId), malzeme_id: material(p?.materialId), gecerli_ilk_ay: text(p?.from), gecerli_son_ay: text(p?.to), belge_no: text(p?.docNo), kutuphane: yes(LIBRARY.has(f.id)), hesap_turu: BASIS[b.kind],
      ncv_gj: b.kind === 'fuel' ? m(b.ncv) : null, co2_kg_gj: b.kind === 'fuel' ? m(b.co2) : null, ch4_g_gj: b.kind === 'fuel' ? m(b.ch4) : null, n2o_g_gj: b.kind === 'fuel' ? m(b.n2o) : null, biyojenik: b.kind === 'fuel' ? yes(b.biogenic) : null,
      dogrudan_kg_co2e: b.kind === 'direct' ? m(b.co2e) : null, dogrudan_gj: b.kind === 'direct' ? m(b.gj) : null, gaz: b.kind === 'direct' ? text(b.gas) : null, gaz_karisimi: b.kind === 'gas' ? b.mix : null,
      enerji_turu: f.energy ? ENERGY[f.energy] : null, diger_adlar: f.aliases?.length ? f.aliases : null, paket_id: pack(f.packId), paket_kodu: text(f.code), belge_turu: text(p?.docType), yontem: p ? METHOD[p.method] : null, sinir: p ? BOUNDARY[p.boundary] : null, nakliye_dahil: p?.transport ?? null, dogrulayan: text(p?.verifier),
      mense_ulke: text(p?.country), ureten_tesis: text(p?.installation), cn_kodu: text(p?.cn), cbam_dogrudan: m(p?.seeDirect), cbam_dolayli: m(p?.seeIndirect), hesap_dokumu: text(p?.calc), dosya: text(p?.file), onay_zamani: time(p?.approvedAt) } }),
    faktor_paketleri: s.packs.map(x => ({ id: x.id, ad: text(x.name), kaynak: text(x.source), yil: whole(x.year), surum: text(x.version), dosya: text(x.file), yuklenme: time(x.at) })),
    faaliyetler: s.activities.map(a => { const r = emission.get(a.id), f = factors.get(a.factorId); return { id: a.id, ...when(a.period), tesis_id: site(a.siteId), faktor_id: factor(a.factorId), malzeme_id: material(a.materialId), tedarikci_id: partner(a.partnerId), miktar: m(a.quantity), birim: f?.unit ?? null, kapsam: f?.scope ?? null,
      kg_co2e: n(r?.kg), kg_co2e_pazar: n(r?.marketKg), enerji_gj: n(r?.gj), veri_kaynagi: SOURCE[a.source], belge_no: text(a.ref), aciklama: text(a.note), pazar_faktoru: m(a.marketFactor), aktarim_id: text(a.batchId), baglanti_id: text(a.conn), gecici: yes(a.partial) } }),
    sayac_okumalari: s.readings.map(x => { const t = tags.get(x.tag); return { id: x.id, ...when(x.period), sayac_id: t?.id ?? null, etiket: text(x.tag), deger: m(x.value), birim: t?.unit ?? null, veri_kaynagi: SOURCE[x.source], aktarim_id: text(x.batchId), baglanti_id: text(x.conn), gecici: yes(x.partial) } }),
    urun_uretimleri: s.products.flatMap(p => Object.entries(p.production).map(([y, q]) => ({ id: `${p.id}|${y}`, urun_id: p.id, yil: +y, miktar: m(q), birim: text(p.unit) }))),
    urun_receteleri: s.products.flatMap(p => p.lines.map((l, i) => { const t = l.materialId ? mats.get(l.materialId) : undefined; return { id: `${p.id}|${l.id}`, urun_id: p.id, asama: STAGE[l.stage], kalem: text(l.name), miktar: m(l.qty), birim: t?.unit ?? factors.get(l.factorId)?.unit ?? null, malzeme_id: material(l.materialId), faktor_id: factor(t?.factorId ?? l.factorId), sira: i + 1 } })),
    enerji_akislari: s.flows.map(f => ({ id: f.id, ad: text(f.name), tesis_id: site(f.siteId), yil: whole(f.year) })),
    akis_adimlari: [], akis_baglantilari: [],
    urun_ayak_izleri: s.products.flatMap(p => Object.entries(p.production).filter(([, q]) => q > 0).map(([y]) => { const x = computePcf(s, factors, p, +y); return { id: `${p.id}|${y}`, urun_id: p.id, yil: +y, birim: text(p.unit), hammadde_kg: n(x.stages.hammadde), tedarik_tasimasi_kg: n(x.stages.tasima), uretim_kg: n(x.stages.uretim), dagitim_kg: n(x.stages.dagitim), kullanim_kg: n(x.stages.kullanim), omur_sonu_kg: n(x.stages.omursonu),
      besikten_kapiya_kg: n(x.gate), besikten_mezara_kg: n(x.grave), tedarikci_verisi_yuzde: x.real == null ? null : n(x.real * 100) } })),
    arac_tipleri: vehiclesOf(s).map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), tasima_yolu: MODES[x.mode], yakma_kg_co2e_tkm: m(x.burn), uretim_kg_co2e_tkm: m(x.upstream), kaynak: text(x.source), kutuphane: yes(libraryVehicle(x.id) === x) })),
    nakliyeciler: s.carriers.map(x => ({ id: x.id, kod: text(x.code), ad: text(x.name), ulke: text(x.country), iletisim: text(x.contact) })),
    guzergahlar: s.routes.map(x => ({ id: x.id, kod: text(x.code), nereden: text(x.origin), nereye: text(x.destination), tasima_yolu: MODES[x.mode], mesafe_km: m(x.km), nereden_boylam: m(x.originAt?.[0]), nereden_enlem: m(x.originAt?.[1]), nereye_boylam: m(x.destinationAt?.[0]), nereye_enlem: m(x.destinationAt?.[1]) })),
    araclar: s.trucks.map(x => ({ id: x.id, plaka: text(x.plate), sahiplik: OWNERS[x.own], yakiti_alan: x.own === 'nakliyeci' && x.fuelBy ? FUEL_BY[x.fuelBy] : null, baslangic: text(x.from), bitis: text(x.to), arac_tipi_id: vehicle(x.vehicleId), tesis_id: site(x.siteId), nakliyeci_id: carrier(x.carrierId), onceki_donemler: x.past?.length ? x.past.map(pastOut) : null })),
    arac_yakitlari: fuels.list.map(r => ({ id: r.log.id, ...when(r.log.period), plaka: text(r.log.plate), arac_id: r.truck?.id ?? null, tesis_id: site(r.siteId), sahiplik: r.term ? OWNERS[r.term.own] : null, yakit_id: factor(r.log.fuelId), miktar: m(r.log.quantity), birim: FUELS.find(f => f.id === r.log.fuelId)?.unit ?? r.factor?.unit ?? null, km: m(r.log.km), kapsam: r.status === 'ok' ? r.scope : null, kg_co2e: r.status === 'ok' ? n(r.kg) : null, toplama_giren_kg_co2e: r.status === 'ok' ? n(r.kg * r.part) : null, veri_kaynagi: SOURCE[r.log.source] })),
    sevkiyatlar: s.shipments.map(x => { const r = sent.get(x.id)!; return { id: x.id, sevkiyat_no: text(x.no), tarih: x.date, ...when(x.date.slice(0, 7)), yon: DIRECTIONS[x.direction], tesis_id: site(x.siteId), tedarikci_id: partner(x.partnerId), karsi_taraf: text(x.party), malzeme_id: material(x.materialId), urun_id: product(x.productId), agirlik_t: m(x.tons), navlunu_odeyen: x.direction !== 'giden' ? null : x.payer ? 'Müşteri' : 'Biz',
      ton_km: n(r.tkm), kg_co2e: n(r.kg), kg_co2e_uretim_dahil: n(r.full), veri_kaynagi: SOURCE[x.source], aciklama: text(x.note), baglanti_id: text(x.conn) } }),
    sevkiyat_ayaklari: s.shipments.flatMap(x => { const r = sent.get(x.id)!; return r.legs.map((l, i) => ({ id: `${x.id}|${l.leg.id}`, sira: i + 1, sevkiyat_id: x.id, guzergah_id: route(l.leg.routeId), arac_tipi_id: vehicle(l.leg.vehicleId), nakliyeci_id: carrier(l.leg.carrierId), plaka: text(l.leg.plate), sefer_no: text(l.leg.trip), sahiplik: l.owner.own ? OWNERS[l.owner.own] : null, kendi_aracimiz: l.leg.own ?? null, gercek_mesafe_km: m(l.leg.km), yakit_id: factor(l.leg.fuelId), yakit_miktari: m(l.leg.fuel), nakliyeci_kg_co2e: m(l.leg.carrierKg), nakliyeci_uretim_dahil: yes(l.leg.carrierFull),
      ton_km: n(l.tkm), kapsam: l.scope, kapsam3_kategori: l.scope === 3 ? r.category : null, dayanak: l.error ? null : LEVELS[l.level], toplama_girer: !l.ours, kg_co2e: n(l.kg), kg_co2e_uretim_dahil: n(l.full) })) }),
    cbam_ayarlari: [{ id: 'cbam', isletmeci: text(s.cbam.operator), sicil_no: text(s.cbam.regNo), tesis_id: site(s.cbam.installationSiteId), sicil_tesis_kimligi: text(s.cbam.registryId), dogrulayici: text(s.cbam.verifier), sertifika_fiyati: m(s.cbam.certPrice), sebeke_faktoru: m(s.cbam.gridFactor) }],
    cbam_mallari: s.cbam.goods.map((g, i) => ({ id: g.id, sira: i + 1, urun_id: product(g.productId), cn_kodu: text(g.cn), sektor: SECTOR[g.sector], uretim_rotasi: text(g.route), ihracat_t: m(g.exportedT), varsayilan_deger: m(g.defaultValue), kiyas_degeri: m(g.benchmark), odenen_karbon_fiyati: m(g.carbonPricePaid), ad_en: text(g.nameEn), uretim_rotasi_en: text(g.routeEn) })),
    cbam_onculleri: s.cbam.goods.flatMap(g => g.precursors.map((x, i) => ({ id: `${g.id}|${x.id}`, sira: i + 1, mal_id: g.id, ad: text(x.name), ad_en: text(x.nameEn), cn_kodu: text(x.cn), ulke: text(x.country), oran: m(x.ratio), dogrudan_see: m(x.seeDirect), dolayli_see: m(x.seeIndirect), dayanak: PRE[x.basis], ureten_tesis: text(x.installation) }))),
    gri_aciklamalari: Object.entries(s.gri.notes).filter(([, v]) => text(v)).map(([id, v]) => ({ id, metin: text(v) })),
    baglantilar: s.connections.map(x => ({ id: x.id, ad: text(x.name), tur: x.type, adres: text(mask(x.url)), kimlik_dogrulama: x.auth, kullanici_adi: text(x.username), ana_veri_turu: x.master ?? null, son_calisma: time(x.lastRun), son_durum: text(x.lastStatus), son_duzey: x.lastLevel ?? null, son_otomatik: time(x.lastAuto), durdurulma_nedeni: text(x.paused), takvim: x.schedule ?? null, esleme: x.mapping ?? null,
      ayrintilar: filled({ queryTemplate: x.queryTemplate && mask(x.queryTemplate), params: x.params && mask(x.params), rowPath: x.rowPath, masterCols: x.masterCols, masterFixed: x.masterFixed, masterKnown: x.masterKnown, ships: x.ships, shipMap: x.shipMap, log: x.log }) })),
    sutun_eslemeleri: s.mappings.map(x => ({ id: x.id, ad: text(x.name), sutunlar: x.columns, esleme: x.mapping })),
    veri_aktarimlari: s.batches.map(x => ({ id: x.id, zaman: time(x.at), ad: text(x.name), kaynak: SOURCE[x.source], tur: TARGET[x.target], aktarilan: whole(x.rows), atlanan: whole(x.skipped) })),
  }
  for (const f of s.flows) {
    const r = computeFlow(s, f, factors, c.gwp), ids = new Set(f.nodes.map(x => x.id)), at = (id: string) => `${f.id}|${id}`
    f.nodes.forEach((x, i) => out.akis_adimlari.push({ id: at(x.id), akis_id: f.id, ad: text(x.name), tur: KIND[x.kind], sayac_id: x.tag ? tags.get(x.tag)?.id ?? null : null, ekipman_id: asset(x.assetId), faktor_id: factor(x.factorId), kg_co2e: n(r.node[x.id]?.total), sira: i + 1, x: m(x.x), y: m(x.y), simge: text(x.icon),
      miktar_kaynagi: x.qtyMode ? QTY[x.qtyMode] : null, miktar: m(x.quantity), elle_kg_co2e: m(x.manualKg), etiket: text(x.tag), okuma: m(x.reading), okuma_kaynagi: x.readingMode ? READING[x.readingMode] : null, birim: text(x.unit), cikti_toplami: m(x.outputTotal), urunler: x.productIds ?? null }))
    f.edges.forEach((e, i) => { if (ids.has(e.from) && ids.has(e.to)) { const k = r.edge[e.id]; out.akis_baglantilari.push({ id: at(e.id), akis_id: f.id, kaynak_adim_id: at(e.from), hedef_adim_id: at(e.to), pay_yuzde: k ? n(k.share * 100) : null, kg_co2e: k ? n(k.carry.total) : null, sira: i + 1 }) } })
  }
  return out
}

/* ---------- Karşılaştırma ---------- */
/** Postgres iç içe değerlerin alan sırasını değiştirir */
const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon)}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter(k => (v as Line)[k] !== undefined).map(k => `${k}:${canon((v as Line)[k])}`)}}` : JSON.stringify(v ?? null)
const same = (a: Cell | undefined, b: Cell | undefined) => (a ?? null) === (b ?? null) || typeof a === 'object' && typeof b === 'object' && canon(a) === canon(b)
const index = (rows: Line[] | undefined) => new Map((rows ?? []).map(r => [r.id as string, r]))
const bare = (r: Line): Line => Object.fromEntries(Object.entries(r).filter(([, v]) => v != null))

/** a tablosunu b yapmak için gereken değişiklikler */
export function diffTables(a: Partial<Tables> | null, b: Tables): Changes {
  const out: Changes = {}
  for (const t of TABLE_NAMES) {
    const was = index(a?.[t]), now = index(b[t]), ekle: Line[] = [], degistir: Line[] = [], sil = t === 'sirketler' ? [] : [...was.keys()].filter(id => !now.has(id))
    for (const [id, r] of now) {
      const o = was.get(id)
      if (!o) { ekle.push(bare(r)); continue }
      const ch = Object.keys(r).filter(k => !same(o[k], r[k]))
      if (ch.length) degistir.push(Object.fromEntries([['id', id], ...ch.map(k => [k, r[k] ?? null])]))
    }
    if (ekle.length || degistir.length || sil.length) out[t] = { ...(ekle.length && { ekle }), ...(degistir.length && { degistir }), ...(sil.length && { sil }) }
  }
  return out
}
/** Sunucudaki yazımın aynısı: olmayan satıra gelen değişiklik atlanır */
export function applyChanges(a: Partial<Tables>, ch: Changes): Partial<Tables> {
  const out = { ...a }
  for (const t of TABLE_NAMES) {
    const c = ch[t]; if (!c) continue
    const rows = index(a[t])
    for (const id of c.sil ?? []) rows.delete(id)
    for (const r of c.ekle ?? []) rows.set(r.id as string, r)
    for (const r of c.degistir ?? []) { const o = rows.get(r.id as string); if (o) rows.set(r.id as string, { ...o, ...r }) }
    out[t] = [...rows.values()]
  }
  return out
}
/** Postgres'in farklı yazdığı zamanları programdakiyle aynı biçime getirir */
export function received(t: Partial<Tables>): Partial<Tables> {
  const out = { ...t }
  for (const [name, cols] of Object.entries(TIMES) as [TableName, string[]][]) if (out[name]) out[name] = out[name]!.map(r => cols.some(k => r[k]) ? { ...r, ...Object.fromEntries(cols.map(k => [k, time(r[k])])) } : r)
  return out
}
export const countChanges = (ch: Changes) => Object.values(ch).reduce((a, c) => a + (c.ekle?.length ?? 0) + (c.degistir?.length ?? 0) + (c.sil?.length ?? 0), 0)

/* ---------- Tablolardan programa ---------- */
const str = (v: Cell | undefined) => v == null ? '' : String(v)
const opt = (v: Cell | undefined) => v == null || v === '' ? undefined : String(v)
/** Boylam ve enlemin ikisi de doluysa haritadaki konum */
const point = <K extends string>(k: K, x: Cell | undefined, y: Cell | undefined) => x == null || y == null || x === '' || y === '' ? {} : { [k]: [num(x), num(y)] } as Record<K, [number, number]>
const num = (v: Cell | undefined, or = 0) => { const x = v == null || v === '' ? NaN : Number(v); return Number.isFinite(x) ? x : or }
const maybe = (v: Cell | undefined) => { const x = v == null || v === '' ? NaN : Number(v); return Number.isFinite(x) ? x : null }
const obj = (v: Cell | undefined): Line => v && typeof v === 'object' && !Array.isArray(v) ? v as Line : {}
const list = (v: Cell | undefined): string[] => Array.isArray(v) ? v.map(String) : []
const DAY = /^\d{4}-\d\d-\d\d/, PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/
/** Boş alanları hiç yazmaz; programdaki kayıtta da yoklar */
const slim = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o }

/**
 * Tablolardaki satırları program verisine çevirir. Tabloda aynı kalan kayıt için programdaki nesne korunur;
 * hiçbir şey değişmediyse cur olduğu gibi döner.
 */
export function fromTables(t: Partial<Tables>, cur: AppState | null, curTables: Tables | null = null): AppState {
  const e = cur ?? emptyState(), rows = (k: TableName) => (t[k] ?? []).filter(r => typeof r.id === 'string' && r.id), mine = (k: TableName) => index(curTables?.[k])
  const equal = (k: TableName, a: Line | undefined, b: Line | undefined) => !!a && !!b && [...new Set([...Object.keys(a), ...Object.keys(b)])].every(c => c === 'sirket_id' || COMPUTED[k]?.includes(c) || same(a[c], b[c]))
  // Programdaki sıra korunur, yeni kayıtlar sona eklenir
  const kept = <T,>(old: T[], id: (x: T) => string, next: Map<string, T>): T[] => {
    const seen = new Set<string>(), out: T[] = []
    for (const x of old) { const y = next.get(id(x)); if (y && !seen.has(id(x))) { seen.add(id(x)); out.push(y) } }
    for (const [k, y] of next) if (!seen.has(k)) out.push(y)
    return out.length === old.length && out.every((x, i) => x === old[i]) ? old : out
  }
  const flat = <T extends { id: string }>(k: TableName, old: T[], make: (r: Line, was?: T) => T | null, by = 'kod', from = rows(k)): T[] => {
    const have = new Map(old.map(x => [x.id, x])), was = mine(k), next = new Map<string, T>()
    for (const r of [...from].sort((a, b) => str(a[by]).localeCompare(str(b[by]), 'tr') || str(a.id).localeCompare(str(b.id)))) { const id = r.id as string, o = have.get(id), x = o && equal(k, was.get(id), r) ? o : make(r, o); if (x) next.set(id, x) }
    return kept(old, x => x.id, next)
  }
  /** Üst kayda bağlı satırlar; hepsi aynıysa true */
  const group = (k: TableName, by: string) => { const g = new Map<string, Line[]>(); for (const r of rows(k)) { const p = str(r[by]); g.get(p)?.push(r) ?? g.set(p, [r]) } const w = new Map<string, Line[]>(); for (const r of curTables?.[k] ?? []) { const p = str(r[by]); w.get(p)?.push(r) ?? w.set(p, [r]) }
    return { of: (p: string) => (g.get(p) ?? []).sort((a, b) => num(a.sira, 1e9) - num(b.sira, 1e9) || str(a.id).localeCompare(str(b.id))), same: (p: string) => { const a = index(w.get(p)), b = g.get(p) ?? []; return a.size === b.length && b.every(r => equal(k, a.get(r.id as string), r)) } } }
  const short = (parent: string, id: Cell) => str(id).startsWith(`${parent}|`) ? str(id).slice(parent.length + 1) : str(id)

  const c = rows('sirketler')[0], wasC = curTables?.sirketler[0], sameC = cur && equal('sirketler', wasC, c)
  const company: AppState['company'] = sameC || !c ? e.company : {
    name: str(c.ad), sector: str(c.sektor), address: str(c.adres), country: str(c.ulke), contact: str(c.iletisim), consolidation: c.konsolidasyon === 'finansal' || c.konsolidasyon === 'sermaye' ? c.konsolidasyon : 'operasyonel', gwp: c.gwp_seti === 'AR5' ? 'AR5' : 'AR6',
    year: num(c.raporlama_yili, e.company.year), baseYear: num(c.temel_yil, e.company.baseYear), baseline: [c.temel_yil_kapsam1_t, c.temel_yil_kapsam2_t, c.temel_yil_kapsam3_t].some(v => v != null) ? { s1: num(c.temel_yil_kapsam1_t), s2: num(c.temel_yil_kapsam2_t), s3: num(c.temel_yil_kapsam3_t) } : null, baseYearReason: str(c.temel_yil_gerekcesi),
    target: c.hedef_yili != null ? { year: num(c.hedef_yili), s12pct: num(c.hedef_kapsam12_yuzde), s3pct: num(c.hedef_kapsam3_yuzde) } : null, revenueMTRY: num(c.ciro_milyon_tl), employees: num(c.calisan_sayisi),
  }
  const factorOf = (r: Line): Factor => ({ ...slim({ id: r.id as string, name: str(r.ad), group: str(r.grup), scope: (r.kapsam === 1 || r.kapsam === 2 ? r.kapsam : 3) as Factor['scope'], s3cat: maybe(r.kapsam3_kategori) ?? undefined, unit: str(r.birim), basis: basisOf(r), source: str(r.kaynak), year: num(r.yil), verification: back(VERIFIED, r.dogrulama, 'ikincil'),
    energy: r.enerji_turu ? back(ENERGY, r.enerji_turu, 'fuel') : undefined, aliases: list(r.diger_adlar).length ? list(r.diger_adlar) : undefined, packId: opt(r.paket_id), code: opt(r.paket_kodu),
    supplier: r.yontem ? slim({ materialId: str(r.malzeme_id), partnerId: str(r.tedarikci_id), from: str(r.gecerli_ilk_ay), to: opt(r.gecerli_son_ay), method: back(METHOD, r.yontem, 'beyan'), boundary: back(BOUNDARY, r.sinir, 'kismi'), transport: typeof r.nakliye_dahil === 'boolean' ? r.nakliye_dahil : undefined, docType: str(r.belge_turu), docNo: str(r.belge_no), verifier: opt(r.dogrulayan),
      country: opt(r.mense_ulke), installation: opt(r.ureten_tesis), cn: opt(r.cn_kodu), seeDirect: maybe(r.cbam_dogrudan) ?? undefined, seeIndirect: maybe(r.cbam_dolayli) ?? undefined, calc: opt(r.hesap_dokumu), file: opt(r.dosya), approvedAt: str(r.onay_zamani) }) : undefined }) })

  // Kütüphanedeki faktörün değeri programla gelir; tabloda yalnızca "Kuruluşun değeri" işaretli olan kuruluşun kendi değeridir
  const wasF = mine('emisyon_faktorleri'), overrides: AppState['factorOverrides'] = {}, own: Line[] = []
  for (const r of rows('emisyon_faktorleri')) {
    const id = r.id as string
    if (!LIBRARY.has(id)) { own.push(r); continue }
    if (r.dogrulama === VERIFIED.kullanici) overrides[id] = e.factorOverrides[id] && equal('emisyon_faktorleri', wasF.get(id), r) ? e.factorOverrides[id] : { basis: basisOf(r), source: str(r.kaynak), year: num(r.yil), verification: 'kullanici' }
  }
  const sameO = Object.keys(overrides).length === Object.keys(e.factorOverrides).length && Object.keys(overrides).every(k => overrides[k] === e.factorOverrides[k])

  const flows = flat<Flow>('enerji_akislari', e.flows, r => ({ id: r.id as string, name: str(r.ad), siteId: str(r.tesis_id), year: num(r.yil, company.year), nodes: [], edges: [] }), 'ad')
  const nodes = group('akis_adimlari', 'akis_id'), edges = group('akis_baglantilari', 'akis_id'), oldFlow = new Map(e.flows.map(f => [f.id, f]))
  const fullFlow = (f: Flow): Flow => {
    if (f === oldFlow.get(f.id) && nodes.same(f.id) && edges.same(f.id)) return f
    return { ...f, nodes: nodes.of(f.id).map((r, i): FlowNode => { const kind = back(KIND, r.tur, 'hat'), v = <T,>(k: FlowNode['kind'], x: T) => kind === k ? x : undefined; return slim({ id: short(f.id, r.id), kind, name: str(r.ad), x: num(r.x, 40 + i * 180), y: num(r.y, 80), icon: opt(r.simge), assetId: opt(r.ekipman_id), factorId: opt(r.faktor_id), qtyMode: r.miktar_kaynagi ? back(QTY, r.miktar_kaynagi, 'elle') : undefined,
      quantity: maybe(r.miktar) ?? undefined, manualKg: maybe(r.elle_kg_co2e) ?? undefined, tag: opt(r.etiket) ?? opt(rows('sayaclar').find(x => x.id === r.sayac_id)?.etiket), reading: maybe(r.okuma) ?? undefined, readingMode: r.okuma_kaynagi ? back(READING, r.okuma_kaynagi, 'elle') : undefined, unit: opt(r.birim), outputTotal: maybe(r.cikti_toplami) ?? undefined, productIds: Array.isArray(r.urunler) ? list(r.urunler) : v('hat', []) }) }),
      edges: edges.of(f.id).map(r => ({ id: short(f.id, r.id), from: short(f.id, r.kaynak_adim_id), to: short(f.id, r.hedef_adim_id) })) }
  }
  const products = flat<Product>('urunler', e.products, r => slim({ id: r.id as string, sku: str(r.kod), name: str(r.ad), unit: str(r.birim), massKg: num(r.birim_kutle_kg), siteId: str(r.tesis_id), cn: opt(r.cn_kodu), production: {}, flowId: opt(r.akis_id), lines: [] }))
  const made = group('urun_uretimleri', 'urun_id'), recipe = group('urun_receteleri', 'urun_id'), oldProduct = new Map(e.products.map(p => [p.id, p]))
  const fullProduct = (p: Product): Product => p === oldProduct.get(p.id) && made.same(p.id) && recipe.same(p.id) ? p : { ...p, production: Object.fromEntries(made.of(p.id).filter(r => maybe(r.yil)).map(r => [String(r.yil), num(r.miktar)])),
    lines: recipe.of(p.id).map(r => slim({ id: short(p.id, r.id), stage: back(STAGE, r.asama, 'hammadde'), name: str(r.kalem), qty: num(r.miktar), factorId: r.malzeme_id ? '' : str(r.faktor_id), materialId: opt(r.malzeme_id) })) }
  // Hazır araç tipinin değeri programla gelir; "kutuphane" işareti kaldırılan satır kuruluşun kendi değeridir
  const vehicles = flat('arac_tipleri', e.vehicles, r => slim({ id: r.id as string, code: str(r.kod), name: str(r.ad), mode: back(MODES, r.tasima_yolu, 'kara'), burn: num(r.yakma_kg_co2e_tkm), upstream: maybe(r.uretim_kg_co2e_tkm), source: str(r.kaynak) }), 'kod', rows('arac_tipleri').filter(r => !(r.kutuphane === true && libraryVehicle(r.id as string))))
  const shipments = flat<Shipment>('sevkiyatlar', e.shipments, r => DAY.test(str(r.tarih)) ? slim({ id: r.id as string, no: str(r.sevkiyat_no), date: str(r.tarih).slice(0, 10), direction: back(DIRECTIONS, r.yon, 'gelen'), siteId: str(r.tesis_id), partnerId: opt(r.tedarikci_id), party: opt(r.karsi_taraf), materialId: opt(r.malzeme_id), productId: opt(r.urun_id), tons: num(r.agirlik_t), payer: r.navlunu_odeyen === 'Müşteri' ? 'musteri' as const : undefined, source: back(SOURCE, r.veri_kaynagi, 'elle'), note: opt(r.aciklama), conn: opt(r.baglanti_id), legs: [] }) : null, 'tarih')
  const legRows = group('sevkiyat_ayaklari', 'sevkiyat_id'), oldShipment = new Map(e.shipments.map(x => [x.id, x]))
  const fullShipment = (x: Shipment): Shipment => x === oldShipment.get(x.id) && legRows.same(x.id) ? x : { ...x, legs: legRows.of(x.id).map((r): Leg => slim({ id: short(x.id, r.id), routeId: str(r.guzergah_id), vehicleId: str(r.arac_tipi_id), km: maybe(r.gercek_mesafe_km) ?? undefined, carrierId: opt(r.nakliyeci_id), plate: opt(r.plaka), trip: opt(r.sefer_no), own: r.kendi_aracimiz === true || (r.kendi_aracimiz === false && !!r.plaka ? false : undefined), fuelId: opt(r.yakit_id), fuel: maybe(r.yakit_miktari) ?? undefined, carrierKg: maybe(r.nakliyeci_kg_co2e) ?? undefined, carrierFull: r.nakliyeci_uretim_dahil === true || undefined })) }
  const goods = kept(e.cbam.goods, g => g.id, (() => {
    const pre = group('cbam_onculleri', 'mal_id'), was = mine('cbam_mallari'), old = new Map(e.cbam.goods.map(g => [g.id, g])), out = new Map<string, CbamGood>()
    for (const r of [...rows('cbam_mallari')].sort((a, b) => num(a.sira, 1e9) - num(b.sira, 1e9))) {
      const id = r.id as string, o = old.get(id)
      out.set(id, o && equal('cbam_mallari', was.get(id), r) && pre.same(id) ? o : slim({ id, productId: str(r.urun_id), cn: str(r.cn_kodu), sector: back(SECTOR, r.sektor, 'demir-celik'), route: str(r.uretim_rotasi), exportedT: num(r.ihracat_t), defaultValue: maybe(r.varsayilan_deger), benchmark: maybe(r.kiyas_degeri), carbonPricePaid: num(r.odenen_karbon_fiyati), nameEn: opt(r.ad_en), routeEn: opt(r.uretim_rotasi_en),
        precursors: pre.of(id).map(x => slim({ id: short(id, x.id), name: str(x.ad), nameEn: opt(x.ad_en), cn: str(x.cn_kodu), country: str(x.ulke), ratio: num(x.oran), seeDirect: num(x.dogrudan_see), seeIndirect: num(x.dolayli_see), basis: back(PRE, x.dayanak, 'varsayilan'), installation: opt(x.ureten_tesis) })) }))
    }
    return out
  })())
  const b = rows('cbam_ayarlari')[0], sameB = !b || cur && equal('cbam_ayarlari', curTables?.cbam_ayarlari[0], b)
  const cbam = sameB ? goods === e.cbam.goods ? e.cbam : { ...e.cbam, goods } : { operator: str(b.isletmeci), regNo: str(b.sicil_no), installationSiteId: str(b.tesis_id), registryId: str(b.sicil_tesis_kimligi), verifier: str(b.dogrulayici), certPrice: num(b.sertifika_fiyati), gridFactor: maybe(b.sebeke_faktoru), goods }
  const wasN = mine('gri_aciklamalari'), noteRows = rows('gri_aciklamalari'), sameN = !!curTables && wasN.size === noteRows.length && noteRows.every(r => equal('gri_aciklamalari', wasN.get(r.id as string), r)), edition = sameC || !c ? e.gri.edition : c.gri_surumu === '2016' ? '2016' : '2025'
  const gri = sameN && edition === e.gri.edition ? e.gri : { edition, notes: sameN ? e.gri.notes : Object.fromEntries(noteRows.map(r => [r.id as string, str(r.metin)])) } as AppState['gri']
  const each = <T,>(a: T[], fn: (x: T) => T, old: T[]) => { const x = a.map(fn); return x.length === old.length && x.every((v, i) => v === old[i]) ? old : x }

  const next: AppState = {
    ...e, demo: sameC || !c ? e.demo : c.ornek_veri === true, company, gri, cbam,
    sites: flat('tesisler', e.sites, r => slim({ id: r.id as string, code: str(r.kod), name: str(r.ad), city: str(r.sehir), country: str(r.ulke), address: opt(r.adres), unlocode: opt(r.unlocode), lat: opt(r.enlem), lon: opt(r.boylam), share: num(r.pay_yuzde, 100) })),
    partners: flat('tedarikciler', e.partners, r => slim({ id: r.id as string, code: str(r.kod), name: str(r.ad), country: str(r.ulke), contact: opt(r.iletisim) })),
    materials: flat('malzemeler', e.materials, r => slim({ id: r.id as string, code: str(r.kod), name: str(r.ad), unit: str(r.birim), factorId: str(r.faktor_id), perUnit: maybe(r.birim_katsayisi), partnerId: opt(r.tedarikci_id) })),
    meters: flat('sayaclar', e.meters, r => slim({ id: r.id as string, tag: str(r.etiket), name: str(r.ad), siteId: str(r.tesis_id), medium: opt(r.olculen), unit: str(r.birim) }), 'etiket'),
    assets: flat('ekipmanlar', e.assets, r => ({ id: r.id as string, code: str(r.kod), name: str(r.ad), siteId: str(r.tesis_id), kind: r.tur === KIND.altyapi ? 'altyapi' : 'hat' })),
    packs: flat('faktor_paketleri', e.packs, r => ({ id: r.id as string, name: str(r.ad), source: str(r.kaynak), year: num(r.yil), version: str(r.surum), file: str(r.dosya), at: str(r.yuklenme) }), 'yuklenme'),
    customFactors: flat('emisyon_faktorleri', e.customFactors, factorOf, 'ad', own),
    factorOverrides: sameO ? e.factorOverrides : overrides,
    activities: flat('faaliyetler', e.activities, r => PERIOD.test(str(r.donem)) ? slim({ id: r.id as string, siteId: str(r.tesis_id), period: str(r.donem), factorId: str(r.faktor_id), materialId: opt(r.malzeme_id), partnerId: opt(r.tedarikci_id), quantity: num(r.miktar), source: back(SOURCE, r.veri_kaynagi, 'elle'), ref: opt(r.belge_no), note: opt(r.aciklama), marketFactor: maybe(r.pazar_faktoru) ?? undefined,
      batchId: opt(r.aktarim_id), conn: opt(r.baglanti_id), partial: r.gecici === true || undefined }) : null, 'donem'),
    readings: flat('sayac_okumalari', e.readings, r => { const tag = opt(r.etiket) ?? opt(rows('sayaclar').find(x => x.id === r.sayac_id)?.etiket); return tag && PERIOD.test(str(r.donem)) ? slim({ id: r.id as string, tag, period: str(r.donem), value: num(r.deger), source: back(SOURCE, r.veri_kaynagi, 'elle'), batchId: opt(r.aktarim_id), conn: opt(r.baglanti_id), partial: r.gecici === true || undefined }) : null }, 'donem'),
    trucks: flat<Truck>('araclar', e.trucks, r => r.plaka ? slim({ id: r.id as string, plate: showPlate(r.plaka), name: showPlate(r.plaka), ...termIn(r), vehicleId: opt(r.arac_tipi_id), siteId: opt(r.tesis_id), carrierId: opt(r.nakliyeci_id), past: Array.isArray(r.onceki_donemler) && r.onceki_donemler.length ? (r.onceki_donemler as Line[]).map(termIn) : undefined }) : null, 'plaka'),
    fuelLogs: flat<FuelLog>('arac_yakitlari', e.fuelLogs, r => { const plate = showPlate(r.plaka), period = str(r.donem), fuelId = opt(r.yakit_id) ?? 'diesel-car'; return plate && PERIOD.test(period) ? slim({ id: r.id as string, code: fuelCode(plate, period, fuelId), name: `${plate}, ${period}`, plate, period, fuelId, quantity: num(r.miktar), km: maybe(r.km), source: back(SOURCE, r.veri_kaynagi, 'elle') }) : null }, 'donem'),
    vehicles, shipments: each(shipments, fullShipment, e.shipments),
    carriers: flat('nakliyeciler', e.carriers, r => slim({ id: r.id as string, code: str(r.kod), name: str(r.ad), country: str(r.ulke), contact: opt(r.iletisim) })),
    routes: flat('guzergahlar', e.routes, r => ({ id: r.id as string, code: str(r.kod), name: `${str(r.nereden)} → ${str(r.nereye)}`, origin: str(r.nereden), destination: str(r.nereye), mode: back(MODES, r.tasima_yolu, 'kara'), km: num(r.mesafe_km), ...point('originAt', r.nereden_boylam, r.nereden_enlem), ...point('destinationAt', r.nereye_boylam, r.nereye_enlem) })),
    flows: each(flows, fullFlow, e.flows), products: each(products, fullProduct, e.products),
    // Adreste gizli anahtar varsa tabloda gizlenir; bu bilgisayardaki tam adres korunur
    connections: flat<Connection>('baglantilar', e.connections, (r, was) => {
      const d = obj(r.ayrintilar), full = (now: string, mine: string | undefined) => mine && text(mask(mine)) === text(now) ? mine : now
      return slim({ id: r.id as string, name: str(r.ad), type: (['mii', 'odata', 'webhook'] as const).find(x => x === r.tur) ?? 'rest', url: full(str(r.adres), was?.url), auth: (['basic', 'bearer'] as const).find(x => x === r.kimlik_dogrulama) ?? 'none', username: opt(r.kullanici_adi), master: opt(r.ana_veri_turu) as Connection['master'],
        lastRun: opt(r.son_calisma), lastStatus: opt(r.son_durum), lastLevel: opt(r.son_duzey) as Connection['lastLevel'], lastAuto: opt(r.son_otomatik), paused: opt(r.durdurulma_nedeni), schedule: r.takvim ? r.takvim as Connection['schedule'] : undefined, mapping: r.esleme ? r.esleme as Connection['mapping'] : undefined,
        queryTemplate: d.queryTemplate ? full(str(d.queryTemplate), was?.queryTemplate) : undefined, params: d.params ? full(str(d.params), was?.params) : undefined, rowPath: opt(d.rowPath), masterCols: d.masterCols as Connection['masterCols'] ?? undefined, masterFixed: d.masterFixed as Connection['masterFixed'] ?? undefined, masterKnown: d.masterKnown === true || undefined, ships: d.ships === true || undefined, shipMap: d.shipMap as Connection['shipMap'] ?? undefined, log: d.log as Connection['log'] ?? undefined })
    }, 'ad'),
    mappings: flat('sutun_eslemeleri', e.mappings, r => r.esleme && typeof r.esleme === 'object' ? { id: r.id as string, name: str(r.ad), columns: list(r.sutunlar), mapping: r.esleme as AppState['mappings'][number]['mapping'] } : null, 'ad'),
    batches: (x => x === e.batches ? x : [...x].sort((a, z) => z.at.localeCompare(a.at)))(flat('veri_aktarimlari', e.batches, r => ({ id: r.id as string, at: str(r.zaman), name: str(r.ad), source: back(SOURCE, r.kaynak, 'elle'), target: back(TARGET, r.tur, 'faaliyet'), rows: num(r.aktarilan), skipped: num(r.atlanan) }), 'zaman')),
  }
  return cur && (Object.keys(next) as (keyof AppState)[]).every(k => next[k] === cur[k]) ? cur : next
}
function basisOf(r: Line): Basis {
  if (r.hesap_turu === BASIS.fuel) return slim({ kind: 'fuel', ncv: num(r.ncv_gj), co2: num(r.co2_kg_gj), ch4: num(r.ch4_g_gj), n2o: num(r.n2o_g_gj), biogenic: r.biyojenik === true || undefined })
  if (r.hesap_turu === BASIS.gas) return { kind: 'gas', mix: Object.fromEntries(Object.entries(obj(r.gaz_karisimi)).map(([k, v]) => [k, num(v)])) }
  // Panelden eklenen satırda yalnızca kg_co2e_birim doldurulmuş olabilir
  return slim({ kind: 'direct', co2e: num(r.dogrudan_kg_co2e, num(r.kg_co2e_birim)), gj: maybe(r.dogrudan_gj) ?? undefined, gas: opt(r.gaz) as never })
}
