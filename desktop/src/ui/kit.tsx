import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, CircleX, Info, X } from 'lucide-react'
import type { TableName } from '../engine/veritabani'
import { Refresh } from './Refresh'

export function Button({ kind = 'plain', icon, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'plain' | 'ghost' | 'danger'; icon?: ReactNode }) {
  return <button type="button" {...p} className={`btn ${kind} ${children ? '' : 'only'} ${p.className ?? ''}`}>{icon}{children}</button>
}
/** db: ekrandaki verinin Supabase tabloları. Verilirse başlıkta Yenile düğmesi çıkar; also yenilemeden sonra çalışır. */
export function Page({ title, sub, actions, children, wide, db, also }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean; db?: TableName[]; also?: () => unknown }) {
  return <div className={`page ${wide ? 'wide' : ''}`}>
    <header className="page-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{(actions || db) && <div className="actions">{db && <Refresh tables={db} also={also} />}{actions}</div>}</header>
    {children}
  </div>
}
export function Panel({ title, sub, actions, children, className = '' }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>
    {(title || actions) && <header><div>{title && <h2>{title}</h2>}{sub && <p>{sub}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>}
    {children}
  </section>
}
const STEP = 300
/** Uzun listenin tamamı kendi içinde kayan tabloda; çok büyük dosyada satırlar bölüm bölüm açılır. */
export function LongTable<T>({ label, head, rows, row }: { label: string; head: ReactNode; rows: T[]; row: (x: T, i: number) => ReactNode }) {
  const [n, setN] = useState(STEP), nf = (v: number) => v.toLocaleString('tr-TR')
  return <><div className="scroll long" tabIndex={0} role="region" aria-label={label}><table><thead><tr>{head}</tr></thead><tbody>{rows.slice(0, n).map(row)}</tbody></table></div>
    <p className="muted rowcount">{rows.length > n ? <>{`${nf(rows.length)} satırdan ilk ${nf(n)} satır listede. `}<button type="button" className="linkish" onClick={() => setN(n + STEP)}>{`Sonraki ${nf(Math.min(STEP, rows.length - n))} satırı göster`}</button></> : `${nf(rows.length)} satırın tamamı listede.`}</p></>
}
export function Field({ label, hint, children, span }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; span?: number }) {
  const id = useId()
  return <div className="field" style={span ? { gridColumn: `span ${span}` } : undefined}><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>
}
export function Text({ label, value, onChange, hint, span, type = 'text', placeholder, disabled }: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; span?: number; type?: string; placeholder?: string; disabled?: boolean }) {
  return <Field label={label} hint={hint} span={span}>{id => <input id={id} type={type} value={value} placeholder={placeholder} disabled={disabled} onChange={e => onChange(e.target.value)} />}</Field>
}
/** Türkçe sayı girişi: virgül ondalık, nokta binlik. Yazarken metni korur. */
export function NumInput({ id, value, onChange, nullable, unit, year, ...rest }: { year?: boolean; id?: string; value: number | null | undefined; onChange: (v: number | null) => void; nullable?: boolean; unit?: string; placeholder?: string; 'aria-label'?: string; disabled?: boolean }) {
  const show = (v: number | null | undefined) => v == null ? '' : v.toLocaleString('tr-TR', { maximumFractionDigits: 8, useGrouping: !year })
  const [text, setText] = useState(show(value))
  const focus = useRef(false)
  useEffect(() => { if (!focus.current) setText(show(value)) }, [value])
  const parse = (s: string) => { const t = s.trim(); return t === '' ? null : Number(t.replace(/\./g, '').replace(',', '.')) }
  const bad = text.trim() !== '' && !Number.isFinite(parse(text))
  return <span className={`num ${bad ? 'bad' : ''}`}>
    <input id={id} inputMode="decimal" value={text} aria-invalid={bad} {...rest}
      onFocus={() => { focus.current = true }}
      onBlur={() => { focus.current = false; if (!bad) setText(show(value)) }}
      onChange={e => { setText(e.target.value); const n = parse(e.target.value); if (n == null) onChange(nullable ? null : 0); else if (Number.isFinite(n)) onChange(n) }} />
    {unit && <i>{unit}</i>}
  </span>
}
export function Num({ label, hint, span, ...p }: { label: string; hint?: ReactNode; span?: number } & Omit<Parameters<typeof NumInput>[0], 'id'>) {
  return <Field label={label} hint={hint} span={span}>{id => <NumInput id={id} {...p} />}</Field>
}
export interface Opt { value: string; label: string; group?: string }
export function Options({ options }: { options: Opt[] }) {
  const groups = [...new Set(options.map(o => o.group))]
  return <>{groups.map(g => {
    const list = options.filter(o => o.group === g).map(o => <option key={o.value} value={o.value}>{o.label}</option>)
    return g ? <optgroup key={g} label={g}>{list}</optgroup> : list
  })}</>
}
export function Select({ label, value, onChange, options, hint, span, empty }: { label: string; value: string; onChange: (v: string) => void; options: Opt[]; hint?: ReactNode; span?: number; empty?: string }) {
  return <Field label={label} hint={hint} span={span}>{id => <select id={id} value={value} onChange={e => onChange(e.target.value)}>{empty !== undefined && <option value="">{empty}</option>}<Options options={options} /></select>}</Field>
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  const name = useId()
  return <div className="seg" role="radiogroup" aria-label={label}>{options.map(o =>
    <label key={o.value} className={o.value === value ? 'on' : ''}><input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />{o.label}</label>)}</div>
}
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); onClose() }} aria-label={title}>
    <header><h2>{title}</h2><Button kind="ghost" aria-label="Kapat" icon={<X size={18} />} onClick={onClose} /></header>
    <div className="body">{children}</div>
    {footer && <footer>{footer}</footer>}
  </dialog>
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>
}
export function Notes({ items }: { items: { level: 'hata' | 'uyari' | 'bilgi'; text: string; onClick?: () => void }[] }) {
  if (!items.length) return null
  return <ul className="notes">{items.map((i, k) => <li key={k} className={i.level}>
    {i.level === 'hata' ? <CircleX size={16} aria-label="Hata" /> : i.level === 'bilgi' ? <Info size={16} aria-label="Bilgi" /> : <AlertTriangle size={16} aria-label="Uyarı" />}
    {i.onClick ? <button type="button" onClick={i.onClick}>{i.text}</button> : <span>{i.text}</span>}
  </li>)}</ul>
}
export const SCOPE_COLOR = { 1: 'var(--s1)', 2: 'var(--s2)', 3: 'var(--s3)' } as const
export const ScopeTag = ({ scope, children }: { scope: 1 | 2 | 3; children?: ReactNode }) => <span className="tag"><i style={{ background: SCOPE_COLOR[scope] }} />{children ?? `Kapsam ${scope}`}</span>
export const VERIF: Record<string, { label: string; tip: string }> = {
  standart: { label: 'Standart', tip: 'IPCC kılavuzundan ya da resmi kurum belgesinden' },
  veritabani: { label: 'Veri tabanı', tip: 'Yayımlanmış faktör veri tabanından alındı' },
  ikincil: { label: 'Doğrulanmalı', tip: 'İkincil kaynaktan alındı ya da türetildi. Raporlamadan önce resmi belgeyle karşılaştırın.' },
  paket: { label: 'Paket', tip: 'Yüklediğiniz faktör paketinden geldi' },
  tedarikci: { label: 'Tedarikçi verisi', tip: 'Tedarikçinin belgesinden ya da üretim verisinden' },
  kullanici: { label: 'Sizin değeriniz', tip: 'Kuruluşunuzca girildi' },
}
/** Kaynak adı yılı zaten içeriyorsa tekrarlamaz */
export const sourceLabel = (f: { source: string; year: number }) => !f.year || f.source.includes(String(f.year)) ? f.source : `${f.source}, ${f.year}`
