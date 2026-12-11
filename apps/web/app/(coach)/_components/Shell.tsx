'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  Users,
  FileText,
  MessageSquare,
  Bell,
  UsersRound,
  BarChart3,
  Settings,
  MoreHorizontal,
  Sun,
  Moon,
  LogOut,
  type LucideIcon,
} from 'lucide-react'
import { T, font } from '../../../lib/design-system'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'

type NavItem = {
  id: string
  label: string
  href: string
  Icon: LucideIcon
  soon?: boolean
}

const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Today', href: '/dashboard', Icon: LayoutDashboard },
  { id: 'clients', label: 'Clients', href: '/clients', Icon: Users },
  { id: 'messages', label: 'Messages', href: '/messages', Icon: MessageSquare },
  { id: 'alerts', label: 'Alerts', href: '/alerts', Icon: Bell },
  { id: 'plans', label: 'Plans', href: '/plans', Icon: FileText },
  { id: 'reports', label: 'Reports', href: '/reports', Icon: BarChart3 },
  { id: 'team', label: 'Team', href: '/team', Icon: UsersRound },
  { id: 'settings', label: 'Settings', href: '/settings', Icon: Settings },
]

// <768px bottom bar: a tight subset of NAV, relabeled for a thumb-width tab bar.
const BOTTOM_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Today', href: '/dashboard', Icon: LayoutDashboard },
  { id: 'clients', label: 'Clients', href: '/clients', Icon: Users },
  { id: 'messages', label: 'Inbox', href: '/messages', Icon: MessageSquare },
  { id: 'alerts', label: 'Alerts', href: '/alerts', Icon: Bell },
]

// Remaining NAV entries, reached via the bottom bar's "More" sheet.
const MORE_NAV: NavItem[] = NAV.filter((item) => !BOTTOM_NAV.some((b) => b.id === item.id))

const ICON_SIZE = 18

function UnreadBadge({ n, overlay = false }: { n: number; overlay?: boolean }) {
  if (n <= 0) return null
  return (
    <span
      style={{
        ...(overlay
          ? { position: 'absolute', top: 6, right: '50%', marginRight: -18 }
          : {}),
        minWidth: 18,
        height: 18,
        padding: '0 5px',
        borderRadius: 9,
        background: T.red,
        color: '#fff',
        fontSize: 10,
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: font.body,
        lineHeight: 1,
      }}
    >
      {n > 99 ? '99+' : n}
    </span>
  )
}

