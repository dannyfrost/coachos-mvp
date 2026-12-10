/** Pure date and preview text for the message list and the chat. */

const DAY_MS = 86_400_000

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function date(d: Date, now: Date): string {
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

export function listTime(iso: string | null, now = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  return startOfDay(d) === startOfDay(now) ? clock(iso) : date(d, now)
}

export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  // Rounded, so a 23 or 25 hour daylight-saving day still counts as one.
  const ago = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : date(d, now)
}

/** Marks the first message of each day (oldest first) with its label. */
export function withDays<M extends { created_at: string }>(messages: M[], now = new Date()) {
  let previous = ''
  return messages.map(message => {
    const label = dayLabel(message.created_at, now)
    const day = label === previous ? null : label
    previous = label
    return { message, day }
  })
}

/** A photo message has empty content. */
export function preview(content: string | null, at: string | null): string {
  if (!at) return 'No messages yet'
  return content || 'Photo'
}
