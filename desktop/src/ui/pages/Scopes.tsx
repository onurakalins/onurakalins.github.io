import { Fragment, useId, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { sumRows, type Row } from '../../engine/calc'
import { byCategory, categoryOf, onSide, reasonKey, SCOPE_TITLE, SIDES, type CategorySum } from '../../engine/kapsam'
import { exact, go, nf, unitValue, useFactors } from '../../store'
import { Button, Panel, SCOPE_COLOR } from '../kit'

const SUB = { 1: 'Kendi tesisinizde ve araçlarınızda çıkan emisyon', 2: 'Elektriği, buharı ya da ısıyı üreten tesiste çıkan emisyon', 3: 'Tedarikçide, taşımada, atıkta ve ürünün müşterideki ömründe çıkan emisyon' } as const

/** Yılın kayıtları GHG Protokolü'nün sırasıyla. Kaydı olmayan kategori de durur: müşteri eksik kalan yeri görür. */
export function Scopes({ rows, onOpen, onAdd }: { rows: Row[]; onOpen: (category: string, factorId?: string) => void; onAdd: (factorId: string) => void }) {
  const factors = useFactors(), [open, setOpen] = useState<Set<string>>(new Set())
  const t = useMemo(() => sumRows(rows), [rows]), sums = useMemo(() => byCategory(rows), [rows])
  /** Kategorinin hazır faktörü: boş kategoride "Ekle" formu bununla açılır */
  const first = useMemo(() => { const m = new Map<string, string>(); for (const f of factors.values()) if (!f.supplier && !m.has(categoryOf(f))) m.set(categoryOf(f), f.id); return m }, [factors])
  const share = (kg: number) => { const v = t.total ? kg / t.total * 100 : 0; return !t.total ? '—' : v > 0 && v < .01 ? '<%0,01' : `%${nf(v, 2)}` }, toggle = (k: string) => setOpen(o => { const n = new Set(o); return n.delete(k) ? n : n.add(k) })
  const total = { 1: t.s1, 2: t.s2, 3: t.s3 }

  const line = (c: CategorySum) => { const k = c.category.key, on = open.has(k); return <Fragment key={k}>
    <tr className={c.count ? 'cat' : 'cat none'}><td>{c.count ? <button type="button" className="linkish fold" aria-expanded={on} onClick={() => toggle(k)}>{on ? <ChevronDown size={16} /> : <ChevronRight size={16} />}{c.category.name}</button> : <span className="fold">{c.category.name}</span>}<small>{c.category.hint}</small></td>
      <td className="r">{c.count ? <button type="button" className="linkish" aria-label={`${c.category.name}: ${nf(c.count)} kaydı aç`} onClick={() => onOpen(k)}>{nf(c.count)} kayıt</button> : 'Kayıt yok'}</td><td />{!!c.count && <td />}
      <td className="r" colSpan={c.count ? 1 : 2}>{c.count ? exact(c.kg / 1000) : first.has(k) ? <Button kind="ghost" icon={<Plus size={15} />} aria-label={`${c.category.name} için kayıt ekle`} onClick={() => onAdd(first.get(k)!)}>Ekle</Button> : <button type="button" className="linkish" onClick={() => go('faktor')}>Önce faktör ekleyin</button>}</td><td className="r">{c.count ? share(c.kg) : ''}</td></tr>
    {on && c.lines.map(l => <tr key={l.factor.id} className="src"><td><button type="button" className="linkish" onClick={() => onOpen(k, l.factor.id)}>{l.factor.name}</button></td><td className="r">{nf(l.count)} kayıt</td><td className="r">{exact(l.quantity)} {l.factor.unit}</td><td className="r">{unitValue(l.unitKg)} / {l.factor.unit}{Math.abs(l.share - 1) > 1e-6 && <small>kuruluş payı %{nf(l.share * 100, 2)}</small>}</td><td className="r">{exact(l.kg / 1000)}</td><td className="r">{share(l.kg)}</td></tr>)}
  </Fragment> }
  const table = (list: CategorySum[], label: string) => <><table className="scopes" aria-label={label}><colgroup><col /><col style={{ width: 80 }} /><col style={{ width: 168 }} /><col style={{ width: 146 }} /><col style={{ width: 96 }} /><col style={{ width: 124 }} /></colgroup>
    <thead><tr><th>Kategori</th><th className="r">Kayıt</th><th className="r">Miktar</th><th className="r">Birim değer, kg CO₂e</th><th className="r">t CO₂e</th><th className="r">Toplamdaki pay</th></tr></thead><tbody>{list.map(line)}</tbody></table>
    {list.some(c => c.count && open.has(c.category.key)) && <p className="muted formula">t CO₂e = miktar × birim değer ÷ 1.000{list.some(c => open.has(c.category.key) && c.lines.some(l => Math.abs(l.share - 1) > 1e-6)) ? ' × kuruluş payı' : ''}</p>}</>
  const sum = (list: CategorySum[]) => exact(list.reduce((a, c) => a + c.kg, 0) / 1000)

  return <>{([1, 2, 3] as const).map(k => { const list = sums.filter(c => c.category.scope === k); return <Panel key={k} title={<span className="tag"><i style={{ background: SCOPE_COLOR[k] }} />{`Kapsam ${k}: ${SCOPE_TITLE[k]}`}</span>} sub={SUB[k]} actions={<p className="scopesum"><b>{exact(total[k] / 1000)}</b> t CO₂e<small>toplam içindeki payı {share(total[k])}</small></p>}>
    {k === 2 && <Methods rows={rows} />}
    {k === 3 ? SIDES.map(side => { const part = list.filter(c => onSide(c, side)); return <Fragment key={side}><h3 className="side">{side}<span>{side === 'Yukarı akış' ? 'Size gelene kadar' : 'Sizden çıktıktan sonra'}, {sum(part)} t CO₂e</span></h3>{table(part, `Kapsam 3 ${side}`)}</Fragment> }) : table(list, `Kapsam ${k}`)}
  </Panel> })}</>
}

/** Kapsam 2'nin iki yöntemi yan yana. report: okuyana ne yapacağı değil, neyin bulunmadığı yazılır */
export function Methods({ rows, report }: { rows: Row[]; report?: boolean }) {
  const list = rows.filter(r => r.scope === 2), n = list.filter(r => r.activity.marketFactor != null).length, sum = (k: 'kg' | 'marketKg') => exact(list.reduce((a, r) => a + r[k], 0) / 1000)
  const effect = 'Yenilenebilir enerji alımını rapora yansıtır', same = 'Sözleşme faktörü bulunan kayıt yok, bu yüzden sonuç konum bazlıyla aynı'
  return <table className="methods"><thead><tr><th>Yöntem</th><th>Hangi faktör kullanılır</th><th>Ne zaman fark yaratır</th><th className="r">t CO₂e</th></tr></thead><tbody>
    <tr><td><b>Konum bazlı</b><small>location-based</small></td><td>Elektriğin tüketildiği şebekenin ortalama faktörü</td><td>Şebekenin karbon yoğunluğunu yansıtır, tedarikçi seçiminden etkilenmez</td><td className="r">{sum('kg')}</td></tr>
    <tr><td><b>Piyasa bazlı</b><small>market-based</small></td><td>Sözleşmeye bağlı faktör: YEK-G, I-REC, ikili anlaşma, tedarikçiye özel faktör</td><td>{!list.length ? effect : n ? `${effect}. ${nf(list.length)} kaydın ${nf(n)} tanesinde sözleşme faktörü var` : report ? same : `${same}. Elektrik kaydını açıp "Piyasa bazlı faktör" alanını doldurun`}</td><td className="r">{sum('marketKg')}</td></tr></tbody></table>
}

export const REASONS = ['Bu faaliyet kuruluşumuzda yok', 'Toplama etkisi önemsiz düzeyde', 'Veri henüz toplanamadı, sonraki raporda eklenecek', 'Tedarikçi ya da müşteriden veri alınamadı']
/** Rapordaki açık tablo: kategori, altında kaynakları; kaydı yoksa gerekçesi. Pay, kapsamın kendi toplamı içindedir */
export function ScopeReport({ list, total, label, notes, setNote }: { list: CategorySum[]; total: number; label: string; notes: Record<string, string>; setNote: (key: string, text: string) => void }) {
  const share = (kg: number) => total ? `%${nf(kg / total * 100, 2)}` : '—'
  const id = useId(), reason = (c: CategorySum) => { const k = reasonKey(c.category.key); return <tr className="cat none"><td colSpan={2}><div><span>{c.category.name}</span><input className="noprint" list={id} aria-label={`${c.category.name} gerekçesi`} placeholder="Neden dışarıda? Yazın ya da listeden seçin" value={notes[k] ?? ''} onChange={e => setNote(k, e.target.value)} /></div>{notes[k]?.trim() && <small className="onlyprint">Gerekçe: {notes[k].trim()}</small>}</td><td className="r">Kayıt yok</td><td /></tr> }
  return <>{list.some(c => !c.count) && <datalist id={id}>{REASONS.map(x => <option key={x} value={x} />)}</datalist>}<table className="scoperep" aria-label={label}><thead><tr><th>Kategori ve kaynak</th><th className="r">Miktar</th><th className="r">t CO₂e</th><th className="r">Kapsam içindeki pay</th></tr></thead><tbody>{list.map(c => <Fragment key={c.category.key}>
    {c.count ? <tr className="cat"><td>{c.category.name}</td><td /><td className="r">{exact(c.kg / 1000)}</td><td className="r">{share(c.kg)}</td></tr> : reason(c)}
    {c.lines.map(l => <tr key={l.factor.id} className="src"><td>{l.factor.name}</td><td className="r">{exact(l.quantity)} {l.factor.unit}</td><td className="r">{exact(l.kg / 1000)}</td><td className="r">{share(l.kg)}</td></tr>)}</Fragment>)}</tbody></table></>
}
