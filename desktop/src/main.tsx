import { createRoot } from 'react-dom/client'
import '@fontsource-variable/source-sans-3/wght.css'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import './ui/style.css'
import { App } from './ui/App'
import { startScheduler } from './scheduler'
import { startSync } from './esitleme'
import { load, native } from './store'
import { appLang, lang, onLang } from './dil'
import { missing } from './dil/cevir'

// Yazım denetimi ve ekran okuyucu için sayfa dili, tepsi menüsü için program dili
const tell = () => { document.documentElement.lang = lang(); void native?.lang(appLang()).catch(() => {}) }
tell(); onLang(tell)
// Çevirisi eksik metinleri görmek için geliştirici anahtarı
if (localStorage.getItem('yaprak-dil-denetim')) Object.assign(window, { eksikCeviri: missing })
void load().then(() => { startScheduler(); startSync() })
createRoot(document.getElementById('root')!).render(<App />)
