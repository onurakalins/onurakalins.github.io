// Programdaki hesap kurallarını Supabase işlevinin beklediği ES modülüne, posta şablonlarını HTML dosyalarına çevirir: npm run supabase
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { templates } from './sablonlar.mjs'

const here = new URL('./', import.meta.url), NOTE = '// Bu dosya supabase/olustur.mjs ile üretilir, elle değiştirmeyin.\n'
const convert = text => NOTE + "import { Buffer } from 'node:buffer'\n" + text.replace(/\r/g, '')
  .replace(/^const (\w+) = require\('([^']+)'\)$/gm, "import $1 from '$2'")
  .replace(/^module\.exports = /m, 'export ')
// Giriş, oturum ve kodlar sunucuda Supabase Auth'un işidir; bilgisayardaki hesap dosyasını yöneten bölüm işleve gitmez
const shared = text => text.replace(/\r/g, '').replace(/^\/\*\*\n \* @param read\/store[\s\S]*?\n}\n(?=\/\*\*)/m, '').replace(/^const CODE_LIFE.*\n/m, '').replace(', FREE_TRIES = 5', '').replace('{ createCore, ', '{ ')
export const outputs = [[new URL('functions/yaprak-hesap/hesap.js', here), convert(shared(readFileSync(new URL('../electron/auth-core.cjs', here), 'utf8')))],
  ...templates.map(t => [new URL(`sablonlar/${t.file}`, here), t.html])]
if (process.argv[1]?.endsWith('olustur.mjs')) { mkdirSync(new URL('sablonlar/', here), { recursive: true }); for (const [to, text] of outputs) writeFileSync(to, text) }
