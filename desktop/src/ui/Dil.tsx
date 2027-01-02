/** @jsxImportSource react */
// Dil adları her iki dilde de kendi dilinde yazılır, ekran çevirisinden geçmez
import { Languages } from 'lucide-react'
import { lang, setLang, setReportLang, type Lang } from '../dil'

export function LangSwitch() {
  const other: Lang = lang() === 'en' ? 'tr' : 'en', name = other === 'en' ? 'English' : 'Türkçe'
  return <button type="button" className="btn ghost lang" lang={other} title={other === 'en' ? 'Switch to English' : 'Türkçeye geç'} onClick={() => setLang(other)}><Languages size={17} aria-hidden />{name}</button>
}
/** Raporu kullanıcının dilinden farklı dilde hazırlamak için; sayfadan çıkınca ekran eski diline döner */
export function ReportLang() {
  return <label className="replang">{lang() === 'en' ? 'Report language' : 'Rapor dili'}<select value={lang()} onChange={e => setReportLang(e.target.value as Lang)}><option value="tr">Türkçe</option><option value="en">English</option></select></label>
}
