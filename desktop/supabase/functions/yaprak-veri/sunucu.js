// Karbon verisinin asıl yeri olan tabloları okur ve yazar. Projeye bağlı her bilgisayar bütün şirketleri açabilir.
import crypto from 'node:crypto'

const MAX = 40 * 1024 * 1024
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex')
const iso = t => new Date(t).toISOString(), TS = n => `$${n}::text::timestamptz`
const isKey = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x), isUuid = x => typeof x === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
class Refused extends Error {}
const no = text => { throw new Refused(text) }

/** @param tx(fn) fn'e (metin, değerler) => satırlar işlevi veren veritabanı işlemi */
export function createServer({ tx, now = Date.now, log = console.error }) {
  const box = async (q, key) => {
    const id = isKey(key) ? sha(key) : ''
    if (!(await q(`update yaprak.form_kutulari set son_bakis = ${TS(2)} where ozet = $1 returning ozet`, [id, iso(now())])).length) no('Bu bilgisayarın Supabase bağlantısı geçersiz. Yeni bir bağlantı koduyla yeniden bağlayın.')
    return id
  }
  const ops = {
    /** 0.22 sürümünün tek yönlü yazımı; bütün tabloyu değiştirdiği için artık kabul edilmez */
    async yaz(q, { kutu }) { await box(q, kutu); no('Supabase bağlantısı yenilendi. Güncelleme sayfasından programı güncelleyin.') },
    async sirketler(q, { kutu }) {
      await box(q, kutu)
      return q(`select s.sirket_id as id, s.ad, s.ornek_veri as ornek, v.son_yazma as at, (select count(*)::int from public.faaliyetler f where f.sirket_id = s.sirket_id) as kayit from public.sirketler s left join yaprak.veri_sahipleri v using (sirket_id) order by v.son_yazma desc nulls last, s.ad`)
    },
    /** Değişiklikleri yazar, oku verilirse şirketin bütün satırlarını aynı işlemde döndürür */
    async esitle(q, { kutu, sirket, degisiklik, oku }) {
      const b = await box(q, kutu)
      if (!isUuid(sirket) || !degisiklik || typeof degisiklik !== 'object' || Array.isArray(degisiklik)) no('Geçersiz istek.')
      const writes = Object.keys(degisiklik).length > 0, there = (await q('select coalesce(v.surum, 1) as surum from public.sirketler s left join yaprak.veri_sahipleri v using (sirket_id) where s.sirket_id = $1::text::uuid', [sirket]))[0]
      if (!there && !degisiklik.sirketler?.ekle?.length) return { yok: true }
      const veri = (await q('select yaprak.veri_esitle($1::text::uuid, $2::text::jsonb, $3::text::boolean) as v', [sirket, JSON.stringify(degisiklik), String(!!oku)]))[0].v
      if (writes) await q(`insert into yaprak.veri_sahipleri (sirket_id, kutu, son_yazma, surum) values ($1::text::uuid, $2, ${TS(3)}, 2) on conflict (sirket_id) do update set kutu = excluded.kutu, son_yazma = excluded.son_yazma, surum = 2`, [sirket, b, iso(now())])
      return { surum: there?.surum ?? 2, ...(oku && { veri }) }
    },
    async gunluk(q, { kutu, sirket, satirlar }) {
      await box(q, kutu)
      if (!isUuid(sirket) || !Array.isArray(satirlar) || satirlar.length > 1000) no('Geçersiz istek.')
      await q(`insert into public.islem_gunlugu select r.* from jsonb_array_elements($2::text::jsonb) e cross join lateral jsonb_populate_record(null::public.islem_gunlugu, e || jsonb_build_object('sirket_id', $1::text)) r where exists (select 1 from public.sirketler where sirket_id = $1::text::uuid) on conflict do nothing`, [sirket, JSON.stringify(satirlar)])
    },
    async gunluk_oku(q, { kutu, sirket }) {
      await box(q, kutu); if (!isUuid(sirket)) no('Geçersiz istek.')
      return q('select bilgisayar, sira::int, zaman, kullanici, ad_soyad, islem, kayit_turu, kayit, degisiklikler, kaynak, ozet from public.islem_gunlugu where sirket_id = $1::text::uuid order by zaman desc, sira desc limit 5000', [sirket])
    },
    async sil(q, { kutu, sirket }) {
      await box(q, kutu); if (!isUuid(sirket)) no('Geçersiz istek.')
      await q('delete from yaprak.veri_sahipleri where sirket_id = $1::text::uuid', [sirket]); await q('delete from public.sirketler where sirket_id = $1::text::uuid', [sirket])
    },
  }
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
  return async req => {
    if (req.method !== 'POST') return send(405, { hata: 'POST kullanın.' })
    let body
    try {
      if (Number(req.headers.get('content-length') ?? 0) > MAX) return send(413, { hata: 'Veri tek seferde yazılamayacak kadar büyük.' })
      const text = await req.text(); if (text.length > MAX) return send(413, { hata: 'Veri tek seferde yazılamayacak kadar büyük.' })
      body = JSON.parse(text)
    } catch { return send(400, { hata: 'Geçersiz istek.' }) }
    const op = body && typeof body.op === 'string' && Object.hasOwn(ops, body.op) ? ops[body.op] : null
    if (!op) return send(400, { hata: 'Bilinmeyen işlem.' })
    try { return send(200, { deger: await tx(q => op(q, body)) ?? null }) } catch (e) {
      if (e instanceof Refused) return send(400, { hata: e.message })
      log('yaprak-veri', body.op, e?.message)
      return send(500, { hata: e?.code === '23514' ? `Bir değer tabloya uymuyor (${e.constraint_name ?? e.constraint ?? 'kural'}). Tablolar önceki hâlinde kaldı.` : 'Supabase işlemi tamamlanamadı, tablolar önceki hâlinde kaldı.' })
    }
  }
}
