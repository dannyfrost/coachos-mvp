export type UserStatus = 'pending' | 'active' | 'paused' | 'suspended' | 'banned' | 'deactivated'
export type FlashStatus = 'green' | 'yellow' | 'red'
export type SubStatus = 'active' | 'expired' | 'overdue'
export type SortKey = 'name' | 'last_log' | 'subscription'

export interface ClientRow {
  id: string
  onboarding_completed: boolean
  created_at: string
  platform_users: {
    full_name: string
    email: string
    status: UserStatus
  } | null
  flash?: {
    status: FlashStatus
    last_log_at: string | null
    computed_at: string | null
  }
  subscription?: {
    status: SubStatus
    end_date: string | null
    start_date: string | null
  }
  expiringSoon?: boolean
  assistantName: string | null
}

export const HEALTH_LABEL: Record<FlashStatus, string> = { green: 'On track', yellow: 'Needs attention', red: 'At risk' }

type ClientRecord = Pick<ClientRow, 'id' | 'onboarding_completed' | 'created_at' | 'platform_users'>
type SubRecord = { client_id: string; status: string; start_date: string | null; end_date: string | null }
type FlashRecord = { client_id: string; status: string; last_log_at: string | null; computed_at: string | null }
type StaffRecord = { client_id: string; platform_users: unknown }

/** Joins each client to its newest subscription, newest flash card and first assigned assistant. */
export function buildRoster(
  clients: ClientRecord[],
  subs: SubRecord[],
  flash: FlashRecord[],
  staff: StaffRecord[],
  now: Date,
): ClientRow[] {
  const threshold = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10)

  const subByClient = new Map<string, SubRecord>()
  for (const s of [...subs].sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''))) {
    if (!subByClient.has(s.client_id)) subByClient.set(s.client_id, s)
  }
  const flashByClient = new Map<string, FlashRecord>()
  for (const f of flash) {
    const seen = flashByClient.get(f.client_id)
    if (!seen || (f.computed_at ?? '') > (seen.computed_at ?? '')) flashByClient.set(f.client_id, f)
  }
  const staffByClient = new Map<string, string>()
  for (const a of staff) {
    const name = (a.platform_users as { full_name: string } | null)?.full_name
    if (name && !staffByClient.has(a.client_id)) staffByClient.set(a.client_id, name)
  }

  return clients.map((c) => {
    const sub = subByClient.get(c.id)
    const fc = flashByClient.get(c.id)
    return {
      id: c.id,
      onboarding_completed: c.onboarding_completed,
      created_at: c.created_at,
      platform_users: c.platform_users,
      flash: fc
        ? { status: fc.status as FlashStatus, last_log_at: fc.last_log_at, computed_at: fc.computed_at }
        : undefined,
      subscription: sub
        ? { status: sub.status as SubStatus, end_date: sub.end_date, start_date: sub.start_date }
        : undefined,
      expiringSoon: !!sub && sub.status !== 'expired' && sub.status !== 'overdue' && !!sub.end_date && sub.end_date <= threshold,
      assistantName: staffByClient.get(c.id) ?? null,
    }
  })
}

export function sortRows(rows: ClientRow[], key: SortKey): ClientRow[] {
  const name = (c: ClientRow) => c.platform_users?.full_name ?? ''
  return [...rows].sort((a, b) => {
    if (key === 'last_log') return (b.flash?.last_log_at ?? '').localeCompare(a.flash?.last_log_at ?? '')
    if (key === 'subscription') {
      return (
        (a.subscription?.status ?? 'z').localeCompare(b.subscription?.status ?? 'z') ||
        (a.subscription?.end_date ?? 'z').localeCompare(b.subscription?.end_date ?? 'z')
      )
    }
    return name(a).localeCompare(name(b))
  })
}

// UTC calendar days, so server and browser render the same text.
export function lastLogLabel(iso: string | null | undefined, now: Date): string {
  if (!iso) return 'Never'
  const day = (d: Date) => Math.floor(d.getTime() / 86400000)
  const n = day(now) - day(new Date(iso))
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`
}

export function subLabel(c: ClientRow, now: Date): string {
  const s = c.subscription
  if (!s) return ''
  const word = c.expiringSoon ? 'Expiring' : s.status === 'expired' ? 'Expired' : s.status === 'overdue' ? 'Overdue' : 'Active to'
  if (!s.end_date) return s.status === 'active' ? 'Active' : word
  const end = new Date(s.end_date)
  const date = end.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: end.getUTCFullYear() === now.getUTCFullYear() ? undefined : 'numeric',
    timeZone: 'UTC',
  })
  return `${word} ${date}`
}
