// Karbon verisinin Supabase'deki okunabilir kopyası. Asıl veri bu bilgisayardaki veri.json dosyasıdır; kopya yalnızca yöneticinin izniyle ve tek yönlü yazılır.
const crypto = require('node:crypto')

/** @param remote(op, args) yaprak-veri işlevine istek  @param url bağlı proje adresi ya da null */
function createData({ read, write, remote, url, now = Date.now }) {
  const doc = () => ({ on: false, sirket: null, at: null, error: null, hash: null, counts: null, ...read() }), edit = p => write({ ...doc(), ...p })
  let running = Promise.resolve()
  // Aynı anda tek yazım yapılır, sonraki öncekini bekler
  const queue = fn => { const r = running.then(fn, fn); running = r.catch(() => {}); return r }
  return {
    info: () => { const d = doc(), u = url(); return { url: u, on: !!u && d.on, at: d.at, error: d.error, counts: d.counts, stored: !!u && !!d.at } },
    turn(on) { if (on && !url()) throw new Error('Önce Supabase projenizi bağlayın.'); edit({ on: !!on, error: null, hash: null }) },
    /** Değişen bir şey yoksa bağlanmaz */
    save: (veri, force) => queue(async () => {
      const d = doc(); if (!url() || !d.on) return false
      const hash = crypto.createHash('sha256').update(JSON.stringify(veri)).digest('hex')
      if (!force && hash === d.hash) return false
      try {
        let sirket = d.sirket ?? crypto.randomUUID(), r = await remote('yaz', { sirket, veri })
        // Eski bağlantı sunucuda duruyorsa o kopya kilitlidir; bu program kendi kopyasını açar
        if (!r.sahip) { sirket = crypto.randomUUID(); r = await remote('yaz', { sirket, veri }) }
        edit({ sirket, hash, counts: r.sayilar, at: new Date(now()).toISOString(), error: null }); return true
      } catch (e) { edit({ error: e.message }); throw e }
    }),
    remove: () => queue(async () => { const d = doc(); if (d.sirket) await remote('sil', { sirket: d.sirket }); write({}) }),
  }
}
module.exports = { createData }
