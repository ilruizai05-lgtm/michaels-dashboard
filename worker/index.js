// ─────────────────────────────────────────────────────────────────────────
// Michael's Dashboard — backend Worker (Phase 2)
//
// Serves the front-end (SPA in ./dist via ASSETS) and the /api/* routes.
// Persistent data lives in a Cloudflare D1 database (DB binding):
//   • repairs    — repair tickets
//   • customers  — built automatically from intake
//   • activity   — the activity log (who did what, when)
//
// Access: gated by the DASHBOARD_PASSWORD secret. If unset, the site is open
// (no lockout). A signed, HttpOnly cookie keeps the session.
//
// Rentals and finances are still sample data in the front-end.
// ─────────────────────────────────────────────────────────────────────────

const SESSION_TTL = 60 * 60 * 24 * 30 // 30 days (seconds)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// ── Seed data (loaded once so the dashboard isn't empty while we build) ──────
const SEED_REPAIRS = [
  { id: 'w1', ticket: 'WR-1042', watch: 'Omega Seamaster', customer: 'D. Hayes', detail: 'Crystal replaced · ready for pickup', status: 'Contact for pickup', pill: 'green', cost: '$385' },
  { id: 'w2', ticket: 'WR-1041', watch: 'Rolex Submariner', customer: 'M. Chen', detail: 'Awaiting parts on order', status: 'Waiting on parts', pill: 'gold', cost: '$520' },
  { id: 'w3', ticket: 'WR-1040', watch: 'Tag Heuer Carrera', customer: 'J. Park', detail: 'Diagnosed · waiting on parts on order', status: 'Waiting on parts', pill: 'gold', cost: '$180' },
  { id: 'w4', ticket: 'WR-1039', watch: 'Cartier Tank', customer: 'L. Ortiz', detail: 'Battery + service · waiting on parts', status: 'Waiting on parts', pill: 'gold', cost: '$140' },
  { id: 'w5', ticket: 'WR-1043', watch: 'Breitling Navitimer', customer: 'A. Rao', detail: 'In the shop · waiting on parts', status: 'Waiting on parts', pill: 'gold', cost: '—' },
  { id: 'w6', ticket: 'WR-1038', watch: 'Seiko Prospex', customer: 'K. Liu', detail: 'Serviced · picked up', status: 'Completed', pill: 'gray', cost: '$95' },
  { id: 'w7', ticket: 'WR-1037', watch: 'Hamilton Khaki', customer: 'R. Diaz', detail: 'Serviced · ready for pickup', status: 'Contact for pickup', pill: 'green', cost: '$120' },
]
const SEED_CUSTOMERS = [
  { name: 'Daniel Hayes', contact: 'd.hayes@gmail.com', watches: 2, last_visit: 'Apr 22' },
  { name: 'Mei Chen', contact: '(804) 555-0142', watches: 1, last_visit: 'Apr 20' },
  { name: 'Jordan Park', contact: 'j.park@outlook.com', watches: 3, last_visit: 'Apr 19' },
  { name: 'Luis Ortiz', contact: '(804) 555-0177', watches: 1, last_visit: 'Apr 18' },
  { name: 'Anaya Rao', contact: 'anaya.rao@gmail.com', watches: 1, last_visit: 'Apr 26' },
  { name: 'Kevin Liu', contact: '(804) 555-0199', watches: 2, last_visit: 'Apr 26' },
]
const SEED_ACTIVITY = [
  { who: 'Michael', what: 'Marked Hamilton Khaki · R. Diaz "Contact for pickup"', kind: 'status' },
  { who: 'System', what: 'Sent repair-ready SMS to R. Diaz', kind: 'automation' },
  { who: 'Michael', what: 'Logged new intake · Breitling Navitimer · A. Rao', kind: 'intake' },
  { who: 'Michael', what: 'Signed in', kind: 'auth' },
  { who: 'System', what: 'Synced TurboTenant · 6 properties', kind: 'sync' },
  { who: 'Michael', what: 'Updated Cartier Tank · L. Ortiz to "Waiting on parts"', kind: 'status' },
]

