// Supabase Auth'un (v2.201) programın kullandığı davranışlarının küçük bir kopyası. Gerçek sunucuyla karşılaştırma: README, "Hesapları gerçek Supabase Auth ile denemek".
import { randomInt, randomUUID } from 'node:crypto'

type Q = (t: string, p?: unknown[]) => Promise<any[]>
export const AUTH_SCHEMA = 'create schema if not exists auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, banned_until timestamptz);'
export function fakeAuth({ q, now, mail }: { q: Q; now: () => number; mail: (m: { to: string; text: string }) => void }) {
  const pass = new Map<string, string>(), sessions = new Map<string, { user: string; refresh: string; amr: { method: string; timestamp: number }[] }>(), codes = new Map<string, { code: string; email: string; at: number; type: 'recovery' | 'email_change' }>()
  const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url')
  const sessionOf = (jwt: string) => { const k = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString() || '{}'); return { k, s: sessions.get(k.session_id) } }
  const issue = (id: string) => { const s = sessions.get(id)!; s.refresh = randomUUID(); return { access_token: `h.${b64({ sub: s.user, session_id: id, exp: now() / 1000 + 3600, amr: s.amr })}.i`, refresh_token: s.refresh } }
  const start = (user: string, method: string) => { const id = randomUUID(); sessions.set(id, { user, refresh: '', amr: [{ method, timestamp: Math.floor(now() / 1000) }] }); return issue(id) }
  const byMail = async (e: string) => (await q('select *, banned_until > now() as kapali from auth.users where email = $1', [e]))[0]
  const drop = (user: string, keep?: string) => { for (const [id, s] of sessions) if (s.user === user && id !== keep) sessions.delete(id) }
  class No extends Error { constructor(public status: number, public code: string, msg = code) { super(msg) } }
  const send = (user: string, email: string, type: 'recovery' | 'email_change') => {
    const old = codes.get(`${user}:${type}`); if (old && now() - old.at < 60000) throw new No(429, 'over_email_send_rate_limit', `For security purposes, you can only request this after ${Math.ceil((old.at + 60000 - now()) / 1000)} seconds.`)
    const code = String(randomInt(1e6)).padStart(6, '0'); mail({ to: email, text: `kod ${code}` }); codes.set(`${user}:${type}`, { code, email, at: now(), type })
  }
  async function route(method: string, path: string, b: any, token: string, url: URL): Promise<unknown> {
    const admin = /^\/admin\/users(?:\/(.+))?$/.exec(path)
    if (admin) {
      if (token !== 'service') throw new No(403, 'not_admin')
      if (method === 'DELETE') { await q('delete from auth.users where id = $1::text::uuid', [admin[1]]); drop(admin[1]); return {} }
      if (b.email && (await byMail(b.email)) && (await byMail(b.email)).id !== admin[1]) throw new No(422, 'email_exists')
      const id = admin[1] ?? (await q('insert into auth.users (email) values ($1) returning id', [b.email]))[0].id
      if (b.email && admin[1]) await q('update auth.users set email = $2 where id = $1::text::uuid', [id, b.email])
      if (b.ban_duration) await q(`update auth.users set banned_until = ${b.ban_duration === 'none' ? 'null' : "now() + interval '100 years'"} where id = $1::text::uuid`, [id])
      if (b.password) { pass.set(id, b.password); drop(id) }
      return { id, email: b.email }
    }
    const grant = url.searchParams.get('grant_type')
    if (path === '/token' && grant === 'password') { const u = await byMail(b.email); if (!u || pass.get(u.id) !== b.password) throw new No(400, 'invalid_credentials'); if (u.kapali) throw new No(400, 'user_banned'); return start(u.id, 'password') }
    if (path === '/token') { const e = [...sessions].find(([, s]) => s.refresh === b.refresh_token); if (!e) throw new No(400, 'refresh_token_not_found'); return issue(e[0]) }
    if (path === '/otp' || path === '/recover') { const u = await byMail(b.email); if (u) send(u.id, u.email, 'recovery'); else if (path === '/otp') throw new No(422, 'otp_disabled'); return {} }
    if (path === '/verify') {
      const key = [...codes.keys()].find(k => { const c = codes.get(k)!; return c.email === b.email && c.code === b.token && (b.type === 'email_change') === (c.type === 'email_change') && now() - c.at < 600000 })
      if (!key) throw new No(403, 'otp_expired')
      codes.delete(key); return b.type === 'email_change' ? { msg: 'Confirmation link accepted. Please proceed to confirm link sent to the other email' } : start(key.split(':')[0], 'otp')
    }
    const { k, s } = sessionOf(token); if (!s) throw new No(403, 'session_not_found')
    if (path === '/logout') { sessions.delete(k.session_id); return {} }
    if (path === '/user' && method === 'PUT') { if (b.password) { if (pass.get(s.user) === b.password) throw new No(422, 'same_password'); pass.set(s.user, b.password); drop(s.user, k.session_id) } if (b.email) send(s.user, b.email, 'email_change') }
    return { id: s.user }
  }
  const fetch = async (u: string, o: any) => {
    const url = new URL(u); try { return new Response(JSON.stringify(await route(o.method, url.pathname, o.body ? JSON.parse(o.body) : {}, (o.headers.Authorization ?? '').replace('Bearer ', ''), url))) }
    catch (e) { if (!(e instanceof No)) throw e; return new Response(JSON.stringify({ error_code: e.code, msg: e.message }), { status: e.status }) }
  }
  return { fetch: fetch as unknown as typeof globalThis.fetch, sessions: async () => sessions.size }
}
