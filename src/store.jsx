import { createContext, useContext, useEffect, useMemo, useReducer } from 'react'
import { initialRepairs, initialActivity, customers as initialCustomers } from './data/mockData.js'
import { homeRoute } from './data/nav.js'

// ─────────────────────────────────────────────────────────────────────────
// App store.
//
// Three roles (each its own password on the backend):
//   • admin → full access (the maintainer)
//   • owner → full access to the shop (Michael)
//   • staff → Rentals only (the intern)
//
// On load we ask /api/me for the role (or whether login is required).
// Shop data (repairs, customers, activity) loads for admin/owner only.
// ─────────────────────────────────────────────────────────────────────────

const AppContext = createContext(null)

const ACCOUNTS = {
  admin: { role: 'admin', name: 'Admin', label: 'Admin', initials: 'A' },
  owner: { role: 'owner', name: 'Michael', label: 'Owner', initials: 'M' },
  staff: { role: 'staff', name: 'Staff', label: 'Staff · Rentals', initials: 'S' },
}
const accountFor = (role) => ACCOUNTS[role] || ACCOUNTS.owner
const isShop = (role) => role === 'admin' || role === 'owner'

const STATUS_META = {
  'Waiting on parts': { pill: 'gold', detail: 'Waiting on parts on order' },
  'Contact for pickup': { pill: 'green', detail: 'Ready — contact customer for pickup' },
  Completed: { pill: 'gray', detail: 'Completed · picked up' },
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function formatWhen(ts) {
  if (!ts) return ''
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  const d = new Date(ts)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

function buildRepair(form) {
  return {
    id: `w${Date.now()}${Math.floor(Math.random() * 1000)}`,
    ticket: form.ticket || `WR-${1044 + Math.floor(Math.random() * 900)}`,
    watch: form.watch?.trim() || 'Untitled watch',
    customer: form.customer?.trim() || 'New customer',
    detail: 'Logged just now · in the shop',
    status: 'Waiting on parts',
    pill: 'gold',
    cost: form.cost?.trim() || '—',
  }
}

// ── Backend loaders (no-op on failure / local dev) ───────────────────────────
function loadRepairs(dispatch) {
  fetch('/api/repairs').then((r) => r.json()).then((d) => {
    if (d && d.ok && Array.isArray(d.repairs)) dispatch({ type: 'SET_REPAIRS', repairs: d.repairs })
  }).catch(() => {})
}
function loadCustomers(dispatch) {
  fetch('/api/customers').then((r) => r.json()).then((d) => {
    if (d && d.ok && Array.isArray(d.customers)) {
      dispatch({ type: 'SET_CUSTOMERS', customers: d.customers.map((c) => ({ id: c.id, name: c.name, contact: c.contact, watches: c.watches, lastVisit: c.last_visit })) })
    }
  }).catch(() => {})
}
function loadActivity(dispatch) {
  fetch('/api/activity').then((r) => r.json()).then((d) => {
    if (d && d.ok && Array.isArray(d.activity)) {
      dispatch({ type: 'SET_ACTIVITY', activity: d.activity.map((a) => ({ id: a.id, who: a.who, what: a.what, kind: a.kind, when: formatWhen(a.ts) })) })
    }
  }).catch(() => {})
}
function loadAll(dispatch, role) {
  if (!isShop(role)) return // staff has no shop data
  loadRepairs(dispatch)
  loadCustomers(dispatch)
  loadActivity(dispatch)
}

const initialState = {
  booting: true,
  user: null,
  route: 'dashboard',
  repairs: initialRepairs,
  customers: initialCustomers,
  activity: initialActivity,
  toast: null,
  diag: null,
}

let seq = 100
const nextId = (prefix) => `${prefix}${++seq}`

function reducer(state, action) {
  switch (action.type) {
    case 'BOOT':
      return { ...state, booting: false, user: action.user, route: action.route || state.route, diag: action.diag ?? state.diag }

    case 'LOGIN':
      return { ...state, user: action.user, route: action.route }

    case 'LOGOUT':
      return { ...state, user: null, route: 'dashboard' }

    case 'NAVIGATE':
      return { ...state, route: action.route }

    case 'SET_REPAIRS':
      return { ...state, repairs: action.repairs }

    case 'SET_CUSTOMERS':
      return { ...state, customers: action.customers }

    case 'SET_ACTIVITY':
      return { ...state, activity: action.activity }

    case 'ADD_REPAIR': {
      const repair = action.repair
      return {
        ...state,
        repairs: [repair, ...state.repairs],
        route: 'watches',
        toast: { title: 'Repair logged', body: `${repair.watch} · ${repair.customer} added. Envelope sent to printer.` },
        activity: [
          { id: nextId('a'), who: state.user?.name || 'Someone', what: `Logged new intake · ${repair.watch} · ${repair.customer}`, when: 'Just now', kind: 'intake' },
          ...state.activity,
        ],
      }
    }

    case 'SET_REPAIR_STATUS': {
      const meta = action.meta
      let changed
      const repairs = state.repairs.map((rep) => {
        if (rep.id !== action.id) return rep
        changed = rep
        return { ...rep, status: action.status, pill: meta.pill, detail: meta.detail }
      })
      if (!changed) return state
      const activity = [
        { id: nextId('a'), who: state.user?.name || 'Someone', what: `Updated ${changed.watch} · ${changed.customer} to "${action.status}"`, when: 'Just now', kind: 'status' },
        ...state.activity,
      ]
      if (action.status === 'Contact for pickup') {
        activity.unshift({ id: nextId('a'), who: 'System', what: `Sent repair-ready SMS to ${changed.customer}`, when: 'Just now', kind: 'automation' })
      }
      return {
        ...state,
        repairs,
        activity,
        toast: action.status === 'Contact for pickup' ? { title: 'Customer notified', body: `Repair-ready SMS sent to ${changed.customer}.` } : null,
      }
    }

    case 'CLEAR_TOAST':
      return { ...state, toast: null }

    default:
      return state
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState)

  useEffect(() => {
    let cancelled = false
    fetch('/api/me')
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        const diag = data ? { authRequired: data.authRequired, slots: data.slots || null } : null
        if (data && data.ok && (!data.authRequired || data.authenticated)) {
          const role = data.role || 'owner'
          dispatch({ type: 'BOOT', user: accountFor(role), route: homeRoute(role), diag })
          loadAll(dispatch, role)
        } else {
          dispatch({ type: 'BOOT', user: null, diag })
        }
      })
      .catch(() => {
        if (!cancelled) {
          dispatch({ type: 'BOOT', user: accountFor('owner'), route: 'dashboard' }) // local dev → open
          loadAll(dispatch, 'owner')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const value = useMemo(() => {
    const actions = {
      login: async (password) => {
        try {
          const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) })
          const data = await res.json()
          if (data && data.ok) {
            const role = data.role || 'owner'
            dispatch({ type: 'LOGIN', user: accountFor(role), route: homeRoute(role) })
            loadAll(dispatch, role)
            return { ok: true }
          }
          return { ok: false, error: (data && data.error) || 'Incorrect password' }
        } catch {
          return { ok: false, error: 'Could not reach the server. Please try again.' }
        }
      },

      logout: () => {
        fetch('/api/logout', { method: 'POST' }).catch(() => {})
        dispatch({ type: 'LOGOUT' })
      },

      navigate: (route) => dispatch({ type: 'NAVIGATE', route }),

      addRepair: (form) => {
        const repair = buildRepair(form)
        dispatch({ type: 'ADD_REPAIR', repair })
        fetch('/api/repairs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...repair, phone: form.contact || '' }) })
          .then(() => { loadCustomers(dispatch); loadActivity(dispatch) })
          .catch(() => {})
      },

      setRepairStatus: (id, status) => {
        const meta = STATUS_META[status] || { pill: 'gray', detail: status }
        dispatch({ type: 'SET_REPAIR_STATUS', id, status, meta })
        fetch(`/api/repairs/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status, pill: meta.pill, detail: meta.detail }) })
          .then(() => loadActivity(dispatch))
          .catch(() => {})
      },

      clearToast: () => dispatch({ type: 'CLEAR_TOAST' }),
    }
    return { state, actions }
  }, [state])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
