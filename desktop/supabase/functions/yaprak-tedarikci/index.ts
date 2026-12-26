// Tedarikçi sistemlerinin değer gönderdiği adres. Kimliği kendisi denetler: istek tedarikçiye özel API anahtarını taşır.
import postgres from 'postgres'
import { createApi } from './sunucu.js'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 })
Deno.serve(createApi({ tx: (fn: (q: (text: string, params?: unknown[]) => Promise<any[]>) => unknown) => sql.begin(t => fn((text, params = []) => t.unsafe(text, params as any[]))) }))
