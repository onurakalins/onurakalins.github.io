import { loc, shortDate } from '../../engine/bicim'
import { useMemo, useState } from 'react'
import { ArrowRight, Trash2, Upload } from 'lucide-react'
import { S3_CATEGORIES, unitEmission } from '../../engine/calc'
import { fold } from '../../engine/importer'
import { applyPack, guessPackColumns, packFactors, packScore, packWrites, PACK_FIELDS, planPack, removePack, usedFactors, type PackCols, type PackField, type PackOptions, type PackRow } from '../../engine/pack'
import type { FactorPack, Scope } from '../../engine/types'
import { exportSheets, readWorkbook, type SheetData } from '../../excel'
import { go, nf, num, run, uid, update, useApp } from '../../store'
import { Button, Empty, Notes, Num, Panel, Select, Text } from '../kit'

const HEAD = ['Faktör kodu', 'Ad', 'Grup', 'Kapsam', 'Kapsam 3 kategorisi', 'Faktör değeri', 'Birim', 'Enerji içeriği, GJ/birim', 'Kaynak', 'Yıl']
const template = () => exportSheets('faktor-paketi-sablonu.xlsx', [{ name: 'Faktörler', head: HEAD, rows: [
  ['CEL-SCR', 'Örnek: sıcak haddelenmiş rulo sac', 'Satın alınan malzeme', 3, 1, 0, 't', '', 'Tedarikçi EPD belge no', new Date().getFullYear()],
  ['NAK-KRY', 'Örnek: kara yolu nakliye', 'Taşıma', 3, 4, 0, 't.km', '', 'Nakliyeci beyanı', new Date().getFullYear()]] }])

