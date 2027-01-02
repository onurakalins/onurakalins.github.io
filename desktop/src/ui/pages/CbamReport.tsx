/** @jsxImportSource react */
// Raporun kendi dil seçimi var, ekran çevirisinden geçmez
import type { CbamResult, Lang } from '../../engine/cbam'
import { installationRows, precursorRows, routeName, sectorName, TEXT } from '../../engine/cbamText'
import { useApp } from '../../store'
import { Notes } from '../kit'

export function CbamReport({ res, lang }: { res: CbamResult[]; lang: Lang }) {
  const s = useApp(), t = TEXT[lang], year = s.company.year, loc = lang === 'en' ? 'en-GB' : 'tr-TR'
  const n = (v: number, d = 0) => (v || 0).toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d })
  const see = (v: number) => n(v, 3)
  const share = (v: number) => lang === 'en' ? `${n(v * 100, 1)}%` : `%${n(v * 100, 1)}`
  const pre = precursorRows(res, lang)
  return <article className="report" lang={lang}>
    <header className="cover small"><p>{s.company.name}</p><h1>{t.title}</h1><p>{t.period}: 01.01.{year} – 31.12.{year}</p></header>
    {s.demo && <p className="demoNote">{t.demo}</p>}
    <section><h2>{t.h[0]}</h2><table className="kvt"><tbody>{installationRows(s, lang).map(([k, v]) => <tr key={k}><th>{k}</th><td className={v ? '' : 'miss'}>{v || t.none}</td></tr>)}</tbody></table></section>
    <section><h2>{t.h[1]}</h2><p>{t.unit}</p><table><thead><tr><th>{t.good}</th><th>{t.cn}</th><th className="r">{t.ownD}</th><th className="r">{t.preD}</th><th className="r">{t.totD}</th><th className="r">{t.totI}</th><th className="r">{t.rel}</th></tr></thead><tbody>{res.map(r => <tr key={r.good.id}><td>{r.productName}</td><td className="nowrap">{r.good.cn}</td><td className="r">{see(r.ownDirect)}</td><td className="r">{see(r.preDirect)}</td><td className="r">{see(r.seeDirect)}</td><td className="r">{see(r.seeIndirect)}</td><td className="r"><b>{see(r.seeRelevant)}</b></td></tr>)}</tbody></table></section>
    <section><h2>{t.h[2]}</h2><table><thead><tr><th>{t.good}</th><th>{t.sector}</th><th>{t.route}</th><th className="r">{t.prod}</th><th className="r">{t.exp}</th><th className="r">{t.tot}</th><th className="r">{t.def}</th><th className="r">{t.price}</th></tr></thead><tbody>{res.map(r => <tr key={r.good.id}><td>{r.productName}</td><td>{sectorName(r, lang)}</td><td>{routeName(r, lang) || '—'}</td><td className="r">{n(r.productionT)}</td><td className="r">{n(r.good.exportedT)}</td><td className="r">{n(r.totalT)}</td><td className="r">{share(r.defaultShare)}</td><td className="r">{n(r.good.carbonPricePaid)}</td></tr>)}</tbody></table></section>
    <section><h2>{t.h[3]}</h2>{pre.length ? <table><thead><tr><th>{t.good}</th><th>{t.pre}</th><th>{t.cn}</th><th>{t.origin}</th><th>{t.from}</th><th className="r">{t.ratio}</th><th className="r">{t.dir}</th><th className="r">{t.ind}</th><th>{t.basis}</th></tr></thead><tbody>{pre.map(p => <tr key={p.id}><td>{p.good}</td><td>{p.label}</td><td className="nowrap">{p.cn}</td><td>{p.country}</td><td>{p.installation || '—'}</td><td className="r">{see(p.ratio)}</td><td className="r">{see(p.seeDirect)}</td><td className="r">{see(p.seeIndirect)}</td><td>{p.basisText}</td></tr>)}</tbody></table> : <p>{t.noPre}</p>}</section>
    <section><h2>{t.h[4]}</h2><ul>{[...t.method, t.grid(s.cbam.gridFactor == null ? null : n(s.cbam.gridFactor, 1))].map(x => <li key={x}>{x}</li>)}</ul><p className="fine">{t.note}</p></section>
    {res.some(r => r.warnings.length) && <section className="keep"><h3>{t.open}</h3><Notes items={res.flatMap(r => r.warnings.map(w => ({ level: 'uyari' as const, text: `${r.productName}: ${w}` })))} /></section>}
  </article>
}