export function Shell({
  coachId,
  coachName,
  workspaceName,
  initialUnread,
  children,
}: {
  coachId: string
  coachName: string
  workspaceName: string
  initialUnread: number
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [night, setNight] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [unread, setUnread] = useState(initialUnread)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setMoreOpen(false)
  }, [pathname])

  // Re-applied, not just read: a hydration mismatch makes React rebuild <html> without data-theme.
  useEffect(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem('theme')
    } catch {}
    const isNight = saved ? saved === 'night' : window.matchMedia('(prefers-color-scheme: dark)').matches
    if (isNight) document.documentElement.dataset.theme = 'night'
    setNight(isNight)
  }, [])

  function toggleTheme() {
    const next = !night
    setNight(next)
    document.documentElement.dataset.theme = next ? 'night' : 'day'
    try {
      localStorage.setItem('theme', next ? 'night' : 'day')
    } catch {}
  }

  // Live unread count: re-count from the server. Called on mount, on every
  // navigation (so opening a thread and marking it read updates the badge),
  // and whenever a realtime INSERT arrives.
  const refreshUnread = useCallback(async () => {
    const supabase = createSupabaseBrowserClient()
    const { count } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('recipient_id', coachId)
      .is('read_at', null)
    if (typeof count === 'number') setUnread(count)
  }, [coachId])

  // Recount on navigation, and when a conversation reports that it marked messages read.
  useEffect(() => {
    refreshUnread()
    window.addEventListener('messages-read', refreshUnread)
    return () => window.removeEventListener('messages-read', refreshUnread)
  }, [pathname, refreshUnread])

  // Realtime: a new message addressed to this coach bumps the badge + toasts.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient()
    const channel = supabase
      .channel(`coach-msgs-${coachId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `recipient_id=eq.${coachId}`,
        },
        (payload) => {
          refreshUnread()
          const row = payload.new as { content?: string }
          const text = row?.content
            ? row.content.length > 80
              ? `${row.content.slice(0, 80)}…`
              : row.content
            : 'New message'
          setToast(text)
          if (toastTimer.current) clearTimeout(toastTimer.current)
          toastTimer.current = setTimeout(() => setToast(null), 4500)
        }
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [coachId, refreshUnread])

  useEffect(() => {
    function handleResize() {
      if (window.innerWidth >= 768) {
        setMoreOpen(false)
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const title = pathname.startsWith('/clients/')
    ? 'Client Profile'
    : pathname.startsWith('/clients')
      ? 'Clients'
      : pathname.startsWith('/plans')
        ? 'Plans'
        : pathname.startsWith('/messages')
          ? 'Messages'
          : pathname.startsWith('/alerts')
            ? 'Alerts'
            : pathname.startsWith('/settings')
              ? 'Settings'
              : pathname.startsWith('/team')
                ? 'Team'
                : pathname.startsWith('/reports')
                  ? 'Reports'
                  : 'Today'

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient()
    // Stop this browser receiving this account's pushes; never block sign-out.
    try {
      const registration = await navigator.serviceWorker?.getRegistration()
      await (await registration?.pushManager.getSubscription())?.unsubscribe()
    } catch {}
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <div
      className={`shell-root${pathname.startsWith('/messages/') ? ' shell-chat' : ''}`}
      style={{ display: 'flex', flexDirection: 'column', background: T.surface, fontFamily: font.body }}
    >
      <nav className="topnav" aria-label="Main">
        <span className="topnav-brand" title={`${workspaceName} · ${coachName}`}>
          <i className="topnav-mark" aria-hidden />
          CoachOS
        </span>
        <div className="topnav-links">
          {NAV.filter((n) => !['team', 'settings'].includes(n.id)).map((item) => (
            <a key={item.id} href={item.href} aria-current={pathname.startsWith(item.href) ? 'page' : undefined}>
              <item.Icon size={16} strokeWidth={2.2} aria-hidden />
              {item.label}
              {item.id === 'messages' && <UnreadBadge n={unread} />}
            </a>
          ))}
        </div>
        <div className="topnav-right">
          {NAV.filter((n) => ['team', 'settings'].includes(n.id)).map((item) => (
            <a key={item.id} href={item.href} aria-current={pathname.startsWith(item.href) ? 'page' : undefined} title={item.label} aria-label={item.label}>
              <item.Icon size={17} strokeWidth={2.2} aria-hidden />
            </a>
          ))}
          <button type="button" onClick={toggleTheme} title={night ? 'Day mode' : 'Night mode'} aria-label={night ? 'Day mode' : 'Night mode'}>
            {night ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
          </button>
          <span className="topnav-sep" aria-hidden />
          <span className="topnav-me" title={`${coachName} · ${workspaceName}`}>
            <i aria-hidden>{coachName.charAt(0)}</i>
            <span>{coachName}</span>
          </span>
          <button type="button" onClick={handleSignOut} title="Sign out" aria-label="Sign out">
            <LogOut size={17} aria-hidden />
          </button>
        </div>
      </nav>

      <nav
        className="shell-bottombar shell-bar"
        style={{ alignItems: 'stretch' }}
      >
        {BOTTOM_NAV.map((item) => {
          const active = pathname.startsWith(item.href)
          return (
            <a
              key={item.id}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              style={{
                position: 'relative',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                textDecoration: 'none',
              }}
            >
              <item.Icon size={20} color={active ? T.primary : T.onSurfaceVar} strokeWidth={active ? 2.4 : 2} />
              {item.id === 'messages' && <UnreadBadge n={unread} overlay />}
              <span
                style={{
                  fontFamily: font.body,
                  fontSize: 10,
                  fontWeight: active ? 700 : 500,
                  color: active ? T.primary : T.onSurfaceVar,
                }}
              >
                {item.label}
              </span>
            </a>
          )
        })}
        <button
          onClick={() => setMoreOpen((v) => !v)}
          aria-label="More"
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
          }}
        >
          <MoreHorizontal size={20} color={moreOpen ? T.primary : T.onSurfaceVar} strokeWidth={2} />
          <span
            style={{
              fontFamily: font.body,
              fontSize: 10,
              fontWeight: moreOpen ? 700 : 500,
              color: moreOpen ? T.primary : T.onSurfaceVar,
            }}
          >
            More
          </span>
        </button>
      </nav>

      <div
        className={`shell-overlay-more${moreOpen ? ' is-open' : ''}`}
        onClick={() => setMoreOpen(false)}
      />
      {moreOpen && (
        <div
          className="shell-sheet shell-bar"
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 'var(--bottombar)',
            zIndex: 41,
            borderRadius: '10px 10px 0 0',
            padding: '8px 8px 4px',
          }}
        >
          {MORE_NAV.map((item) => {
            const active = pathname.startsWith(item.href)
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className="tap"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  borderRadius: 6,
                  background: active ? T.primaryLight : 'transparent',
                  textDecoration: 'none',
                }}
              >
                <item.Icon size={ICON_SIZE} color={active ? T.primary : T.onSurfaceVar} strokeWidth={active ? 2.4 : 2} />
                <span
                  style={{
                    fontFamily: font.body,
                    fontSize: 14,
                    fontWeight: active ? 700 : 500,
                    color: active ? T.primary : T.onSurfaceVar,
                  }}
                >
                  {item.label}
                </span>
              </a>
            )
          })}
          <button type="button" className="b" style={{ margin: 8 }} onClick={toggleTheme}>{night ? 'Day' : 'Night'}</button>
          <button type="button" className="b" style={{ margin: 8 }} onClick={handleSignOut}>Sign out</button>
        </div>
      )}

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
        <div className="shell-topbar shell-bar" style={{ alignItems: 'center', flexShrink: 0 }}>
          <h1 style={{ margin: 0, fontWeight: 800, fontSize: 18, color: T.onSurface }}>{title}</h1>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{children}</div>
      </div>

      {toast && (
        <div
          role="status"
          onClick={() => {
            setToast(null)
            router.push('/messages')
          }}
          style={{
            position: 'fixed',
            right: 20,
            bottom: 'calc(var(--bottombar) + 20px)', // clears the safe-area-padded bottom bar
            zIndex: 60,
            maxWidth: 320,
            background: T.onSurface,
            color: T.white,
            borderRadius: 10,
            padding: '12px 14px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
            cursor: 'pointer',
            fontFamily: font.body,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 2 }}>New message</div>
          <div style={{ fontSize: 12, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {toast}
          </div>
        </div>
      )}
    </div>
  )
}
