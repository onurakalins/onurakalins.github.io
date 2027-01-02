import { loc, shortDate } from '../engine/bicim'
import { useSyncExternalStore } from 'react'
import { RefreshCw } from 'lucide-react'
import type { TableName } from '../engine/veritabani'
import { onSync, sync, syncState } from '../esitleme'
import { go, native, nf, run, toast, useDataCopy, useStore } from '../store'
import { Button } from './kit'

export const useSync = () => useSyncExternalStore(onSync, syncState)
const at = (t: string) => { const d = new Date(t); return d.toLocaleString(loc(), d.toDateString() === new Date().toDateString() ? { timeStyle: 'short' } : { dateStyle: shortDate(), timeStyle: 'short' }) }
/** Ekrandaki verinin geldiği tablolar ve onları Supabase'den yeniden okuyan düğme */
export function Refresh({ tables, also, dark }: { tables: TableName[]; also?: () => unknown; dark?: boolean }) {
  const info = useDataCopy(), { busy, waiting } = useSync(), s = useStore()
  if (!native) return null
  const live = !!info?.on && !!s?.sirket
  const click = () => {
    if (!live) { toast(info?.url ? "Veri henüz Supabase'de değil. Bu sayfadan açın." : 'Önce Supabase projenizi bağlayın'); return go('veritabani') }
    run(sync(true).then(n => { void also?.(); toast(n ? `Supabase'den alındı, ${nf(n)} satır değişti` : "Supabase'den alındı, değişen satır yok") }))
  }
  return <div className={`refresh ${dark ? 'onDark' : ''}`}><Button className={dark ? 'line' : ''} disabled={busy} icon={<RefreshCw size={15} className={busy ? 'spin' : ''} />} onClick={click}>Yenile</Button>
    {live && <small title={`Supabase tabloları: ${tables.join(', ')}`} className={info!.error ? 'bad' : ''}>{info!.error ? 'Supabase\'e ulaşılamadı' : busy ? 'Supabase ile eşitleniyor' : waiting ? 'Değişiklik yazılacak' : `Supabase ${info!.at ? at(info!.at) : ''}`}<span>{tables.length > 5 ? `${tables.length} tablo` : <>{tables[0]}{tables.length > 1 && ` +${tables.length - 1}`}</>}</span></small>}</div>
}
