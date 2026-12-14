// ─────────────────────────────────────────────────────────────────────────
// Michael's Dashboard — backend Worker (Phase 2)
//
// Serves the front-end (SPA in ./dist via ASSETS) and the /api/* routes.
// Repair tickets live in a Cloudflare D1 database (DB binding) so they persist.
//
// Access: the dashboard is gated by a single password, stored as the secret
// DASHBOARD_PASSWORD. If that secret is NOT set, the site stays open (no gate)
// so there's never a lockout — setting the secret turns the gate on, removing
// it turns the gate off. A signed, HttpOnly cookie keeps Michael logged in.
// ─────────────────────────────────────────────────────────────────────────

const SESSION_TTL = 60 * 60 * 24 * 30 // 30 days, in seconds

// Sample tickets seeded on first run so the dashboard isn't empty while we
// build. These can be wiped once Michael starts logging real repairs.
const SEED = [
  { id: 'w1', ticket: 'WR-1042', watch: 'Omega Seamaster', customer: 'D. Hayes', detail: 'Crystal replaced · ready for pickup', status: 'Contact for pickup', pill: 'green', cost: '$385' },
  { id: 'w2', ticket: 'WR-1041', watch: 'Rolex Submariner', customer: 'M. Chen', detail: 'Awaiting parts on order', status: 'Waiting on parts', pill: 'gold', cost: '$520' },
  { id: 'w3', ticket: 'WR-1040', watch: 'Tag Heuer Carrera', customer: 'J. Park', detail: 'Diagnosed · waiting on parts on order', status: 'Waiting on parts', pill: 'gold', cost: '$180' },
  { id: 'w4', ticket: 'WR-1039', watch: 'Cartier Tank', customer: 'L. Ortiz', detail: 'Battery + service · waiting on parts', status: 'Waiting on parts', pill: 'gold', cost: '$140' },
  { id: 'w5', ticket: 'WR-1043', watch: 'Breitling Navitimer', customer: 'A. Rao', detail: 'In the shop · waiting on parts', status: 'Waiting on parts', pill: 'gold', cost: '—' },
  { id: 'w6', ticket: 'WR-1038', watch: 'Seiko Prospex', customer: 'K. Liu', detail: 'Serviced · picked up', status: 'Completed', pill: 'gray', cost: '$95' },
  { id: 'w7', ticket: 'WR-1037', watch: 'Hamilton Khaki', customer: 'R. Diaz', detail: 'Serviced · ready for pickup', status: 'Contact for pickup', pill: 'green', cost: '$120' },
]

