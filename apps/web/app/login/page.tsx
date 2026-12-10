'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import s from './auth.module.css'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const supabase = createSupabaseBrowserClient()
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
      if (authError) {
        setError('Invalid email or password.')
      } else {
        router.push('/dashboard')
        router.refresh()
      }
    } catch {
      setError('Invalid email or password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className={s.page}>
      <form onSubmit={handleSubmit} className={s.form}>
        <div className={s.brand}>CoachOS</div>
        <h1 className={s.title}>Sign in</h1>
        {error && (
          <p role="alert" className={`${s.error} bad`}>
            {error}
          </p>
        )}
        <label className={s.field}>
          Email
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </label>
        <label className={s.field}>
          Password
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        <button type="submit" className={`b main ${s.submit}`} disabled={loading}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
        <div className={s.alt}>
          New coach?{' '}
          <a href="/signup" className="tap">
            Create an account
          </a>
        </div>
      </form>
    </main>
  )
}
