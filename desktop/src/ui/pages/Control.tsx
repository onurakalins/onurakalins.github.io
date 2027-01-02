import { loc } from '../../engine/bicim'
import { useEffect, useMemo, useState } from 'react'
import { Check, LockKeyhole, Minus } from 'lucide-react'
import { computeRows, sumRows } from '../../engine/calc'
import { accept, checkData, coverage, digest, lastMonth, lockDiff, lockOf, makeLock, withLock, type Finding, type Lock } from '../../engine/guven'
import { currentPeriod } from '../../engine/sync'
import { exact, getAuth, go, monthName, nf, rate, readOnly, run, toast, update, useApp, useFactors, useStore } from '../../store'
import { Button, LongTable, Modal, Page, Panel, ScopeTag, Text } from '../kit'
import { uncertaintyText } from './Gri'

const LEVEL = { hata: ['hata', 'Düzeltin'], uyari: ['tekrar', 'Bakın'], bilgi: ['', 'Açıklayın'] } as const
const stamp = (t: string) => new Date(t).toLocaleString(loc(), { dateStyle: 'long', timeStyle: 'short' })

/** Onaylı yılın bugünkü hâli: özet yeniden hesaplanır, onaydakiyle karşılaştırılır. null: hesaplanıyor */
export function useLockState(year: number): { lock: Lock | null; same: boolean | null } {
  const s = useStore()!, factors = useFactors(), lock = useMemo(() => lockOf(s, year), [s.gri.notes, year]), [hash, setHash] = useState<string | null>(null)
  useEffect(() => { let on = true; setHash(null); if (lock) void digest(s, factors, year).then(h => on && setHash(h)); return () => { on = false } }, [s, factors, year, lock])
  return { lock, same: lock && hash != null ? hash === lock.hash : null }
}