// Create the repairs table if it's missing, and seed sample rows once.
async function ensureSchema(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS repairs (
        id TEXT PRIMARY KEY,
        ticket TEXT,
        watch TEXT,
        customer TEXT,
        detail TEXT,
        status TEXT,
        pill TEXT,
        cost TEXT,
        sort_order INTEGER
      )`,
    )
    .run()

  const { count } = (await db.prepare('SELECT COUNT(*) AS count FROM repairs').first()) || { count: 0 }
  if (count === 0) {
    const stmt = db.prepare(
      'INSERT INTO repairs (id, ticket, watch, customer, detail, status, pill, cost, sort_order) VALUES (?,?,?,?,?,?,?,?,?)',
    )
    const batch = SEED.map((r, i) =>
      stmt.bind(r.id, r.ticket, r.watch, r.customer, r.detail, r.status, r.pill, r.cost, SEED.length - i),
    )
    await db.batch(batch)
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

// ── Auth helpers ───────────────────────────────────────────────────────────
const enc = new TextEncoder()

function b64url(bytes) {
  let s = btoa(String.fromCharCode(...new Uint8Array(bytes)))
  return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Constant-time string compare.
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(data))
  return b64url(sig)
}

// A session token is base64url(JSON{exp}) + "." + hmac(password, payload).
async function makeToken(password) {
  const payload = b64url(enc.encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_TTL })))
  const sig = await hmac(password, payload)
  return `${payload}.${sig}`
}

async function verifyToken(token, password) {
  if (!token || !token.includes('.')) return false
  const [payload, sig] = token.split('.')
  const expected = await hmac(password, payload)
  if (!timingSafeEqual(sig, expected)) return false
  try {
    const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof exp === 'number' && exp > Math.floor(Date.now() / 1000)
  } catch {
    return false
  }
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || ''
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

function sessionCookie(value, maxAge) {
  return `session=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`
}

// Is this request allowed to see protected data?
async function isAuthed(request, env) {
  if (!env.DASHBOARD_PASSWORD) return true // no password set → open, no lockout
  return verifyToken(getCookie(request, 'session'), env.DASHBOARD_PASSWORD)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname

    if (path.startsWith('/api/')) {
      try {
        // ── Public: health ─────────────────────────────────────────────
        if (path === '/api/health' && request.method === 'GET') {
          return json({ ok: true, service: "michael's-dashboard", phase: 2, time: new Date().toISOString() })
        }

        // ── Auth: who am I? ────────────────────────────────────────────
        if (path === '/api/me' && request.method === 'GET') {
          return json({
            ok: true,
            authRequired: Boolean(env.DASHBOARD_PASSWORD),
            authenticated: await isAuthed(request, env),
          })
        }

        // ── Auth: log in ───────────────────────────────────────────────
        if (path === '/api/login' && request.method === 'POST') {
          if (!env.DASHBOARD_PASSWORD) return json({ ok: true, open: true }) // nothing to check
          const body = await request.json().catch(() => ({}))
          if (typeof body.password === 'string' && timingSafeEqual(body.password, env.DASHBOARD_PASSWORD)) {
            const token = await makeToken(env.DASHBOARD_PASSWORD)
            return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, SESSION_TTL) })
          }
          return json({ ok: false, error: 'Incorrect password' }, 401)
        }

        // ── Auth: log out ──────────────────────────────────────────────
        if (path === '/api/logout' && request.method === 'POST') {
          return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) })
        }

        // ── Everything below requires auth ─────────────────────────────
        if (!(await isAuthed(request, env))) {
          return json({ ok: false, error: 'Not authenticated' }, 401)
        }

        // List all repair tickets (newest first).
        if (path === '/api/repairs' && request.method === 'GET') {
          await ensureSchema(env.DB)
          const { results } = await env.DB.prepare(
            'SELECT id, ticket, watch, customer, detail, status, pill, cost FROM repairs ORDER BY sort_order DESC',
          ).all()
          return json({ ok: true, repairs: results })
        }

        // Create a repair ticket.
        if (path === '/api/repairs' && request.method === 'POST') {
          await ensureSchema(env.DB)
          const r = await request.json()
          if (!r || !r.id) return json({ ok: false, error: 'Missing id' }, 400)
          const { max } = (await env.DB.prepare('SELECT MAX(sort_order) AS max FROM repairs').first()) || { max: 0 }
          await env.DB.prepare(
            'INSERT OR REPLACE INTO repairs (id, ticket, watch, customer, detail, status, pill, cost, sort_order) VALUES (?,?,?,?,?,?,?,?,?)',
          )
            .bind(r.id, r.ticket || '', r.watch || '', r.customer || '', r.detail || '', r.status || '', r.pill || 'gray', r.cost || '—', (max || 0) + 1)
            .run()
          return json({ ok: true, repair: r })
        }

        // Update a repair ticket's status. Path: /api/repairs/<id>
        const m = path.match(/^\/api\/repairs\/([^/]+)$/)
        if (m && request.method === 'PATCH') {
          await ensureSchema(env.DB)
          const id = decodeURIComponent(m[1])
          const body = await request.json()
          await env.DB.prepare('UPDATE repairs SET status = ?, pill = ?, detail = ? WHERE id = ?')
            .bind(body.status || '', body.pill || 'gray', body.detail || '', id)
            .run()
          return json({ ok: true })
        }

        return json({ ok: false, error: 'Not found' }, 404)
      } catch (err) {
        return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500)
      }
    }

    // Everything else is the front-end (served by the assets layer).
    return env.ASSETS.fetch(request)
  },
}
