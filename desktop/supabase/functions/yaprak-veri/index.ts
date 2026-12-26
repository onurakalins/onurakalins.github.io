// Yaprak programının karbon verisini Supabase tablolarında okuyup yazan servis. Kimliği kendisi denetler: program, internet formunun kutu anahtarını taşır.
import postgres from 'postgres'
import { createServer } from './sunucu.js'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 })
Deno.serve(createServer({ tx: (fn: (q: (text: string, params?: unknown[]) => Promise<any[]>) => unknown) => sql.begin(t => fn((text, params = []) => t.unsafe(text, params as any[]))) }))
