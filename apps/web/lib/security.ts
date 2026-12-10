// Server-only helpers for API routes (imports node crypto).
import { createHash, timingSafeEqual } from 'crypto'

const digest = (s: string) => createHash('sha256').update(s).digest()

/** Constant-time compare. Fails closed when no secret is configured. */
export function secretEquals(supplied: string | null | undefined, expected: string | undefined): boolean {
  return !!expected && typeof supplied === 'string' && timingSafeEqual(digest(supplied), digest(expected))
}

export function bearerMatches(authHeader: string | null, secret: string | undefined): boolean {
  return !!authHeader?.startsWith('Bearer ') && secretEquals(authHeader.slice(7), secret)
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
/** {coach}/{client}/{file}; the file may not be "." or "..". */
export const STORAGE_PATH_REGEX = new RegExp(`^(${UUID})/(${UUID})/(?!\\.{1,2}$)([a-zA-Z0-9._-]{1,255})$`)

const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'web.push.apple.com']
const PUSH_SUFFIXES = ['.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com']

/** The server POSTs to this URL, so only real browser push services are allowed. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    return (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      (PUSH_HOSTS.includes(u.hostname) || PUSH_SUFFIXES.some((s) => u.hostname.endsWith(s)))
    )
  } catch {
    return false
  }
}

type Subscription = { user_id: string; p256dh: string; auth: string }

/**
 * An endpoint may move to another account only from the same browser, which
 * is the only holder of its keys. Knowing the endpoint alone is not enough.
 */
export function canClaimSubscription(existing: Subscription | null, next: Subscription): boolean {
  return (
    !existing ||
    existing.user_id === next.user_id ||
    (secretEquals(next.p256dh, existing.p256dh) && secretEquals(next.auth, existing.auth))
  )
}

export const EXPO_TOKEN_REGEX = /^Expo(nent)?PushToken\[[^\]\s]+\]$/

export function clientIp(headers: Headers): string {
  return headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
}

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> }

/**
 * True when the caller is over `max` hits in the window. `db` must be the
 * service-role client. Fails open so a database hiccup cannot lock everyone out.
 */
export async function overLimit(db: unknown, key: string, max: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await (db as Rpc).rpc('rate_limit_hit', {
    p_key: digest(key).toString('hex'),
    p_max: max,
    p_window_seconds: windowSeconds,
  })
  if (error) {
    console.error('RATE LIMIT CHECK FAILED', error)
    return false
  }
  return data === false
}
