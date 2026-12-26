// Tedarikçi API'si. GET istenen malzemeleri verir, POST değerleri alır. Gelen veri denetlenir, anahtarla
// şifrelenip bekletilir; hesaba ancak programda onaylanınca girer.
import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'

const MAX = 256 * 1024, ITEMS = 500, WAITING = 100, HOURLY = 60
const iso = t => new Date(t).toISOString(), TS = n => `$${n}::text::timestamptz`
const sha = t => crypto.createHash('sha256').update(t).digest()
const { subtle } = globalThis.crypto
const aes = key => subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']), aad = kind => new TextEncoder().encode(kind)
async function seal(key, kind, value) {
  const iv = crypto.randomBytes(12), ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(kind) }, await aes(key), new TextEncoder().encode(JSON.stringify(value)))
  return Buffer.concat([iv, Buffer.from(ct)]).toString('base64url')
}
async function unseal(key, kind, text) {
  const b = Buffer.from(text, 'base64url')
  return JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: aad(kind) }, await aes(key), b.subarray(12))))
}

const T = {
  key: ['API anahtarı geçersiz ya da süresi dolmuş.', 'The API key is invalid or has expired.'],
  json: ['İstek gövdesi geçerli bir JSON nesnesi değil.', 'The request body is not a valid JSON object.'],
  method: ['GET ya da POST kullanın.', 'Use GET or POST.'], big: ['İstek 256 KB sınırını aşıyor.', 'The request exceeds the 256 KB limit.'],
  busy: ['Çok sık gönderildi. Daha sonra yeniden deneyin.', 'Too many requests. Try again later.'], fail: ['Serviste bir sorun oldu. Biraz sonra yeniden deneyin.', 'Something went wrong on our side. Try again in a moment.'],
  bad: ['Veri kaydedilmedi. Sorunları düzeltip yeniden gönderin.', 'Nothing was saved. Fix the problems and send again.'],
  items: [`items, 1 ile ${ITEMS} arasında kayıt içeren bir liste olmalı.`, `items must be a list with 1 to ${ITEMS} entries.`], object: ['Bir JSON nesnesi olmalı.', 'Must be a JSON object.'],
  unknown: ['Bilinmeyen alan.', 'Unknown field.'], need: ['Bu alan gerekli.', 'This field is required.'],
  num: ['Tırnaksız bir sayı olmalı, örneğin 2100.5', 'Must be a number without quotes, for example 2100.5'], pos: ['Sıfırdan büyük olmalı.', 'Must be greater than zero.'], neg: ['Eksi olamaz.', 'Must not be negative.'],
  bool: ['true ya da false olmalı.', 'Must be true or false.'], text: ['En çok 200 karakterlik bir metin olmalı.', 'Must be text of at most 200 characters.'],
  month: ['YYYY-AA biçiminde olmalı, örneğin 2026-01', 'Must be in YYYY-MM format, for example 2026-01'], year: ['Geçerli bir yıl olmalı, örneğin 2026', 'Must be a valid year, for example 2026'], order: ['validFrom ayından önce olamaz.', 'Must not be before validFrom.'],
  one: ['Şunlardan biri olmalı: ', 'Must be one of: '], code: ['Bu kod sizden istenen malzemeler arasında yok. Listeyi GET ile alın.', 'This code is not among the requested materials. Use GET to read the list.'],
  both: ['value ya da production alanlarından yalnızca birini gönderin.', 'Send either value or production, not both.'], twice: ['Bu malzeme aynı istekte iki kez var.', 'This material appears twice in the same request.'],
  use: ['En az bir yakıt, elektrik ya da hammadde miktarı gerekli.', 'At least one fuel, electricity or raw material quantity is required.'], raws: ['En çok 4 hammadde, her biri name ve quantityT ile.', 'At most 4 raw materials, each with name and quantityT.'],
}
const DOCS = ['EPD', 'ISO_14067', 'VERIFIED_PCF', 'OWN_CALCULATION']
// Alan adı → formdaki alan ve türü. Birimi olan alanların adı birimiyle biter.
const VALUE = {
  value: ['value', 'pos', 1], unit: ['per', 'per', 1], cradleToGate: ['boundary', 'bool', 1], validFrom: ['from', 'month', 1], validUntil: ['to', 'month'], deliveryIncluded: ['transport', 'bool'], documentType: ['docType', 'doc'], documentNo: ['docNo', 'text'], verifiedBy: ['verifier', 'text'],
  country: ['country', 'text'], site: ['installation', 'text'], cnCode: ['cn', 'text'], cbamDirectTPerT: ['seeDirect', 'num'], cbamIndirectTPerT: ['seeIndirect', 'num'],
}
const PROD = {
  year: [null, 'year', 1], output: ['output', 'pos', 1], country: ['country', 'text', 1], naturalGasM3: ['ng', 'num'], hardCoalT: ['coal', 'num'], ligniteT: ['lignite', 'num'], petcokeT: ['petcoke', 'num'], fuelOilT: ['fueloil', 'num'], lpgKg: ['lpg', 'num'], dieselL: ['diesel', 'num'],
  electricityKWh: ['el', 'num'], steamGJ: ['heat', 'num'], electricityFactorKgPerKWh: ['grid', 'num'], processCO2T: ['process', 'num'], rawMaterials: [null, 'raws'],
}
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const norm = t => String(t).toLowerCase().replace(/₂/g, '2').replace(/³/g, '3').replace(/\s+/g, '')
const clean = t => t.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim()

