'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import s from '../login/auth.module.css'

export default function SignupPage() {
  const router = useRouter()
  const [fullName, setFullName] = useState('')
  const [workspaceName, setWorkspaceName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          full_name: fullName,
          workspace_name: workspaceName,
          invite_code: inviteCode,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        setError(body.error || 'Signup failed. Please try again.')
        setLoading(false)
        return
      }

      const supabase = createSupabaseBrowserClient()
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) {
        router.push('/login')
        return
      }
      router.push('/dashboard')
      router.refresh()
    } catch {
      setError('Signup failed. Please try again.')
      setLoading(false)
    }
  }

  return (
    <main className={s.page}>
      <form onSubmit={handleSubmit} className={s.form}>
        <div className={s.brand}>CoachOS</div>
        <h1 className={s.title}>Create your coach account</h1>
        {error && (
          <p role="alert" className={`${s.error} bad`}>
            {error}
          </p>
        )}
        <label className={s.field}>
          Full name
          <input
            type="text"
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
          />
        </label>
        <label className={s.field}>
          Workspace name
          <input
            type="text"
            value={workspaceName}
            onChange={e => setWorkspaceName(e.target.value)}
            required
            minLength={2}
            maxLength={50}
          />
        </label>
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
            minLength={8}
            autoComplete="new-password"
          />
        </label>
        <label className={s.field}>
          Invitation code
          <input
            type="text"
            value={inviteCode}
            onChange={e => setInviteCode(e.target.value)}
            required
          />
        </label>
        <button type="submit" className={`b main ${s.submit}`} disabled={loading}>
          {loading ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </main>
  )
}
