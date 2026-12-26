// Şifreli form ve cevapların bekleme yeri. İçeriği okuyamaz; yalnızca kimin neyi alabileceğini denetler.
import crypto from 'node:crypto'

const DAY = 86400000, MAX = 700 * 1024, TEXT = 300 * 1024, OPEN = 500, KEEP = 90 * DAY
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex')
const iso = t => new Date(t).toISOString(), TS = n => `$${n}::text::timestamptz`
const isId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x), isCipher = x => typeof x === 'string' && x.length > 20 && x.length <= TEXT && /^[A-Za-z0-9_-]+$/.test(x)
class Refused extends Error {}
const no = text => { throw new Refused(text) }
// Tedarikçi sayfası başka bir adreste durur. Çerez kullanılmaz, yetki gövdedeki anahtardadır.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400' }

/** @param tx(fn) fn'e (metin, değerler) => satırlar işlevi veren veritabanı işlemi */
export function createServer({ tx, now = Date.now, log = console.error }) {
  const box = async (q, key) => {
    const id = isId(key) ? sha(key) : ''
    if (!(await q(`update yaprak.form_kutulari set son_bakis = ${TS(2)} where ozet = $1 returning ozet`, [id, iso(now())])).length) no('Bu bilgisayarın form bağlantısı geçersiz. Yeni bir bağlantı koduyla yeniden bağlayın.')
    return id
  }
  const ids = list => Array.isArray(list) && list.length <= OPEN && list.every(isId) ? JSON.stringify(list) : no('Geçersiz istek.')
  const IN = "kimlik in (select jsonb_array_elements_text($2::text::jsonb))"
  const ops = {
    /* ---- program ---- */
    async bagla(q, { kod, kutu }) {
      const k = String(kod ?? '').toUpperCase().replace(/[^0-9A-F]/g, '')
      if (!isId(kutu)) no('Geçersiz istek.')
      if (k.length !== 24 || !(await q(`delete from yaprak.form_kodu where ozet = $1 and bitis > ${TS(2)} returning id`, [sha(k), iso(now())])).length) no('Bağlantı kodu yanlış ya da süresi dolmuş. SQL Editor\'de yeni kod alın.')
      await q('insert into yaprak.form_kutulari (ozet) values ($1) on conflict do nothing', [sha(kutu)])
    },
    async ekle(q, { kutu, kimlik, icerik, bitis }) {
      const b = await box(q, kutu), end = Date.parse(bitis)
      if (!isId(kimlik) || !(end > now() && end < now() + 370 * DAY)) no('Geçersiz istek.')
      if (!isCipher(icerik)) no('Form çok büyük. Malzemeleri iki forma bölün.')
      if ((await q('select count(*)::int as n from yaprak.formlar where kutu = $1', [b]))[0].n >= OPEN) no(`En çok ${OPEN} form açık durabilir. Eski formları kaldırın.`)
      if (!(await q(`insert into yaprak.formlar (kimlik, kutu, icerik, bitis) values ($1, $2, $3, ${TS(4)}) on conflict do nothing returning kimlik`, [kimlik, b, icerik, iso(end)])).length) no('Geçersiz istek.')
    },
    /** Alınmamış formların durumu; cevaplar yanıtı büyütmesin diye en çok 20'şer gelir */
    async al(q, { kutu }) {
      const b = await box(q, kutu), rows = await q('select kimlik, acildi, yanitlandi from yaprak.formlar where kutu = $1 and icerik is not null order by yanitlandi nulls last', [b]), texts = new Map((await q('select kimlik, yanit from yaprak.formlar where kutu = $1 and yanit is not null order by yanitlandi limit 20', [b])).map(r => [r.kimlik, r.yanit]))
      return rows.map(r => ({ kimlik: r.kimlik, acildi: r.acildi && iso(r.acildi), yanitlandi: r.yanitlandi && iso(r.yanitlandi), yanit: texts.get(r.kimlik) ?? null }))
    },
    /** Program cevabı diske yazdı: içerik silinir, tedarikçi bağlantıyı açarsa yalnızca "gönderildi" görür */
    async alindi(q, { kutu, kimlikler }) { const b = await box(q, kutu); await q(`update yaprak.formlar set icerik = null, yanit = null where kutu = $1 and yanit is not null and ${IN}`, [b, ids(kimlikler)]) },
    async iptal(q, { kutu, kimlikler }) { const b = await box(q, kutu); await q(`delete from yaprak.formlar where kutu = $1 and ${IN}`, [b, ids(kimlikler)]) },
    async ayir(q, { kutu }) { await q('delete from yaprak.form_kutulari where ozet = $1', [await box(q, kutu)]) },
    /* ---- tedarikçi API'si, program tarafı; tedarikçi yaprak-tedarikci işlevine gönderir ---- */
    /** Yeni anahtar açar ya da duran anahtarın malzeme listesini ve süresini yeniler */
    async apiYaz(q, { kutu, kimlik, icerik, bitis }) {
      const b = await box(q, kutu), end = Date.parse(bitis)
      if (!isId(kimlik) || !(end > now() && end < now() + 370 * DAY)) no('Geçersiz istek.')
      if (!isCipher(icerik)) no('Malzeme listesi çok büyük.')
      if ((await q('select count(*)::int as n from yaprak.api_anahtarlari where kutu = $1 and kimlik <> $2', [b, kimlik]))[0].n >= OPEN) no(`En çok ${OPEN} API anahtarı açık durabilir.`)
      if (!(await q(`insert into yaprak.api_anahtarlari as a (kimlik, kutu, icerik, bitis) values ($1, $2, $3, ${TS(4)}) on conflict (kimlik) do update set icerik = excluded.icerik, bitis = excluded.bitis where a.kutu = excluded.kutu returning kimlik`, [kimlik, b, icerik, iso(end)])).length) no('Geçersiz istek.')
    },
    async apiAl(q, { kutu }) {
      const b = await box(q, kutu)
      return {
        anahtarlar: (await q('select kimlik, son_kullanim from yaprak.api_anahtarlari where kutu = $1', [b])).map(r => ({ kimlik: r.kimlik, sonKullanim: r.son_kullanim && iso(r.son_kullanim) })),
        gonderimler: (await q('select g.id, g.anahtar, g.icerik, g.geldi from yaprak.api_gonderimleri g join yaprak.api_anahtarlari a on a.kimlik = g.anahtar where a.kutu = $1 and g.icerik is not null order by g.geldi limit 20', [b])).map(r => ({ id: r.id, kimlik: r.anahtar, icerik: r.icerik, geldi: iso(r.geldi) })),
      }
    },
    async apiAlindi(q, { kutu, idler }) {
      const b = await box(q, kutu); if (!Array.isArray(idler) || idler.length > OPEN || !idler.every(x => typeof x === 'string')) no('Geçersiz istek.')
      await q('update yaprak.api_gonderimleri set icerik = null where id::text in (select jsonb_array_elements_text($2::text::jsonb)) and anahtar in (select kimlik from yaprak.api_anahtarlari where kutu = $1)', [b, JSON.stringify(idler)])
    },
    async apiSil(q, { kutu, kimlik }) { const b = await box(q, kutu); await q('delete from yaprak.api_anahtarlari where kutu = $1 and kimlik = $2', [b, isId(kimlik) ? kimlik : '']) },
    /* ---- tedarikçi ---- */
    async ac(q, { kimlik }) {
      const [f] = isId(kimlik) ? await q('select icerik, bitis, yanitlandi from yaprak.formlar where kimlik = $1', [kimlik]) : []
      if (f?.yanitlandi) return { durum: 'yanitlandi' }
      if (!f || new Date(f.bitis) <= now()) return { durum: 'yok' }
      await q(`update yaprak.formlar set acildi = ${TS(2)} where kimlik = $1 and acildi is null`, [kimlik, iso(now())])
      return { durum: 'acik', icerik: f.icerik, bitis: iso(f.bitis) }
    },
    /** İlk cevap geçerlidir; düzeltme için şirket yeni bağlantı gönderir */
    async yanit(q, { kimlik, yanit }) {
      if (!isId(kimlik)) return { durum: 'yok' }
      if (!isCipher(yanit)) no('Cevap gönderilemeyecek kadar büyük.')
      if ((await q(`update yaprak.formlar set yanit = $2, yanitlandi = ${TS(3)} where kimlik = $1 and yanitlandi is null and bitis > ${TS(3)} returning kimlik`, [kimlik, yanit, iso(now())])).length) return { durum: 'tamam' }
      return { durum: (await q('select 1 from yaprak.formlar where kimlik = $1 and yanitlandi is not null', [kimlik])).length ? 'yanitlandi' : 'yok' }
    },
  }
  const send = (status, body) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
  return async req => {
    if (req.method === 'OPTIONS') return send(204)
    if (req.method !== 'POST') return send(405, { hata: 'POST kullanın.' })
    let body
    try {
      if (Number(req.headers.get('content-length') ?? 0) > MAX) return send(413, { hata: 'İstek çok büyük.' })
      const text = await req.text(); if (text.length > MAX) return send(413, { hata: 'İstek çok büyük.' })
      body = JSON.parse(text)
    } catch { return send(400, { hata: 'Geçersiz istek.' }) }
    const op = body && typeof body.op === 'string' && Object.hasOwn(ops, body.op) ? ops[body.op] : null
    if (!op) return send(400, { hata: 'Bilinmeyen işlem.' })
    try {
      return send(200, { deger: await tx(async q => {
        await q(`delete from yaprak.formlar where bitis < ${TS(1)} or (yanitlandi is null and bitis < ${TS(2)})`, [iso(now() - KEEP), iso(now())])
        await q(`delete from yaprak.api_anahtarlari where bitis < ${TS(1)}`, [iso(now() - KEEP)])
        await q(`delete from yaprak.api_gonderimleri where icerik is null and geldi < ${TS(1)}`, [iso(now() - KEEP)])
        return await op(q, body) ?? null
      }) })
    } catch (e) {
      if (e instanceof Refused) return send(400, { hata: e.message })
      log('yaprak-form', body.op, e?.message)
      return send(500, { hata: 'Form servisinde bir sorun oldu. Biraz sonra yeniden deneyin.' })
    }
  }
}
