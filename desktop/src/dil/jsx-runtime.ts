import * as R from 'react/jsx-runtime'
import { isValidElement, type ReactNode } from 'react'
import { lang } from '.'
import { en, mark } from './cevir'

/** React'in öğe üreticisi; ekran dili İngilizceyse metinler öğe oluşurken çevrilir. vite.config.ts ve tsconfig.json bu dosyayı gösterir. */
export type { JSX } from 'react/jsx-runtime'
export const Fragment = R.Fragment

const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'label', 'aria-description'] as const
const plain = (c: unknown): c is string | number => typeof c === 'string' || typeof c === 'number'
const quiet = (c: unknown) => c == null || typeof c === 'boolean'

/** Yan yana duran metin, sayı ve öğeler tek cümle sayılır: "{} kayıt <0>" */
function children(list: unknown[]): unknown {
  const flat = list.flatMap(c => Array.isArray(c) && c.every(x => plain(x) || quiet(x)) ? c : [c])
  if (!flat.some(c => typeof c === 'string' && /[\p{L}%]/u.test(c))) return list
  const nodes: unknown[] = []
  const text = flat.map(c => quiet(c) ? '' : plain(c) ? String(c) : mark(nodes.push(c) - 1)).join(''), out = en(text)
  if (out === text) return list
  if (!nodes.length) return out
  return out.split(/(\uE000\d+\uE001)/).filter(Boolean).map(x => x[0] === '\uE000' ? nodes[+x.slice(1, -1)] : x)
}
function props(type: unknown, p: Record<string, unknown>) {
  if (lang() !== 'en' || !p) return p
  let out = p
  const c = p.children
  if (typeof c === 'string') { const t = en(c); if (t !== c) out = { ...out, children: t } }
  else if (Array.isArray(c) && (c as ReactNode[]).some(x => typeof x === 'string' || Array.isArray(x))) { const t = children(c); if (t !== c) out = { ...out, children: t } }
  // Simge gibi hazır öğeler de (nesne türünde) özniteliği doğrudan sayfaya yazar
  if (typeof type === 'string' || typeof type === 'object') for (const a of ATTRS) { const v = p[a]; if (typeof v === 'string') { const t = a === 'placeholder' && v === 'Ara' ? 'Search' : en(v); if (t !== v) out = { ...out, [a]: t } } }
  return out
}
type Make = typeof R.jsx
const wrap = (type: unknown, p: Record<string, unknown>, key?: string) => {
  const q = props(type, p), many = Array.isArray(q?.children) && !(q.children as unknown[]).some(x => isValidElement(x) && x.key != null)
  return (many ? R.jsxs : R.jsx)(type as Parameters<Make>[0], q, key)
}
export const jsx = wrap as unknown as Make
export const jsxs = wrap as unknown as Make
