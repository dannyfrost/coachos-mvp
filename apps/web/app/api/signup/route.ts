import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@coaching/supabase/server'
import { validateSignupBody, extractInviteCode, checkInviteCode } from '../../../lib/signup-validation'
import { overLimit, clientIp } from '../../../lib/security'

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch (_e) {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  // Slows down guessing of the invite code.
  if (await overLimit(createServiceRoleClient(), `signup:${clientIp(req.headers)}`, 10, 3600)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  // T1-21 invitation gate. Must run before any Supabase Auth or account
  // operation. Fails closed when SIGNUP_INVITE_CODE is not configured.
  // The code is server-only: never logged, never echoed in any response.
  const expectedCode = process.env.SIGNUP_INVITE_CODE
  const suppliedCode = extractInviteCode(body)
  if (!checkInviteCode(suppliedCode, expectedCode)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const validation = validateSignupBody(body)
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  const { email, password, full_name, workspace_name } = validation.data
  const supabase = createServiceRoleClient()

  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })

  if (authError || !authData.user) {
    // Generic response only — auth error detail stays in server logs (T1-21).
    if (authError) {
      console.error('signup auth createUser failed: ' + authError.message)
    }
    return NextResponse.json({ error: 'Signup failed' }, { status: 422 })
  }

  const userId = authData.user.id

  const { error: profileError } = await supabase
    .from('platform_users')
    .insert({ id: userId, email, full_name, role_type: 'coach', status: 'active', email_verified: true })

  if (profileError) {
    const { error: deleteError } = await supabase.auth.admin.deleteUser(userId)
    if (deleteError) {
      // Orphan UUID stays in server logs only — never in the response (T1-21).
      console.error('ORPHAN AUTH USER — manual cleanup required: ' + userId)
    }
    return NextResponse.json({ error: 'Profile creation failed' }, { status: 500 })
  }

  // CASCADE CONFIRMED: deleteUser → platform_users cascade → coaches cascade
  const { error: coachError } = await supabase
    .from('coaches')
    .insert({ id: userId, workspace_name, timezone: 'UTC' })

  if (coachError) {
    const { error: deleteError } = await supabase.auth.admin.deleteUser(userId)
    if (deleteError) {
      // Orphan UUID stays in server logs only — never in the response (T1-21).
      console.error('ORPHAN AUTH USER — manual cleanup required: ' + userId)
    }
    return NextResponse.json({ error: 'Coach profile creation failed' }, { status: 500 })
  }

  return NextResponse.json({ id: userId, email }, { status: 201 })
}
