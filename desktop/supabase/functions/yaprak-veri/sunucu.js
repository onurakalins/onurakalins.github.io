// Programdaki verinin Supabase'deki kopyasını günceller. Tek yönlüdür: tablolarda elle yapılan değişiklik programa dönmez.
import crypto from 'node:crypto'

const MAX = 24 * 1024 * 1024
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
    async yaz(q, { kutu, sirket, veri }) {
      const b = await box(q, kutu)
      if (!isUuid(sirket) || !veri || typeof veri !== 'object' || Array.isArray(veri)) no('Geçersiz istek.')
      // Sahibi bağlantısını kaldırmış veri yeniden sahiplenilir, başka bir programınki değiştirilemez
      if (!(await q(`insert into yaprak.veri_sahipleri as s (sirket_id, kutu, son_yazma) values ($1::text::uuid, $2, ${TS(3)}) on conflict (sirket_id) do update set kutu = excluded.kutu, son_yazma = excluded.son_yazma where s.kutu is null or s.kutu = excluded.kutu returning sirket_id`, [sirket, b, iso(now())])).length) return { sahip: false }
      return { sahip: true, sayilar: (await q('select yaprak.veri_yaz($1::text::uuid, $2::text::jsonb) as n', [sirket, JSON.stringify(veri)]))[0].n }
    },
    async sil(q, { kutu, sirket }) {
      const b = await box(q, kutu)
      if (isUuid(sirket) && (await q('delete from yaprak.veri_sahipleri where sirket_id = $1::text::uuid and kutu = $2 returning sirket_id', [sirket, b])).length) await q('delete from public.sirketler where sirket_id = $1::text::uuid', [sirket])
    },
  }
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
  return async req => {
    if (req.method !== 'POST') return send(405, { hata: 'POST kullanın.' })
    let body
    try {
      if (Number(req.headers.get('content-length') ?? 0) > MAX) return send(413, { hata: 'Veri bu kopya için çok büyük.' })
      const text = await req.text(); if (text.length > MAX) return send(413, { hata: 'Veri bu kopya için çok büyük.' })
      body = JSON.parse(text)
    } catch { return send(400, { hata: 'Geçersiz istek.' }) }
    const op = body && typeof body.op === 'string' && Object.hasOwn(ops, body.op) ? ops[body.op] : null
    if (!op) return send(400, { hata: 'Bilinmeyen işlem.' })
    try { return send(200, { deger: await tx(q => op(q, body)) ?? null }) } catch (e) {
      if (e instanceof Refused) return send(400, { hata: e.message })
      log('yaprak-veri', body.op, e?.message)
      return send(500, { hata: 'Veri yazılamadı, tablolar önceki hâlinde kaldı. Biraz sonra yeniden denenecek.' })
    }
  }
}
