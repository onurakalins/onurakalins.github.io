import { createRoot } from 'react-dom/client'
import '@fontsource-variable/source-sans-3/wght.css'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import './ui/style.css'
import { App } from './ui/App'
import { startScheduler } from './scheduler'
import { startCopy } from './kopya'
import { load } from './store'

void load().then(() => { startScheduler(); startCopy() })
createRoot(document.getElementById('root')!).render(<App />)