/** Gövdeyi formun cevabına çevirir; tek bir sorun bile varsa hiçbir şey alınmaz */
export function readBody(form, body, say, now) {
  const problems = [], add = (path, text) => { if (problems.length < 100) problems.push({ path, message: text }) }
  const known = (o, names, at) => { for (const k of Object.keys(o)) if (!names.includes(k)) add(at + k.slice(0, 60), say('unknown')) }
  known(body, ['preparedBy', 'items'], '')
  let by = ''; if (body.preparedBy != null) { if (typeof body.preparedBy !== 'string' || body.preparedBy.length > 200) add('preparedBy', say('text')); else by = clean(body.preparedBy) }
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > ITEMS) { add('items', say('items')); return { problems } }
  const mats = new Map(form.mats.map(m => [m.code.trim().toLowerCase(), m])), seen = new Map(), lists = Object.fromEntries(form.fields.value.map(f => [f.key, f.list]))
  const read = (kind, v, path, mat) => {
    const no = (k, more = '') => { add(path, say(k) + more) }
    if (['num', 'pos'].includes(kind)) { if (typeof v !== 'number' || !Number.isFinite(v)) return no('num'); if (kind === 'pos' ? v <= 0 : v < 0) return no(kind === 'pos' ? 'pos' : 'neg'); return v }
    if (kind === 'bool') return typeof v === 'boolean' ? v : no('bool')
    if (kind === 'year') return Number.isInteger(v) && v >= 2000 && v <= new Date(now).getUTCFullYear() + 1 ? v : no('year')
    if (kind === 'month') { const m = typeof v === 'string' && v.match(/^(\d{4}-(?:0[1-9]|1[0-2]))(?:-(?:0[1-9]|[12]\d|3[01]))?$/); return m ? m[1] : no('month') }
    if (kind === 'doc') return DOCS.includes(v) ? lists.docType[DOCS.indexOf(v)] : no('one', DOCS.join(', '))
    if (kind === 'per') return typeof v === 'string' && mat.per.find(p => norm(p) === norm(v)) || no('one', mat.per.join(', '))
    return typeof v === 'string' && v.length <= 200 && clean(v) ? clean(v) : no('text')
  }
  const items = body.items.map((it, i) => {
    const at = `items[${i}].`
    if (!isObj(it)) { add(`items[${i}]`, say('object')); return null }
    if (typeof it.material !== 'string' || !it.material.trim()) { add(at + 'material', say(it.material == null ? 'need' : 'text')); return null }
    const mat = mats.get(it.material.trim().toLowerCase()); if (!mat) { add(at + 'material', say('code')); return null }
    const prod = it.production != null
    if (prod && it.value != null) { add(at + 'production', say('both')); return null }
    if (prod && !isObj(it.production)) { add(at + 'production', say('object')); return null }
    const src = prod ? it.production : it, map = prod ? PROD : VALUE, pre = prod ? `${at}production.` : at, f = {}; let year
    known(it, prod ? ['material', 'production'] : ['material', ...Object.keys(VALUE)], at); if (prod) known(src, Object.keys(PROD), pre)
    for (const [name, [key, kind, need]] of Object.entries(map)) {
      const v = Object.hasOwn(src, name) ? src[name] : undefined
      if (v == null || v === '') { if (need) add(pre + name, say('need')); continue }
      if (kind === 'raws') {
        if (!Array.isArray(v) || v.length > 4 || !v.every(isObj)) { add(pre + name, say('raws')); continue }
        v.forEach((r, n) => { const p = `${pre}${name}[${n}].`; known(r, ['name', 'quantityT'], p); for (const [k, kd, to] of [['name', 'text', `raw${n + 1}`], ['quantityT', 'pos', `raw${n + 1}q`]]) { if (r[k] == null) add(p + k, say('need')); else { const x = read(kd, r[k], p + k); if (x !== undefined) f[to] = x } } })
        continue
      }
      const x = read(kind, v, pre + name, mat)
      if (x === undefined) continue
      if (kind === 'year') year = x; else f[key] = kind === 'bool' ? lists[key][x ? 0 : 1] : x
    }
    if (prod && !Object.keys(f).some(k => !['output', 'country', 'grid'].includes(k) && f[k])) add(at + 'production', say('use'))
    if (f.from && f.to && f.to < f.from) add(at + 'validUntil', say('order'))
    // Aynı malzeme yalnızca farklı aylardan başlayan iki değer için yinelenebilir
    const before = seen.get(mat) ?? [], tag = prod ? 'production' : f.from ?? ''
    if (before.length && (prod || before.includes('production') || before.includes(tag))) add(at + 'material', say('twice'))
    seen.set(mat, [...before, tag])
    return { mat, year: prod ? year : Number(f.from?.slice(0, 4)), mode: prod ? 'prod' : 'value', f }
  })
  return { problems, value: { v: 1, by, items } }
}

