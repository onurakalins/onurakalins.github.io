import { Fragment, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { sumRows, type Row } from '../../engine/calc'
import { byCategory, categoryOf, type CategorySum } from '../../engine/kapsam'
import { exact, go, nf, useFactors } from '../../store'
import { Button, Panel, SCOPE_COLOR } from '../kit'

const TITLE = { 1: 'Kapsam 1: Doğrudan emisyonlar', 2: 'Kapsam 2: Satın alınan enerjiden dolaylı emisyonlar', 3: 'Kapsam 3: Değer zincirindeki diğer dolaylı emisyonlar' } as const
const SUB = { 1: 'Kendi tesisinizde ve araçlarınızda çıkan emisyon', 2: 'Elektriği, buharı ya da ısıyı üreten tesiste çıkan emisyon', 3: 'Tedarikçide, taşımada, atıkta ve ürünün müşterideki ömründe çıkan emisyon' } as const

/** Yılın kayıtları GHG Protokolü'nün sırasıyla. Kaydı olmayan kategori de durur: müşteri eksik kalan yeri görür. */
export function Scopes({ rows, onOpen, onAdd }: { rows: Row[]; onOpen: (category: string, factorId?: string) => void; onAdd: (factorId: string) => void }) {
  const factors = useFactors(), [open, setOpen] = useState<Set<string>>(new Set())
  const t = useMemo(() => sumRows(rows), [rows]), sums = useMemo(() => byCategory(rows), [rows])
  /** Kategorinin hazır faktörü: boş kategoride "Ekle" formu bununla açılır */
  const first = useMemo(() => { const m = new Map<string, string>(); for (const f of factors.values()) if (!f.supplier && !m.has(categoryOf(f))) m.set(categoryOf(f), f.id); return m }, [factors])
  const share = (kg: number) => { const v = t.total ? kg / t.total * 100 : 0; return !t.total ? '—' : v > 0 && v < .01 ? '<%0,01' : `%${nf(v, 2)}` }, toggle = (k: string) => setOpen(o => { const n = new Set(o); return n.delete(k) ? n : n.add(k) })
  const total = { 1: t.s1, 2: t.s2, 3: t.s3 }, contracted = rows.filter(r => r.scope === 2 && r.activity.marketFactor != null).length, s2 = rows.filter(r => r.scope === 2).length

  const line = (c: CategorySum) => { const k = c.category.key, on = open.has(k); return <Fragment key={k}>
    <tr className={c.count ? 'cat' : 'cat none'}><td>{c.count ? <button type="button" className="linkish fold" aria-expanded={on} onClick={() => toggle(k)}>{on ? <ChevronDown size={16} /> : <ChevronRight size={16} />}{c.category.name}</button> : <span className="fold">{c.category.name}</span>}<small>{c.category.hint}</small></td>
      <td className="r">{c.count ? <button type="button" className="linkish" aria-label={`${c.category.name}: ${nf(c.count)} kaydı aç`} onClick={() => onOpen(k)}>{nf(c.count)} kayıt</button> : 'Kayıt yok'}</td><td />
      <td className="r">{c.count ? exact(c.kg / 1000) : first.has(k) ? <Button kind="ghost" icon={<Plus size={15} />} aria-label={`${c.category.name} için kayıt ekle`} onClick={() => onAdd(first.get(k)!)}>Ekle</Button> : <button type="button" className="linkish" onClick={() => go('faktor')}>Önce faktör ekleyin</button>}</td><td className="r">{c.count ? share(c.kg) : ''}</td></tr>
    {on && c.lines.map(l => <tr key={l.factor.id} className="src"><td><button type="button" className="linkish" onClick={() => onOpen(k, l.factor.id)}>{l.factor.name}</button></td><td className="r">{nf(l.count)} kayıt</td><td className="r">{exact(l.quantity)} {l.factor.unit}</td><td className="r">{exact(l.kg / 1000)}</td><td className="r">{share(l.kg)}</td></tr>)}
  </Fragment> }
  const table = (list: CategorySum[], label: string) => <table className="scopes" aria-label={label}><colgroup><col /><col style={{ width: 110 }} /><col style={{ width: 170 }} /><col style={{ width: 150 }} /><col style={{ width: 90 }} /></colgroup>
    <thead><tr><th>Kategori</th><th className="r">Kayıt</th><th className="r">Miktar</th><th className="r">t CO₂e</th><th className="r">Pay</th></tr></thead><tbody>{list.map(line)}</tbody></table>
  const sum = (list: CategorySum[]) => exact(list.reduce((a, c) => a + c.kg, 0) / 1000)

  return <>{([1, 2, 3] as const).map(k => { const list = sums.filter(c => c.category.scope === k); return <Panel key={k} title={<span className="tag"><i style={{ background: SCOPE_COLOR[k] }} />{TITLE[k]}</span>} sub={SUB[k]} actions={<p className="scopesum"><b>{exact(total[k] / 1000)}</b> t CO₂e<small>toplam içindeki payı {share(total[k])}</small></p>}>
    {k === 2 && <table className="methods"><thead><tr><th>Yöntem</th><th>Hangi faktör kullanılır</th><th>Ne zaman fark yaratır</th><th className="r">t CO₂e</th></tr></thead><tbody>
      <tr><td><b>Konum bazlı</b><small>location-based</small></td><td>Elektriğin tüketildiği şebekenin ortalama faktörü</td><td>Şebekenin karbon yoğunluğunu yansıtır, tedarikçi seçiminizden etkilenmez</td><td className="r">{exact(t.s2 / 1000)}</td></tr>
      <tr><td><b>Piyasa bazlı</b><small>market-based</small></td><td>Sözleşmeye bağlı faktör: YEK-G, I-REC, ikili anlaşma, tedarikçiye özel faktör</td><td>{!s2 ? 'Yenilenebilir enerji alımınızı rapora yansıtır' : contracted ? `Yenilenebilir enerji alımınızı rapora yansıtır. ${nf(s2)} kaydın ${nf(contracted)} tanesinde sözleşme faktörü var` : 'Hiçbir kayıtta sözleşme faktörü yok, bu yüzden sonuç konum bazlıyla aynı. Elektrik kaydını açıp "Piyasa bazlı faktör" alanını doldurun'}</td><td className="r">{exact(t.s2m / 1000)}</td></tr></tbody></table>}
    {k === 3 ? (['Yukarı akış', 'Aşağı akış'] as const).map(side => { const part = list.filter(c => c.category.side === side || !c.category.side && side === 'Aşağı akış'); return <Fragment key={side}><h3 className="side">{side}<span>{side === 'Yukarı akış' ? 'Size gelene kadar' : 'Sizden çıktıktan sonra'}, {sum(part)} t CO₂e</span></h3>{table(part, `Kapsam 3 ${side}`)}</Fragment> }) : table(list, `Kapsam ${k}`)}
  </Panel> })}</>
}
