import { useState } from 'react'
import { AppProvider, useApp } from './store.jsx'
import { canSee, homeRoute } from './data/nav.js'
import Login from './components/Login.jsx'
import Sidebar from './components/Sidebar.jsx'
import Topbar from './components/Topbar.jsx'
import Toast from './components/Toast.jsx'

import OwnerDashboard from './pages/OwnerDashboard.jsx'
import Watches from './pages/Watches.jsx'
import Rentals from './pages/Rentals.jsx'
import Customers from './pages/Customers.jsx'
import Finances from './pages/Finances.jsx'
import Activity from './pages/Activity.jsx'
import RepairIntake from './pages/RepairIntake.jsx'

function Router() {
  const { state } = useApp()
  const role = state.user.role
  // Guard: fall back to the role's home if it can't open the current route.
  const route = canSee(role, state.route) ? state.route : homeRoute(role)

  switch (route) {
    case 'dashboard':
      return <OwnerDashboard />
    case 'watches':
      return <Watches />
    case 'intake':
      return <RepairIntake />
    case 'customers':
      return <Customers />
    case 'rentals':
      return <Rentals />
    case 'finances':
      return <Finances />
    case 'activity':
      return <Activity />
    default:
      return <Rentals />
  }
}

function Shell() {
  const { state } = useApp()
  const [navOpen, setNavOpen] = useState(false)

  const diagBanner = state.diag ? (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999, background: state.diag.authRequired ? '#14532d' : '#9b1c1c', color: '#fff', fontFamily: 'ui-monospace, monospace', fontSize: 12, fontWeight: 600, padding: '6px 12px', textAlign: 'center' }}>
      DIAGNOSTIC — login required: {String(state.diag.authRequired)} · server passwords → admin:{String(state.diag.slots?.admin)} owner:{String(state.diag.slots?.owner)} staff:{String(state.diag.slots?.staff)}
    </div>
  ) : null

  if (state.booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-cream">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-mute">
          Loading…
        </span>
      </div>
    )
  }

  if (!state.user) return (<>{diagBanner}<Login /></>)

  return (
    <>
    {diagBanner}
    <div className="flex h-screen overflow-hidden bg-cream">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setNavOpen(true)} />
        <main className="scroll-thin flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <Router />
          </div>
        </main>
      </div>
      <Toast />
    </div>
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