export function Packs() {
  const s = useApp(), [file, setFile] = useState<{ name: string; sheets: SheetData[] } | null>(null), [over, setOver] = useState(false)
  const used = useMemo(() => usedFactors(s), [s])
  const open = async (f?: File) => { if (f) setFile({ name: f.name, sheets: await readWorkbook(f) }) }
  const exp = (p: FactorPack) => exportSheets(`${fold(p.name).replace(/[^a-z0-9]+/g, '-') || 'faktor-paketi'}.xlsx`, [{ name: 'Faktörler', head: HEAD, rows: packFactors(s, p.id).map(f => { const u = unitEmission(f, s.company.gwp); return [f.code, f.name, f.group, f.scope, f.s3cat, u.co2e, f.unit, u.gj || '', f.source, f.year] }) }])
  if (file) return <PackImport key={file.name} file={file} onClose={() => setFile(null)} />
  return <>
    <label className={`drop ${s.packs.length ? 'slimdrop' : ''} ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); run(open(e.dataTransfer.files[0])) }}>
      <Upload size={28} aria-hidden /><strong>Faktör paketini buraya bırakın ya da seçin</strong><span>.xlsx ve .csv. DEFRA düz dosyası, EPD listesi ya da kendi tablonuz.</span>
      <input type="file" accept=".xlsx,.csv,.txt" onChange={e => { run(open(e.target.files?.[0])); e.target.value = '' }} /></label>
    <Panel title="Yüklü paketler" actions={<Button onClick={() => run(template())}>Örnek şablon indir</Button>}>
      {!s.packs.length ? <Empty title="Henüz paket yok">Paketi yükledikten sonra Eşleme sekmesinde malzeme ve ürünlerinize bağlayın.</Empty> :
        <table><thead><tr><th>Paket</th><th>Kaynak</th><th>Yıl</th><th className="r">Faktör</th><th className="r">Kullanılan</th><th /></tr></thead><tbody>{s.packs.map(p => { const list = packFactors(s, p.id), n = list.filter(f => used.has(f.id)).length; return <tr key={p.id}>
          <td><b>{p.name}</b><small>{[p.version, `${new Date(p.at).toLocaleDateString(loc(), { dateStyle: shortDate() })} tarihinde yüklendi`].filter(Boolean).join(', ')}</small></td><td>{p.source || <span className="muted">Faktörlerde yazılı</span>}</td><td>{p.year}</td><td className="r">{nf(list.length)}</td><td className="r">{nf(n)}</td>
          <td className="r"><div className="actions end"><Button icon={<ArrowRight size={15} />} onClick={() => go('faktor', `esleme:${p.id}`)}>Eşle</Button><Button onClick={() => run(exp(p))}>Excel'e aktar</Button>
            <Button kind="ghost" aria-label={`${p.name} paketini sil`} title={n ? 'Faktörü kullanılan paket silinemez' : undefined} disabled={!!n} icon={<Trash2 size={15} />} onClick={() => update(x => removePack(x, p.id), 'Paket silindi')} /></div></td></tr> })}</tbody></table>}
    </Panel></>
}

const yearIn = (t: string) => { const m = t.match(/20\d\d/); return m ? +m[0] : null }
const STATUS: Record<PackRow['status'], [string, string]> = { yeni: ['ok', 'Yeni'], guncel: ['ok', 'Güncellenecek'], ayni: ['ok', 'Aynı'], atla: ['tekrar', 'Atlanacak'], hata: ['hata', 'Hatalı'] }
const ORDER = ['hata', 'guncel', 'yeni', 'ayni', 'atla']

function PackImport({ file, onClose }: { file: { name: string; sheets: SheetData[] }; onClose: () => void }) {
  const s = useApp(), best = file.sheets.map((x, i) => [packScore(x.columns), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0][1]
  const [at, setAt] = useState(best), sheet = file.sheets[at], [cols, setCols] = useState<PackCols>(() => guessPackColumns(sheet.columns))
  const title = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), known = s.packs.find(p => p.file === file.name)
  const [target, setTarget] = useState(known?.id ?? ''), old = s.packs.find(p => p.id === target)
  const [meta, setMeta] = useState({ name: known?.name ?? title, source: known?.source ?? '', year: known?.year ?? yearIn(title) ?? yearIn(sheet.columns.join(' ')) ?? s.company.year, version: known?.version ?? '' })
  const [opt, setOpt] = useState<Pick<PackOptions, 'scope' | 's3cat' | 'mass'>>({ scope: 3, s3cat: 1, mass: 'kg' }), [off, setOff] = useState<Set<string>>(new Set())
  const pickTarget = (id: string) => { setTarget(id); const p = s.packs.find(x => x.id === id); setMeta(p ? { name: p.name, source: p.source, year: p.year, version: p.version } : { ...meta, name: title }) }
  const need = PACK_FIELDS.filter(f => f.required && !cols[f.key]), source = meta.source.trim()
  const plan = useMemo(() => need.length ? [] : planPack(sheet.rows, cols, { ...opt, source, year: meta.year }, target ? packFactors(s, target) : []), [sheet, cols, opt, source, meta.year, target, s.customFactors, need.length])
  const groups = useMemo(() => { const m = new Map<string, number>(); for (const p of plan) if (p.factor) m.set(p.group, (m.get(p.group) ?? 0) + 1); return [...m] }, [plan])
  const on = useMemo(() => new Set(groups.map(([g]) => g).filter(g => !off.has(g))), [groups, off]), shown = plan.filter(p => !p.factor || on.has(p.group)), n = packWrites(plan, on).length
  const c = (x: PackRow['status']) => shown.filter(p => p.status === x).length, why = (st: PackRow['status']) => [...shown.filter(p => p.status === st).reduce((a, p) => a.set(p.message!, [...(a.get(p.message!) ?? []), p.row]), new Map<string, number[]>())].slice(0, 6)
  const live = shown.filter(p => p.factor), loose = live.filter(p => p.loose).length, dry = live.filter(p => p.factor!.scope === 1 && !p.factor!.energy && /yakit|fuel|bioenergy|gaz|yanma/.test(fold(p.group)) && !/refrigerant|sogutucu|kacak/.test(fold(p.group))).length
  const usedOld = useMemo(() => { const u = usedFactors(s); return plan.filter(p => p.status === 'guncel' && on.has(p.group) && u.has(p.old!.id) && JSON.stringify(p.old!.basis) !== JSON.stringify(p.factor!.basis)).length }, [plan, on, s])
  const missing = [...need.map(f => f.label), ...(!meta.name.trim() ? ['Paket adı'] : []), ...(!source && !cols.source ? ['Kaynak'] : [])]
  const save = () => {
    const id = target || uid()
    update(x => applyPack(x, { id, name: meta.name.trim(), source, year: meta.year, version: meta.version.trim(), file: file.name, at: new Date().toISOString() }, plan, uid, on), `${nf(n)} faktör alındı`, { src: file.name })
    go('faktor', `esleme:${id}`)
  }
  const col = (k: PackField, v: string) => { const x = { ...cols }; if (v) x[k] = v; else delete x[k]; setCols(x) }
  return <>
    <Panel title="Paket bilgisi" sub={`${file.name}, ${nf(sheet.rows.length)} satır`} actions={<Button onClick={onClose}>Vazgeç</Button>}><div className="form four">
      {!!s.packs.length && <Select label="Nereye alınsın?" span={2} value={target} onChange={pickTarget} empty="Yeni paket" options={s.packs.map(p => ({ value: p.id, label: `Güncelle: ${p.name}` }))} hint={old ? 'Aynı kodlu faktör güncellenir ve geçmiş hesaplar da değişir. Yeni yıl için yeni paket açın.' : undefined} />}
      {file.sheets.length > 1 && <Select label="Sayfa" span={2} value={String(at)} onChange={v => { setAt(+v); setCols(guessPackColumns(file.sheets[+v].columns)); setOff(new Set()) }} options={file.sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${nf(x.rows.length)} satır)` }))} />}
      <Text label="Paket adı" span={2} value={meta.name} onChange={name => setMeta({ ...meta, name })} /><Text label="Kaynak" span={2} value={meta.source} onChange={x => setMeta({ ...meta, source: x })} placeholder="Yayımlayan kurum ve belge" hint="GRI raporuna yazılır" />
      <Num year label="Yıl" value={meta.year} onChange={v => setMeta({ ...meta, year: v ?? 0 })} /><Text label="Sürüm" value={meta.version} onChange={version => setMeta({ ...meta, version })} />
    </div></Panel>
    <Panel title="Sütunları eşleyin" sub="Tanınan sütunlar seçili geldi."><div className="maprows">{PACK_FIELDS.map(f => <div key={f.key} className={f.required && !cols[f.key] ? 'todo' : ''}><label htmlFor={`p-${f.key}`}>{f.label}{f.required && <abbr title="Zorunlu">*</abbr>}{f.hint && <small>{f.hint}</small>}</label>
      <select id={`p-${f.key}`} value={cols[f.key] ?? ''} onChange={e => col(f.key, e.target.value)}><option value="">Dosyada yok</option>{sheet.columns.map(o => <option key={o} value={o}>{o}</option>)}</select>
      {!cols[f.key] && f.key === 'scope' ? <select aria-label="Tüm satırların kapsamı" value={opt.scope} onChange={e => setOpt({ ...opt, scope: +e.target.value as Scope })}>{[1, 2, 3].map(x => <option key={x} value={x}>Hepsi Kapsam {x}</option>)}</select>
        : !cols[f.key] && f.key === 's3cat' ? <select aria-label="Tahmin edilemeyen satırların kategorisi" value={opt.s3cat} onChange={e => setOpt({ ...opt, s3cat: +e.target.value })}>{Object.entries(S3_CATEGORIES).map(([k, l]) => <option key={k} value={k}>Tahmin edilemezse {k}. {l}</option>)}</select>
        : f.key === 'value' ? <select aria-label="Değerin ölçüsü" value={opt.mass} onChange={e => setOpt({ ...opt, mass: e.target.value as 'kg' })}><option value="kg">kg CO₂e</option><option value="t">ton CO₂e</option><option value="g">gram CO₂e</option></select>
        : <span className="sample">{cols[f.key] && [...new Set(sheet.rows.slice(0, 200).map(r => String(r[cols[f.key]!] ?? '')).filter(Boolean))].slice(0, 3).join(', ')}</span>}</div>)}</div></Panel>
    {groups.length > 1 && <Panel title="Gruplar" sub={`${nf(on.size)} / ${nf(groups.length)} grup alınacak. İşinize yaramayanları çıkarın.`} actions={<><Button onClick={() => setOff(new Set())}>Hepsini seç</Button><Button onClick={() => setOff(new Set(groups.map(([g]) => g)))}>Hiçbirini seçme</Button></>}>
      <div className="groupsel">{groups.map(([g, k]) => <label key={g} className="check"><input type="checkbox" checked={!off.has(g)} onChange={e => { const x = new Set(off); if (e.target.checked) x.delete(g); else x.add(g); setOff(x) }} /><span>{g} <small>{nf(k)}</small></span></label>)}</div></Panel>}
    <Panel title="Önizleme" sub={missing.length ? `Eksik bilgi: ${missing.join(', ')}` : `${nf(c('yeni'))} yeni, ${nf(c('guncel'))} güncellenecek, ${nf(c('ayni'))} aynı, ${nf(c('atla'))} atlanacak, ${nf(c('hata'))} hatalı`}
      actions={<Button kind="primary" disabled={!!missing.length || !n} onClick={save}>{n ? `${nf(n)} faktörü al` : 'Al'}</Button>}>
      <Notes items={[...why('hata').map(([t, r]) => ({ level: 'hata' as const, text: `${t} (satır ${r.slice(0, 5).join(', ')}${r.length > 5 ? ` ve ${nf(r.length - 5)} satır daha` : ''})` })),
        ...(usedOld ? [{ level: 'uyari' as const, text: `Kullandığınız ${nf(usedOld)} faktörün değeri değişecek. Geçmiş dönemlerin toplamı da değişir.` }] : []),
        ...(loose ? [{ level: 'uyari' as const, text: `${nf(loose)} faktörün Kapsam 3 kategorisi bulunamadı, "${opt.s3cat}. ${S3_CATEGORIES[opt.s3cat]}" yazılacak.` }] : []),
        ...(dry ? [{ level: 'uyari' as const, text: `${nf(dry)} yakıt faktöründe enerji içeriği yok. Bu yakıtlar GRI enerji toplamına girmez.` }] : [])]} />
      {!!c('atla') && <p className="muted">Atlananlar: {why('atla').map(([t, r]) => `${t.toLocaleLowerCase('tr')} (${nf(r.length)})`).join(', ')}</p>}
      {!!shown.length && <table><thead><tr><th>Satır</th><th>Durum</th><th>Ad</th><th>Kapsam</th><th className="r">kg CO₂e</th><th>Birim</th></tr></thead><tbody>{[...shown].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.row - b.row).slice(0, 20).map(p => { const f = p.factor, v = f && unitEmission(f, s.company.gwp).co2e, o = p.old && unitEmission(p.old, s.company.gwp).co2e; return <tr key={p.row}><td>{p.row}</td><td><span className={`state ${STATUS[p.status][0]}`}>{STATUS[p.status][1]}</span></td><td>{p.name || 'Adsız'}<small>{p.message ?? p.group}</small></td><td>{f && `${f.scope}${f.s3cat ? `, kategori ${f.s3cat}` : ''}`}</td><td className="r">{v != null && (o != null && o !== v ? `${num(o)} → ${num(v)}` : num(v))}</td><td>{f?.unit}</td></tr> })}</tbody></table>}
      {shown.length > 20 && <p className="muted">ve {nf(shown.length - 20)} satır daha</p>}</Panel>
  </>
}