const normalizeName = (name) => (name || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'customer'
const shortDate = (ts) => `${MONTHS[new Date(ts).getUTCMonth()]} ${new Date(ts).getUTCDate()}`
const rid = (p) => `${p}${Date.now()}${Math.floor(Math.random() * 100000)}`

async function ensureSchema(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS repairs (
      id TEXT PRIMARY KEY, ticket TEXT, watch TEXT, customer TEXT, detail TEXT,
      status TEXT, pill TEXT, cost TEXT, sort_order INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, name TEXT, contact TEXT, watches INTEGER,
      last_visit TEXT, updated INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY, who TEXT, what TEXT, kind TEXT, ts INTEGER)`),
  ])

  const { count: rc } = (await db.prepare('SELECT COUNT(*) AS count FROM repairs').first()) || { count: 0 }
  if (rc === 0) {
    const s = db.prepare('INSERT INTO repairs (id, ticket, watch, customer, detail, status, pill, cost, sort_order) VALUES (?,?,?,?,?,?,?,?,?)')
    await db.batch(SEED_REPAIRS.map((r, i) => s.bind(r.id, r.ticket, r.watch, r.customer, r.detail, r.status, r.pill, r.cost, SEED_REPAIRS.length - i)))
  }

  const { count: cc } = (await db.prepare('SELECT COUNT(*) AS count FROM customers').first()) || { count: 0 }
  if (cc === 0) {
    const now = Date.now()
    const s = db.prepare('INSERT INTO customers (id, name, contact, watches, last_visit, updated) VALUES (?,?,?,?,?,?)')
    await db.batch(SEED_CUSTOMERS.map((c, i) => s.bind(normalizeName(c.name), c.name, c.contact, c.watches, c.last_visit, now - i * 1000)))
  }

  const { count: ac } = (await db.prepare('SELECT COUNT(*) AS count FROM activity').first()) || { count: 0 }
  if (ac === 0) {
    const now = Date.now()
    const s = db.prepare('INSERT INTO activity (id, who, what, kind, ts) VALUES (?,?,?,?,?)')
    // Stagger timestamps so the newest seed entry is most recent.
    await db.batch(SEED_ACTIVITY.map((a, i) => s.bind(rid('a'), a.who, a.what, a.kind, now - i * 1800 * 1000)))
  }
}

async function logActivity(db, who, what, kind) {
  await db.prepare('INSERT INTO activity (id, who, what, kind, ts) VALUES (?,?,?,?,?)').bind(rid('a'), who, what, kind, Date.now()).run()
}

// Build/refresh a customer record from an intake.
async function upsertCustomer(db, name, contact) {
  if (!name || !name.trim()) return
  const id = normalizeName(name)
  const now = Date.now()
  const existing = await db.prepare('SELECT id, watches, contact FROM customers WHERE id = ?').bind(id).first()
  if (existing) {
    await db.prepare('UPDATE customers SET watches = ?, last_visit = ?, contact = ?, updated = ? WHERE id = ?')
      .bind((existing.watches || 0) + 1, shortDate(now), contact || existing.contact || '', now, id).run()
  } else {
    await db.prepare('INSERT INTO customers (id, name, contact, watches, last_visit, updated) VALUES (?,?,?,?,?,?)')
      .bind(id, name.trim(), contact || '', 1, shortDate(now), now).run()
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } })

// ── Auth helpers ───────────────────────────────────────────────────────────
const enc = new TextEncoder()
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(data)))
}
async function makeToken(password) {
  const payload = b64url(enc.encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_TTL })))
  return `${payload}.${await hmac(password, payload)}`
}
async function verifyToken(token, password) {
  if (!token || !token.includes('.')) return false
  const [payload, sig] = token.split('.')
  if (!timingSafeEqual(sig, await hmac(password, payload))) return false
  try {
    const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof exp === 'number' && exp > Math.floor(Date.now() / 1000)
  } catch {
    return false
  }
}
function getCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}
const sessionCookie = (value, maxAge) => `session=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`
async function isAuthed(request, env) {
  if (!env.DASHBOARD_PASSWORD) return true
  return verifyToken(getCookie(request, 'session'), env.DASHBOARD_PASSWORD)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname

    if (path.startsWith('/api/')) {
      try {
        if (path === '/api/health' && request.method === 'GET') {
          return json({ ok: true, service: "michael's-dashboard", phase: 2, time: new Date().toISOString() })
        }

        if (path === '/api/me' && request.method === 'GET') {
          return json({ ok: true, authRequired: Boolean(env.DASHBOARD_PASSWORD), authenticated: await isAuthed(request, env) })
        }

        if (path === '/api/login' && request.method === 'POST') {
          if (!env.DASHBOARD_PASSWORD) return json({ ok: true, open: true })
          const body = await request.json().catch(() => ({}))
          if (typeof body.password === 'string' && timingSafeEqual(body.password, env.DASHBOARD_PASSWORD)) {
            const token = await makeToken(env.DASHBOARD_PASSWORD)
            try { await ensureSchema(env.DB); await logActivity(env.DB, 'Michael', 'Signed in', 'auth') } catch {}
            return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, SESSION_TTL) })
          }
          return json({ ok: false, error: 'Incorrect password' }, 401)
        }

        if (path === '/api/logout' && request.method === 'POST') {
          return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) })
        }

        // ── Everything below requires auth ─────────────────────────────
        if (!(await isAuthed(request, env))) return json({ ok: false, error: 'Not authenticated' }, 401)

        if (path === '/api/repairs' && request.method === 'GET') {
          await ensureSchema(env.DB)
          const { results } = await env.DB.prepare('SELECT id, ticket, watch, customer, detail, status, pill, cost FROM repairs ORDER BY sort_order DESC').all()
          return json({ ok: true, repairs: results })
        }

        if (path === '/api/repairs' && request.method === 'POST') {
          await ensureSchema(env.DB)
          const r = await request.json()
          if (!r || !r.id) return json({ ok: false, error: 'Missing id' }, 400)
          const { max } = (await env.DB.prepare('SELECT MAX(sort_order) AS max FROM repairs').first()) || { max: 0 }
          await env.DB.prepare('INSERT OR REPLACE INTO repairs (id, ticket, watch, customer, detail, status, pill, cost, sort_order) VALUES (?,?,?,?,?,?,?,?,?)')
            .bind(r.id, r.ticket || '', r.watch || '', r.customer || '', r.detail || '', r.status || '', r.pill || 'gray', r.cost || '—', (max || 0) + 1).run()
          // Side effects never block the core save.
          try {
            await upsertCustomer(env.DB, r.customer, r.phone || r.contact || '')
            await logActivity(env.DB, 'Michael', `Logged new intake · ${r.watch || 'watch'} · ${r.customer || 'customer'}`, 'intake')
          } catch {}
          return json({ ok: true, repair: r })
        }

        const m = path.match(/^\/api\/repairs\/([^/]+)$/)
        if (m && request.method === 'PATCH') {
          await ensureSchema(env.DB)
          const id = decodeURIComponent(m[1])
          const body = await request.json()
          const row = await env.DB.prepare('SELECT watch, customer FROM repairs WHERE id = ?').bind(id).first()
          await env.DB.prepare('UPDATE repairs SET status = ?, pill = ?, detail = ? WHERE id = ?')
            .bind(body.status || '', body.pill || 'gray', body.detail || '', id).run()
          if (row) {
            try {
              await logActivity(env.DB, 'Michael', `Updated ${row.watch} · ${row.customer} to "${body.status}"`, 'status')
              if (body.status === 'Contact for pickup') {
                await logActivity(env.DB, 'System', `Sent repair-ready SMS to ${row.customer}`, 'automation')
              }
            } catch {}
          }
          return json({ ok: true })
        }

        if (path === '/api/customers' && request.method === 'GET') {
          await ensureSchema(env.DB)
          const { results } = await env.DB.prepare('SELECT id, name, contact, watches, last_visit FROM customers ORDER BY updated DESC').all()
          return json({ ok: true, customers: results })
        }

        if (path === '/api/activity' && request.method === 'GET') {
          await ensureSchema(env.DB)
          const { results } = await env.DB.prepare('SELECT id, who, what, kind, ts FROM activity ORDER BY ts DESC LIMIT 100').all()
          return json({ ok: true, activity: results })
        }

        return json({ ok: false, error: 'Not found' }, 404)
      } catch (err) {
        return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500)
      }
    }

    return env.ASSETS.fetch(request)
  },
}
