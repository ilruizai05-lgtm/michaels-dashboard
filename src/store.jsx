import { createContext, useContext, useEffect, useMemo, useReducer } from 'react'
import { initialRepairs, initialActivity } from './data/mockData.js'

// ─────────────────────────────────────────────────────────────────────────
// App store.
//
// Access: on load we ask the backend (/api/me) whether a password is required
// and whether this browser is already signed in. If a password is required and
// we're not signed in, the login screen shows. If no password is set on the
// server, or the backend can't be reached (local dev), the app opens normally.
//
// Repair tickets load from and save to the backend (D1) via /api/repairs.
// Rentals, customers, finances and the activity log are still sample data.
// ─────────────────────────────────────────────────────────────────────────

const AppContext = createContext(null)

export const account = { name: 'Michael', label: 'Owner', initials: 'M' }

const STATUS_META = {
  'Waiting on parts': { pill: 'gold', detail: 'Waiting on parts on order' },
  'Contact for pickup': { pill: 'green', detail: 'Ready — contact customer for pickup' },
  Completed: { pill: 'gray', detail: 'Completed · picked up' },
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

// Pull the real ticket list from the backend (no-op on failure / local dev).
function loadRepairs(dispatch) {
  fetch('/api/repairs')
    .then((res) => res.json())
    .then((data) => {
      if (data && data.ok && Array.isArray(data.repairs)) {
        dispatch({ type: 'SET_REPAIRS', repairs: data.repairs })
      }
    })
    .catch(() => {})
}

const initialState = {
  booting: true, // true while we check /api/me
  user: null, // null = logged out (shows the sign-in screen)
  route: 'dashboard',
  repairs: initialRepairs, // fallback until the backend responds
  activity: initialActivity,
  toast: null,
}

let seq = 100
const nextId = (prefix) => `${prefix}${++seq}`

function reducer(state, action) {
  switch (action.type) {
    case 'BOOT':
      return { ...state, booting: false, user: action.user }

    case 'LOGIN':
      return {
        ...state,
        user: account,
        route: 'dashboard',
        activity: [
          { id: nextId('a'), who: account.name, what: 'Signed in', when: 'Just now', kind: 'auth' },
          ...state.activity,
        ],
      }

    case 'LOGOUT':
      return { ...state, user: null, route: 'dashboard' }

    case 'NAVIGATE':
      return { ...state, route: action.route }

    case 'SET_REPAIRS':
      return { ...state, repairs: action.repairs }

    case 'ADD_REPAIR': {
      const repair = action.repair
      return {
        ...state,
        repairs: [repair, ...state.repairs],
        route: 'watches',
        toast: {
          title: 'Repair logged',
          body: `${repair.watch} · ${repair.customer} added. Envelope sent to printer.`,
        },
        activity: [
          {
            id: nextId('a'),
            who: state.user?.name || 'Michael',
            what: `Logged new intake · ${repair.watch} · ${repair.customer}`,
            when: 'Just now',
            kind: 'intake',
          },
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
        {
          id: nextId('a'),
          who: state.user?.name || 'Michael',
          what: `Updated ${changed.watch} · ${changed.customer} to "${action.status}"`,
          when: 'Just now',
          kind: 'status',
        },
        ...state.activity,
      ]
      if (action.status === 'Contact for pickup') {
        activity.unshift({
          id: nextId('a'),
          who: 'System',
          what: `Sent repair-ready SMS to ${changed.customer}`,
          when: 'Just now',
          kind: 'automation',
        })
      }
      return {
        ...state,
        repairs,
        activity,
        toast:
          action.status === 'Contact for pickup'
            ? { title: 'Customer notified', body: `Repair-ready SMS sent to ${changed.customer}.` }
            : null,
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

  // On first mount, check whether we're signed in (or whether a password is
  // even required). Load tickets once we know we're allowed in.
  useEffect(() => {
    let cancelled = false
    fetch('/api/me')
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        if (data && data.ok && (!data.authRequired || data.authenticated)) {
          dispatch({ type: 'BOOT', user: account }) // open, or already signed in
          loadRepairs(dispatch)
        } else {
          dispatch({ type: 'BOOT', user: null }) // password required → show login
        }
      })
      .catch(() => {
        // No backend reachable (local dev) → open with sample data.
        if (!cancelled) dispatch({ type: 'BOOT', user: account })
      })
    return () => {
      cancelled = true
    }
  }, [])

  const value = useMemo(() => {
    const actions = {
      // Returns { ok } or { ok:false, error } so the login screen can show it.
      login: async (password) => {
        try {
          const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ password }),
          })
          const data = await res.json()
          if (data && data.ok) {
            dispatch({ type: 'LOGIN' })
            loadRepairs(dispatch)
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
        dispatch({ type: 'ADD_REPAIR', repair }) // optimistic
        fetch('/api/repairs', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(repair),
        }).catch(() => {})
      },

      setRepairStatus: (id, status) => {
        const meta = STATUS_META[status] || { pill: 'gray', detail: status }
        dispatch({ type: 'SET_REPAIR_STATUS', id, status, meta }) // optimistic
        fetch(`/api/repairs/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ status, pill: meta.pill, detail: meta.detail }),
        }).catch(() => {})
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
