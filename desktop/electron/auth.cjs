// Hesapların bu bilgisayardaki dosyada durduğu hali
const fs = require('node:fs')
const { createCore } = require('./auth-core.cjs')

/** @param file kullanıcı dosyasının yolunu veren işlev  @param write(yol, metin) yarım kalmayan yazma */
function createAuth({ file: where, write, now, mail }) {
  function read() {
    const file = where()
    let found = false
    for (const p of [file, `${file}.yedek`]) {
      if (!fs.existsSync(p)) continue
      found = true
      try { const d = JSON.parse(fs.readFileSync(p, 'utf8')); if (Array.isArray(d.users) && d.users.length) return d } catch { /* yedeği dene */ }
    }
    // Bozuk dosya "ilk kurulum" sayılırsa herkes yönetici olabilirdi
    if (found) throw new Error('Kullanıcı dosyası okunamadı. Dosya bozulmuş olabilir.')
    return null
  }
  const store = d => { const file = where(), t = JSON.stringify(d, null, 1); write(file, t); write(`${file}.yedek`, t) }
  // Kodlar ve oturum yalnızca bellekte durur; program kapanınca geçersiz olur
  return { ...createCore({ read, store, now, mail }), exportAll: read }
}
module.exports = { createAuth }
