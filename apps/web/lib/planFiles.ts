import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import type { PlanFile } from './dayMenus'

export async function sessionToken(): Promise<string> {
  const { data } = await createSupabaseBrowserClient().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Session expired. Refresh and try again.')
  return token
}

/** Uploads a file into the plan's private folder. Linking it in `plans.content` is the caller's job. */
export async function uploadPlanFile(planId: string, file: File): Promise<PlanFile> {
  const token = await sessionToken()
  const urlRes = await fetch('/api/plans/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan_id: planId, filename: file.name, content_type: file.type, size: file.size }),
  })
  if (!urlRes.ok) throw new Error((await urlRes.json().catch(() => ({}))).error ?? 'Could not start upload.')
  const { signed_url, path } = (await urlRes.json()) as { signed_url: string; path: string }
  const put = await fetch(signed_url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
  if (!put.ok) throw new Error('Upload failed. Try again.')
  return { path, filename: file.name, content_type: file.type, size: file.size }
}