export function Control() {
  const s = useApp(), factors = useFactors(), year = s.company.year, now = currentPeriod(new Date())
  const list = useMemo(() => checkData(s, factors, year, now), [s, factors, year, now]), rows = useMemo(() => computeRows(s, factors, { year }), [s, factors, year]), t = useMemo(() => sumRows(rows), [rows]), grid = useMemo(() => coverage(s, rows, year, now), [s, rows, year, now])
  const open = list.filter(x => !x.accepted), count = (l: Finding['level']) => open.filter(x => x.level === l).length, bad = count('hata'), end = lastMonth(year, now)
  const { lock, same } = useLockState(year), diff = useMemo(() => lock && same === false ? lockDiff(lock, s, factors, year) : null, [lock, same, s, factors, year])
  const user = getAuth()?.user, boss = !user || user.role === 'yonetici', [ask, setAsk] = useState<Finding | 'onay' | 'kaldir' | null>(null), [why, setWhy] = useState('')
  const close = () => { setAsk(null); setWhy('') }
  const approve = async () => { const l = await makeLock(s, factors, year, user?.name ?? '', new Date().toISOString()); update(x => withLock(x, year, l)); close(); toast(`${year} yılı onaylandı ve kilitlendi`) }
  const body = (f: Finding) => <li key={f.key} className={f.accepted ? 'done' : ''}><div><span className={`state ${f.accepted ? 'ok' : LEVEL[f.level][0]}`}>{f.accepted ? 'Kabul edildi' : LEVEL[f.level][1]}</span><div><strong>{f.title}</strong><p>{f.why}</p>{f.accepted && <p>Gerekçe: {f.accepted}</p>}
    {!!f.items.length && !f.accepted && <ul>{f.items.map((i, n) => <li key={n}>{i.go ? <button type="button" className="linkish" onClick={() => go(i.go!.page, i.go!.id)}>{i.text}</button> : i.text}</li>)}{f.count > f.items.length && <li className="muted">{`ve ${nf(f.count - f.items.length)} tane daha`}</li>}</ul>}</div></div>
    <div className="actions noprint">{!f.accepted && <Button onClick={() => go(f.go.page, f.go.id)}>İlgili sayfayı aç</Button>}{!readOnly() && <Button kind="ghost" onClick={() => f.accepted ? update(x => accept(x, year, f.key, '')) : setAsk(f)}>{f.accepted ? 'Kabulü kaldır' : 'Gerekçeyle kabul et'}</Button>}</div></li>

  return <Page title="Veri kontrolü" sub={`${year} yılının kayıtları her değişiklikte yeniden denetlenir. Rapordan önce buradaki maddeleri kapatın.`} db={['faaliyetler', 'gri_aciklamalari']}>
    <section className={`verdict ${!rows.length || bad ? 'bad' : count('uyari') ? 'warn' : 'good'}`}><h2>{!rows.length ? `${year} için kayıt yok` : bad ? `${nf(bad)} madde düzeltilmeden rapor vermeyin` : count('uyari') ? `Hesap hatası görünmüyor, ${nf(count('uyari'))} maddeye bakın` : 'Programın bulduğu açık sorun yok'}</h2>
      <p>Program miktarın faturayla aynı olup olmadığını bilemez. Bu sayfa eksik, tekrar eden, çelişen ve olağan dışı görünen kayıtları bulur. Doğruluğu belgeyle karşılaştırma ve bağımsız doğrulama kanıtlar.</p>
      <dl><div><dt>Toplam, t CO₂e</dt><dd>{exact(t.total / 1000)}</dd></div><div><dt>Düzeltilecek</dt><dd>{nf(bad)}</dd></div><div><dt>Bakılacak</dt><dd>{nf(count('uyari'))}</dd></div><div><dt>Açıklanacak</dt><dd>{nf(count('bilgi'))}</dd></div></dl></section>

    {!!list.length && <Panel title="Maddeler" sub="Doğru olduğunu bildiğiniz bir durumu gerekçesini yazarak kabul edebilirsiniz. Gerekçe saklanır ve işlem günlüğünde görünür."><ul className="findings">{list.map(body)}</ul></Panel>}

    <Panel title={<><LockKeyhole size={18} aria-hidden /> {year} yılının onayı</>} sub="Onaylanan yılın kayıtları kilitlenir. Toplam, kullanılan faktörler ve kayıtların özeti saklanır; sonradan değişen her şey burada görünür." actions={boss && !readOnly() && (lock ? <Button onClick={() => setAsk('kaldir')}>Onayı kaldır</Button> : <Button kind="primary" disabled={!rows.length || !!bad} onClick={() => setAsk('onay')}>Yılı onayla ve kilitle</Button>)}>
      {!lock ? <p className="muted">{bad ? 'Onaylamak için önce "Düzeltin" yazan maddeleri kapatın ya da gerekçeyle kabul edin.' : 'Bu yıl henüz onaylanmadı. Kayıtlar değişebilir.'}{!boss && ' Onayı yönetici verir.'}</p> : <>
        <table className="kvt"><tbody><tr><th>Onaylayan</th><td>{lock.by || 'Kullanıcı hesabı yok'}, {stamp(lock.at)}</td></tr><tr><th>Onaylanan toplam</th><td>{exact((lock.s1 + lock.s2 + lock.s3) / 1000)} t CO₂e, {nf(lock.n)} kayıt, IPCC {lock.gwp}</td></tr><tr><th>Kayıtların özeti (SHA-256)</th><td><code className="hash">{lock.hash}</code></td></tr>
          <tr><th>Bugünkü durum</th><td>{same == null ? 'Hesaplanıyor' : same ? <span className="state ok">Onaydan beri değişmedi</span> : <span className="state hata">Onaydan sonra değişti</span>}</td></tr></tbody></table>
        {diff && <><p>Onaylanan {exact(diff.was / 1000)} t, bugünkü hesap {exact(diff.total / 1000)} t CO₂e. Fark {exact((diff.total - diff.was) / 1000)} t.{!diff.lines.length && ' Toplamı değiştirmeyen bir kayıt ya da ayar değişmiş.'}</p>
          {!!diff.lines.length && <table><thead><tr><th>Kaynak</th><th className="r">Onayda, t CO₂e</th><th className="r">Bugün, t CO₂e</th><th>Neden</th></tr></thead><tbody>{diff.lines.slice(0, 30).map(l => <tr key={l.name}><td>{l.name}</td><td className="r">{exact(l.was / 1000)}</td><td className="r">{exact(l.now / 1000)}</td><td>{l.unit ? 'Emisyon faktörü ya da ısınma potansiyeli değişti' : 'Miktar, kayıt sayısı ya da tesis payı değişti'}</td></tr>)}</tbody></table>}<p className="muted">Değişiklik doğruysa onayı kaldırıp yeniden onaylayın ve raporda "Temel yılda yapılan değişiklikler" bölümüne yazın. Kimin neyi değiştirdiği İşlem günlüğünde yazar.</p></>}
        <details><summary>Onaylanan birim değerler</summary><LongTable label="Onaylanan birim değerler" head={<><th>Kaynak</th><th>Kapsam</th><th className="r">kg CO₂e / birim</th><th className="r">t CO₂e</th></>} rows={lock.lines} row={(l, i) => <tr key={i}><td>{l[0]}</td><td><ScopeTag scope={l[1] as 1} /></td><td className="r">{rate(l[2])}</td><td className="r">{exact(l[3] / 1000)}</td></tr>} /></details></>}</Panel>

    <Panel title="Aylara göre kayıt durumu" sub={`Hangi tesiste, hangi kaynağın hangi ayı dolu. ${end < 12 ? 'Bitmemiş aylar eksik sayılmaz. ' : ''}Sevkiyatlar bu tabloda yer almaz.`}>{grid.length ? <LongTable label="Aylara göre kayıt durumu" head={<><th>Kaynak</th><th>Tesis</th>{Array.from({ length: 12 }, (_, i) => <th key={i} className="m">{monthName(i)}</th>)}<th className="r">t CO₂e</th></>} rows={grid} row={c => <tr key={`${c.siteId}${c.factorId}`}><td>{c.name}</td><td>{c.site}</td>
      {Array.from({ length: 12 }, (_, i) => { const has = c.months.includes(i + 1), gap = c.missing.includes(i + 1); return <td key={i} className={`m ${has ? 'has' : gap ? 'gap' : ''}`}>{has ? <Check size={15} aria-label="Kayıt var" /> : gap ? 'Eksik' : <Minus size={13} aria-label="Kayıt yok" />}</td> })}<td className="r">{exact(c.kg / 1000)}</td></tr>} /> : <p className="muted">Kayıt girildikçe dolar.</p>}</Panel>

    <Panel title="Belirsizlik" actions={<Button onClick={() => go('iso')}>Oranları gir</Button>}><p>{uncertaintyText(rows, s.gri.notes)}</p></Panel>

    {ask === 'onay' ? <Modal title={`${year} yılını onayla`} onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="primary" onClick={() => run(approve())}>Onayla ve kilitle</Button></>}><p>{exact(t.total / 1000)} t CO₂e ve {nf(rows.length)} satır onaylanacak. {year} yılının faaliyet, sayaç, yakıt ve sevkiyat kayıtları kilitlenir. Sistemlerden gelen yeni veriler de bu yılı değiştirmez.</p>{!!open.length && <p>{`Açık ${nf(open.length)} madde var. Onay bunları kapatmaz.`}</p>}</Modal>
      : ask === 'kaldir' ? <Modal title="Onayı kaldır" onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="danger" onClick={() => { update(x => withLock(x, year, null)); close() }}>Onayı kaldır</Button></>}><p>{year} yılının kayıtları yeniden değiştirilebilir olur. Eski onayın toplamı ve özeti İşlem günlüğünde kalır.</p></Modal>
        : ask && <Modal title="Gerekçeyle kabul et" onClose={close} footer={<><Button onClick={close}>Vazgeç</Button><Button kind="primary" disabled={!why.trim()} onClick={() => { update(x => accept(x, year, ask.key, why)); close() }}>Kabul et</Button></>}><p>{ask.title}</p><Text label="Bu durum neden doğru" value={why} onChange={setWhy} hint="Denetçinin okuyacağı kısa bir açıklama yazın" /></Modal>}
  </Page>
}
