import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@coaching/supabase/server'
import { sendMessageDigestEmail } from '../../../../lib/email/send-message-digest-email'
import { bearerMatches } from '../../../../lib/security'

// Shared by GET (Vercel Cron invokes with GET + auto Bearer CRON_SECRET)
// and POST (manual recovery). Mirrors the other cron routes' auth pattern.
async function handleDigest(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  const authHeader = req.headers.get('authorization')
  if (!bearerMatches(authHeader, cronSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const serviceClient = createServiceRoleClient()

    const since = new Date(Date.now() - 50 * 60 * 1000).toISOString()
    const { data: messages, error: messagesError } = await serviceClient
      .from('messages')
      .select('content, sender_id, recipient_id')
      .is('read_at', null)
      .gt('created_at', since)

    if (messagesError) {
      console.error('MESSAGE DIGEST LOOKUP FAILED', messagesError)
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }

    const rows = messages ?? []
    if (rows.length === 0) {
      return NextResponse.json({ ok: true, digested: 0 })
    }

    // Resolve all involved users in one query.
    const userIds = Array.from(
      new Set(rows.flatMap((m) => [m.recipient_id, m.sender_id]))
    )
    const { data: users, error: usersError } = await serviceClient
      .from('platform_users')
      .select('id, role_type, email, full_name')
      .in('id', userIds)

    if (usersError) {
      console.error('MESSAGE DIGEST USER LOOKUP FAILED', usersError)
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }

    const userMap = new Map((users ?? []).map((u) => [u.id, u]))

    // Group items per coach/assistant recipient.
    const groups = new Map<
      string,
      { to: string; recipientName: string; items: { senderName: string; preview: string }[] }
    >()

    for (const m of rows) {
      const recipient = userMap.get(m.recipient_id)
      if (!recipient) continue
      if (recipient.role_type !== 'coach' && recipient.role_type !== 'assistant') continue
      if (!recipient.email) continue

      const senderName = userMap.get(m.sender_id)?.full_name ?? 'Someone'
      const preview =
        m.content.length > 100 ? `${m.content.slice(0, 100)}…` : m.content

      let group = groups.get(m.recipient_id)
      if (!group) {
        group = { to: recipient.email, recipientName: recipient.full_name, items: [] }
        groups.set(m.recipient_id, group)
      }
      group.items.push({ senderName, preview })
    }

    for (const group of groups.values()) {
      if (group.items.length >= 1) {
        await sendMessageDigestEmail(group)
      }
    }

    return NextResponse.json({ ok: true, digested: groups.size })
  } catch (err) {
    console.error('MESSAGE DIGEST EXCEPTION', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const GET = handleDigest
export const POST = handleDigest
