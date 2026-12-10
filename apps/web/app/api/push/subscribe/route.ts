import { NextRequest, NextResponse } from 'next/server'
import { createAnonServerClient } from '@coaching/supabase/auth-server'
import { createServiceRoleClient } from '@coaching/supabase/server'
import { isAllowedPushEndpoint, canClaimSubscription } from '../../../../lib/security'

export async function POST(req: NextRequest) {
  try {
    // 1. Bearer token
    const authHeader = req.headers.get('authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const token = authHeader.slice(7)

    // 2. Validate token
    const anonClient = createAnonServerClient()
    const {
      data: { user },
      error: authError,
    } = await anonClient.auth.getUser(token)
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 3. Parse body
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
    }
    const b = (body ?? {}) as Record<string, unknown>
    const endpoint = b.endpoint
    const p256dh = b.p256dh
    const auth = b.auth
    if (
      typeof endpoint !== 'string' ||
      !endpoint ||
      typeof p256dh !== 'string' ||
      !p256dh ||
      typeof auth !== 'string' ||
      !auth ||
      !isAllowedPushEndpoint(endpoint)
    ) {
      return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 })
    }

    // 4. Service role: a browser that changes accounts keeps its endpoint, and
    // the row must move to the caller instead of staying with the old user.
    const db = createServiceRoleClient()
    const { data: existing, error: lookupError } = await db
      .from('push_subscriptions')
      .select('user_id, p256dh, auth')
      .eq('endpoint', endpoint)
      .maybeSingle()
    if (lookupError) {
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
    if (!canClaimSubscription(existing, { user_id: user.id, p256dh, auth })) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const { error: upsertError } = await db
      .from('push_subscriptions')
      .upsert(
        {
          user_id: user.id,
          endpoint,
          p256dh,
          auth,
          user_agent: req.headers.get('user-agent'),
        },
        { onConflict: 'endpoint' }
      )

    if (upsertError) {
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
