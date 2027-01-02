import { lang } from '../../dil'
import { loc } from '../../engine/bicim'
import { useCallback, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import history from '../../data/surumler.json'
import { native, nf, run, type NewVersion } from '../../store'
import { Button, Notes, Page, Panel } from '../kit'

const DOWNLOAD = 'https://github.com/onurakalins/onurakalins.github.io/releases/latest'

export function UpdatePage() {
  const [info, setInfo] = useState<{ version: string; supported: boolean } | null>(null), [next, setNext] = useState<NewVersion | null>(), [step, setStep] = useState<'' | 'denetle' | 'indir'>(''), [pct, setPct] = useState(0), [error, setError] = useState('')
  const act = useCallback(async (s: 'denetle' | 'indir', fn: () => Promise<void>) => { setStep(s); setError(''); try { await fn() } catch (e) { setError((e as Error).message); setStep('') } }, [])
  const check = useCallback(() => act('denetle', async () => { setNext(await native!.updateCheck()); setStep('') }), [act])
  // Başarılıysa program kapanır; bu yüzden adım sıfırlanmaz
  const install = () => act('indir', async () => { setPct(0); await native!.updateInstall() })
  useEffect(() => { if (!native) return; run(native.updateInfo().then(i => { setInfo(i); if (i.supported) void check() })); return native.onUpdate(setPct) }, [check])
  const version = info?.version ?? history[0].version, manual = !native || info?.supported === false
  return <Page title="Güncelleme" sub="Programın son halini buradan alın. Verileriniz ve bağlantılarınız yerinde kalır.">
    <Panel title={step === 'indir' ? 'Güncelleniyor' : next ? `${next.version} sürümü hazır` : step ? 'Yeni sürüme bakılıyor' : next === null ? 'Program güncel' : 'Program sürümü'} sub={`Yüklü sürüm ${version}`}
      actions={manual ? <a className="btn plain" href={DOWNLOAD} target="_blank" rel="noreferrer">Kurulum dosyasını indir</a> : next ? <Button kind="primary" icon={<Download size={16} />} disabled={!!step} onClick={install}>Güncelle</Button> : <Button disabled={!!step} onClick={check}>Yeniden denetle</Button>}>
      {error && <Notes items={[{ level: 'hata', text: error }]} />}
      {!native ? <p className="muted">Tarayıcı önizlemesindesiniz. Güncelleme düğmesi masaüstü programında çalışır.</p>
        : manual ? <p className="muted">Bu kopya kurulum dosyasıyla yüklenmediği için kendini güncelleyemez. Kurulum dosyasını bir kez indirip kurun, sonraki sürümleri buradan alırsınız. Verileriniz aynı yerde kalır.</p>
        : step === 'indir' ? <><progress max={100} value={pct} aria-label="İndirme" /><p className="muted">{pct < 100 ? `İndiriliyor, %${pct}` : 'Kuruluyor. Program kapanıp yeniden açılacak.'}</p></>
        : next ? <p>Program {next.size ? `${nf(next.size / 1e6)} MB indirir, ` : ''}kapanır, güncellenir ve yeniden açılır. <a className="linkish" href={next.url} target="_blank" rel="noreferrer">Neler değişti?</a></p>
        : <p className="muted">Program yalnızca bu sayfa açıldığında github.com adresine bağlanır. Verileriniz gönderilmez.</p>}
    </Panel>
    <Panel title="Sürüm geçmişi"><div className="history">{(history as { version: string; date: string; items: string[]; en?: string[] }[]).filter(h => lang() === 'tr' || h.en).map(h => <section key={h.version}><h3>{h.version}{h.version === version && <span className="state ok">Yüklü</span>}</h3><small>{new Date(h.date).toLocaleDateString(loc(), { dateStyle: 'long' })}</small><ul>{(lang() === 'en' ? h.en! : h.items).map(t => <li key={t}>{t}</li>)}</ul></section>)}</div></Panel>
  </Page>
}
