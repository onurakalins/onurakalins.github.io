// Yaprak programının tedarikçi formu servisi. Kimliği kendisi denetler: program kutu anahtarı, tedarikçi bağlantıdaki kimliği taşır.
import postgres from 'postgres'
import { createServer } from './sunucu.js'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 })
Deno.serve(createServer({ tx: (fn: (q: (text: string, params?: unknown[]) => Promise<any[]>) => unknown) => sql.begin(t => fn((text, params = []) => t.unsafe(text, params as any[]))) }))
