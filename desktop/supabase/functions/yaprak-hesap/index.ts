// Yaprak programının hesap servisi. Şifre, oturum ve postalar Supabase Auth'tadır; bu işlev kullanıcı adı, yetki ve program kurallarını ekler.
import postgres from 'postgres'
import { createServer } from './sunucu.js'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 }), env = (k: string) => Deno.env.get(k) ?? ''
type Q = (text: string, params?: unknown[]) => Promise<any[]>
const on = (c: { unsafe: (t: string, p: any[]) => unknown }): Q => (text, params = []) => c.unsafe(text, params as any[]) as Promise<any[]>
Deno.serve(createServer({ q: on(sql), tx: (fn: (q: Q) => unknown) => sql.begin(t => fn(on(t))), url: `${env('SUPABASE_URL')}/auth/v1`, anon: env('SUPABASE_ANON_KEY'), service: env('SUPABASE_SERVICE_ROLE_KEY') }))
