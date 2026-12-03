import { NextRequest, NextResponse } from 'next/server'
import { createAnonServerClient, createUserClient } from '@coaching/supabase/auth-server'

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
      !auth
    ) {
      return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 })
    }

    // 4. Upsert via user client so RLS insert check (user_id = auth.uid()) passes
    const db = createUserClient(token)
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
