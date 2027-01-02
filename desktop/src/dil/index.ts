import { useSyncExternalStore } from 'react'
import { en } from './cevir'

/** Ekran dili. Program içinde bütün metin Türkçe durur; İngilizce seçiliyse yalnızca gösterilirken çevrilir, kayıtlı veri değişmez. */
export type Lang = 'tr' | 'en'
const KEY = 'yaprak-dil', listeners = new Set<() => void>()
const read = (): Lang => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'tr' } catch { return 'tr' } }
let chosen: Lang = read(), report: Lang | null = null
const tell = () => listeners.forEach(f => f())

export const lang = (): Lang => report ?? chosen
/** Rapor dilinden bağımsız program dili: tepsi ve menü bunu kullanır */
export const appLang = (): Lang => chosen
export const setLang = (l: Lang) => { chosen = l; report = null; try { localStorage.setItem(KEY, l) } catch { /* seçim yalnızca bu oturumda kalır */ } tell() }
/** Rapor sayfası başka dilde gösterilirken kullanılır; sayfadan çıkınca null verilir ve kullanıcının dili geri gelir. */
export const setReportLang = (l: Lang | null) => { const was = lang(); report = l === chosen ? null : l; if (lang() !== was) tell() }
export const useLang = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f) }, lang)
export const onLang = (f: () => void) => { listeners.add(f) }

/** Seçili dildeki metin */
export const T = (s: string) => lang() === 'en' ? en(s) : s
/** Arama metni: İngilizce ekranda hem Türkçe hem İngilizce karşılığıyla bulunur */
export const both = (...parts: (string | undefined | null)[]) => parts.map(p => !p ? '' : lang() === 'en' ? `${p} ${en(p)}` : p).join(' ')
