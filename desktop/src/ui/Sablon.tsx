import { Fragment } from 'react'
import { Download } from 'lucide-react'
import { buildTemplate, sheetAbout, sheetTitle, TEMPLATE_GROUPS, type SheetKind } from '../engine/sablon'
import { saveTemplate } from '../excel'
import { factorMap, getState, run } from '../store'
import { Button, Panel, Select } from './kit'

export const downloadTemplate = (kind: SheetKind) => { const s = getState(); run(saveTemplate(buildTemplate(s, factorMap(s).values(), kind))) }

/** Yüklenen dosyanın türü yanlış anlaşıldıysa buradan değiştirilir */
export const KindSelect = ({ value, onChange }: { value: SheetKind; onChange: (k: SheetKind) => void }) =>
  <Select label="Dosyada ne var?" value={value} onChange={v => onChange(v as SheetKind)} options={TEMPLATE_GROUPS.flatMap(g => g.kinds.map(k => ({ value: k, label: sheetTitle(k), group: g.title })))} />

export const TemplateList = () => <Panel title="Excel şablonları" sub="Her veri için ayrı dosya var. Yukarıdan aşağıya doldurun: alttaki listeler üsttekilerin kodlarını kullanır. Kendi listeniz varsa şablon gerekmez, olduğu gibi yükleyin.">
  <table className="sablon"><thead><tr><th>Veri</th><th>İçinde ne var</th><th /></tr></thead><tbody>{TEMPLATE_GROUPS.map(g => <Fragment key={g.title}>
    <tr className="grp"><th colSpan={3} scope="colgroup">{g.title}<small>{g.note}</small></th></tr>
    {g.kinds.map(k => <tr key={k}><td><b>{sheetTitle(k)}</b></td><td>{sheetAbout(k)}</td><td className="r"><Button kind="ghost" icon={<Download size={15} />} aria-label={`${sheetTitle(k)} şablonunu indir`} onClick={() => downloadTemplate(k)}>Şablonu indir</Button></td></tr>)}</Fragment>)}</tbody></table></Panel>
