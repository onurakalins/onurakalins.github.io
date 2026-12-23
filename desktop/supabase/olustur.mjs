// Programdaki hesap ve posta kurallarını Supabase işlevinin beklediği ES modülüne çevirir: npm run supabase
import { readFileSync, writeFileSync } from 'node:fs'

const here = new URL('./', import.meta.url), NOTE = '// Bu dosya supabase/olustur.mjs ile üretilir, elle değiştirmeyin.\n'
const convert = text => NOTE + "import { Buffer } from 'node:buffer'\n" + text.replace(/\r/g, '')
  .replace(/^const (\{[^}]+\}) = require\('\.\/mail\.cjs'\)$/m, "import $1 from './posta.js'")
  .replace(/^const (\w+) = require\('([^']+)'\)$/gm, "import $1 from '$2'")
  .replace(/^module\.exports = /m, 'export ')
export const outputs = [['../electron/auth-core.cjs', 'hesap.js'], ['../electron/mail.cjs', 'posta.js']]
  .map(([from, to]) => [new URL(`functions/yaprak-hesap/${to}`, here), convert(readFileSync(new URL(from, here), 'utf8'))])
if (process.argv[1]?.endsWith('olustur.mjs')) for (const [to, text] of outputs) writeFileSync(to, text)