/** @param tx(fn) fn'e (metin, değerler) => satırlar işlevi veren veritabanı işlemi */
export function createApi({ tx, now = Date.now, log = console.error }) {
  const send = (status, body, headers = {}) => new Response(JSON.stringify(body, null, 2), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } })
  return async req => {
    let lang = null
    // Anahtarın dili bilinmeden önceki hatalar iki dilde birden verilir
    const say = k => lang == null ? `${T[k][1]} / ${T[k][0]}` : T[k][lang], err = (status, k, headers, more) => send(status, { error: say(k), ...more }, headers)
    try {
      if (req.method !== 'GET' && req.method !== 'POST') return err(405, 'method', { Allow: 'GET, POST' })
      const given = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '', secret = given.trim().match(/^yaprak_([A-Za-z0-9_-]{43})$/)?.[1]
      const wrong = () => err(401, 'key', { 'WWW-Authenticate': 'Bearer' })
      if (!secret) return wrong()
      if (Number(req.headers.get('content-length') ?? 0) > MAX) return err(413, 'big')
      const text = req.method === 'POST' ? await req.text() : ''; if (Buffer.byteLength(text) > MAX) return err(413, 'big')
      const id = sha(`yaprak-api-kimlik:${secret}`).toString('base64url'), key = sha(`yaprak-api-anahtar:${secret}`)
      return await tx(async q => {
        // Güncelleme satırı kilitler; aynı anahtarla gelen eşzamanlı istekler sıraya girer
        const [k] = await q(`update yaprak.api_anahtarlari set son_kullanim = ${TS(2)} where kimlik = $1 and bitis > ${TS(2)} returning icerik, bitis`, [id, iso(now())])
        if (!k) return wrong()
        const form = await unseal(key, 'api-bilgi', k.icerik); lang = form.lang === 'en' ? 1 : 0
        const [last] = await q('select id, ozet, geldi from yaprak.api_gonderimleri where anahtar = $1 order by geldi desc, id limit 1', [id])
        if (req.method === 'GET') return send(200, { customer: form.co, supplier: { code: form.partner.code, name: form.partner.name }, keyValidUntil: iso(k.bitis), lastReceivedAt: last ? iso(last.geldi) : null, materials: form.mats.map(m => ({ material: m.code, name: m.name, unit: m.unit, allowedUnits: m.per })) })
        let body; try { body = JSON.parse(text) } catch { /* aşağıda */ }
        if (!isObj(body)) return err(400, 'json')
        const { problems, value } = readBody(form, body, say, now())
        if (problems.length) return err(422, 'bad', {}, { problems })
        // Zaman aşımından sonra yinelenen istek ikinci bir kayıt açmaz
        const hash = crypto.createHmac('sha256', key).update(JSON.stringify(value)).digest('base64url')
        if (last?.ozet === hash) return send(200, { received: true, duplicate: true, reference: last.id, items: value.items.length })
        const [n] = await q(`select count(*) filter (where icerik is not null)::int as bekleyen, count(*) filter (where geldi > ${TS(2)})::int as saat from yaprak.api_gonderimleri where anahtar = $1`, [id, iso(now() - 3600000)])
        if (n.bekleyen >= WAITING || n.saat >= HOURLY) return err(429, 'busy', { 'Retry-After': '3600' })
        const [row] = await q(`insert into yaprak.api_gonderimleri (anahtar, ozet, icerik, geldi) values ($1, $2, $3, ${TS(4)}) returning id`, [id, hash, await seal(key, 'api-veri', value), iso(now())])
        return send(202, { received: true, reference: row.id, items: value.items.length })
      })
    } catch (e) { log('yaprak-tedarikci', req.method, e?.message); return err(500, 'fail') }
  }
}

