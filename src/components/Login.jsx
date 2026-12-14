import { useState } from 'react'
import { useApp } from '../store.jsx'
import Icon from './Icons.jsx'

// Sign-in screen. Single-user: Michael signs in with the shop password.
export default function Login() {
  const { actions } = useApp()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    const res = await actions.login(password)
    if (!res.ok) {
      setError(res.error || 'Incorrect password')
      setBusy(false)
      setPassword('')
    }
    // On success the app re-renders into the dashboard; no need to reset busy.
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-green-deep p-14 text-cream lg:flex">
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(circle at 85% 12%, rgba(184,146,74,0.14), transparent 45%)' }}
        />
        <div className="relative flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-gold/90 shadow-[0_0_0_4px_rgba(184,146,74,0.18)]">
            <Icon name="clock" size={16} className="text-green-deep" />
          </span>
          <span className="font-mono text-sm uppercase tracking-[0.16em] text-[#c8d4cd]">
            Michael's Dashboard
          </span>
        </div>

        <div className="relative">
          <h1 className="max-w-[14ch] font-serif text-6xl leading-[0.96] tracking-tight">
            Both businesses, one screen.
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-[#c8d4cd]">
            The watch shop and the rentals, side by side — the things that need your attention up top.
          </p>
        </div>

        <div className="relative flex gap-8 border-t border-[#2f4e42] pt-6 font-mono text-xs uppercase tracking-[0.12em] text-[#8ca398]">
          <span>Watch repair</span>
          <span>Rentals</span>
          <span>Private · secure</span>
        </div>
      </div>

      {/* Right sign-in panel */}
      <div className="flex flex-col justify-center bg-cream px-6 py-16 sm:px-16">
        <form onSubmit={submit} className="mx-auto w-full max-w-md">
          <div className="mb-2 flex items-center gap-2 lg:hidden">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-green-deep">
              <Icon name="clock" size={14} className="text-gold" />
            </span>
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-ink-mute">
              Michael's Dashboard
            </span>
          </div>

          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-mute">Welcome back</p>
          <h2 className="mt-2 font-serif text-4xl leading-tight text-ink">Sign in to your dashboard.</h2>
          <p className="mt-3 text-ink-soft">Enter the shop password to continue.</p>

          <label className="mt-8 block">
            <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-ink-mute">
              Password
            </span>
            <div className="flex items-center gap-2 rounded-lg border border-rule bg-surface px-3 py-2.5 focus-within:border-green/50">
              <Icon name="lock" size={16} className="shrink-0 text-ink-mute" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                autoComplete="current-password"
                placeholder="••••••••"
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-mute focus:outline-none"
              />
            </div>
          </label>

          {error && <p className="mt-3 text-[13px] text-[#8a3d26]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="mt-4 w-full rounded-lg bg-green px-3 py-2.5 text-sm font-medium text-cream transition hover:bg-green-deep disabled:opacity-60 focus-visible:focus-ring"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-mute">
            Private dashboard · authorized access only
          </p>
        </form>
      </div>
    </div>
  )
}
