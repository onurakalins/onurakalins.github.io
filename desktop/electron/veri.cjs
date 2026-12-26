// Karbon verisi Supabase'de durur; bu bilgisayardaki dosya internetsiz çalışma içindir. Bağlantı yalnızca yöneticinin izniyle açılır.
const crypto = require('node:crypto')

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, valid = id => { if (!ID.test(id)) throw new Error('Geçersiz şirket kimliği.'); return id }
/** @param remote(op, args) yaprak-veri işlevine istek  @param url bağlı proje adresi ya da null  @param last { read(id), write(id, metin), remove(id) } son eşitlenen satırlar  @param rows() işlem günlüğü */
function createData({ read, write, remote, url, last, rows = () => [], now = Date.now }) {
  const doc = () => ({ on: false, at: null, error: null, sirket: null, ...read() }), edit = p => write({ ...doc(), ...p })
  const pc = () => { let id = doc().pc; if (!id) edit({ pc: id = crypto.randomUUID() }); return id }
  let running = Promise.resolve()
  // Aynı anda tek istek çalışır, sonraki öncekini bekler
  const queue = fn => { const r = running.then(fn, fn); running = r.catch(() => {}); return r }
  const ready = () => { if (!url()) throw new Error('Önce Supabase projenizi bağlayın.') }
  return {
    /** old: 0.22 sürümünün yazdığı şirket, ilk eşitlemede sürdürülür */
    info: () => { const d = doc(), u = url(); return { url: u, on: !!u && d.on, at: d.at, error: d.error, old: d.sirket, pc: pc() } },
    turn(on) { if (on) ready(); edit({ on: !!on, error: null }) },
    list: () => { ready(); return remote('sirketler', {}) },
    base: id => last.read(valid(id)),
    baseSave: (id, text) => { JSON.parse(text); last.write(valid(id), text); if (doc().sirket) edit({ sirket: null }) },
    sync: (sirket, degisiklik, oku) => queue(async () => {
      ready(); valid(sirket)
      try { const r = await remote('esitle', { sirket, degisiklik, oku: !!oku }); edit({ at: new Date(now()).toISOString(), error: null }); return r } catch (e) { edit({ error: e.message }); throw e }
    }),
    /** Günlüğün daha önce gönderilmemiş satırları; hesap işlemleri gönderilmez */
    log: sirket => queue(async () => {
      ready(); valid(sirket); const id = pc(), sent = doc().gunluk?.[sirket] ?? 0, all = rows().filter(r => r.n > sent)
      for (let i = 0; i < all.length; i += 500) {
        const part = all.slice(i, i + 500)
        await remote('gunluk', { sirket, satirlar: part.map(r => ({ id: `${id}-${r.n}`, bilgisayar: id, sira: r.n, zaman: r.t, kullanici: r.u, ad_soyad: r.a, islem: r.op, kayit_turu: r.kind, kayit: r.rec, degisiklikler: r.ch, kaynak: r.src ?? null, ozet: r.h })) })
        edit({ gunluk: { ...doc().gunluk, [sirket]: part.at(-1).n } })
      }
    }),
    logList: sirket => { ready(); return remote('gunluk_oku', { sirket: valid(sirket) }) },
    remove: sirket => queue(async () => { ready(); await remote('sil', { sirket: valid(sirket) }); last.remove(sirket) }),
  }
}
module.exports = { createData }
