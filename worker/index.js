// ─────────────────────────────────────────────────────────────────────────
// Michael's Dashboard — backend Worker (Phase 2)
//
// Serves the built front-end (the SPA in ./dist via the ASSETS binding) and
// handles API routes under /api/*. Repair tickets are stored in a Cloudflare
// D1 database (the DB binding) so they PERSIST — logging a repair survives a
// refresh, unlike the browser-only prototype.
//
// Rentals, customers, finances and the activity log are still sample data in
// the front-end; only repair tickets are real/persistent in this phase.
// ─────────────────────────────────────────────────────────────────────────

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
    // Seed newest-first (w7 appears first in the UI); give descending sort_order.
    const batch = SEED.map((r, i) =>
      stmt.bind(r.id, r.ticket, r.watch, r.customer, r.detail, r.status, r.pill, r.cost, SEED.length - i),
    )
    await db.batch(batch)
  }
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname

    if (path.startsWith('/api/')) {
      try {
        if (path === '/api/health' && request.method === 'GET') {
          return json({ ok: true, service: "michael's-dashboard", phase: 2, time: new Date().toISOString() })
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
