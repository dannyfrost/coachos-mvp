'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Paperclip } from 'lucide-react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { T, font, Btn } from '../../../../../lib/design-system'

export type MessageRow = {
  id: string
  sender_id: string
  recipient_id: string
  content: string
  image_path: string | null
  read_at: string | null
  created_at: string
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString([], { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })
}

// Swaps a stored tenant-media key for a short-lived signed URL via the same
// /api/storage/signed-download-url endpoint the mobile app uses.
function ChatImage({ path, token }: { path: string; token: string | null }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!token) return
    let alive = true
    ;(async () => {
      try {
        const res = await fetch('/api/storage/signed-download-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ path }),
        })
        if (!res.ok) throw new Error(String(res.status))
        const body = (await res.json()) as { signed_url?: string }
        if (alive && body.signed_url) setUrl(body.signed_url)
        else if (alive) setFailed(true)
      } catch {
        if (alive) setFailed(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [path, token])

  if (failed) return <div style={{ fontSize: 12, color: T.muted, padding: 8 }}>Photo unavailable</div>
  if (!url)
    return <div style={{ width: 200, height: 200, borderRadius: 10, background: T.surfaceLow }} aria-label="Loading photo" />
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="Shared photo" style={{ width: 200, height: 200, objectFit: 'cover', borderRadius: 10, display: 'block' }} />
}

export default function ConversationClient({
  participantId,
  participantName,
  currentUserId,
  initialMessages,
}: {
  participantId: string
  participantName: string
  currentUserId: string
  initialMessages: MessageRow[]
}) {
  const router = useRouter()
  const [messages, setMessages] = useState(initialMessages)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [attaching, setAttaching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasMore, setHasMore] = useState(initialMessages.length >= 50)
  const [token, setToken] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const markedRef = useRef(new Set<string>())
  // Messages that arrived while the page was open; history never animates.
  const arrivedRef = useRef(new Set<string>())

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [])

  // Signed-URL endpoints authenticate by Bearer token, so grab the access token.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient()
    supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null))
  }, [])

  useEffect(() => {
    const unread = messages.filter(m => m.recipient_id === currentUserId && !m.read_at && !markedRef.current.has(m.id))
    if (unread.length === 0) return
    const supabase = createSupabaseBrowserClient()
    // A Supabase call is only sent once it is awaited or `then`ed.
    Promise.all(
      unread.map(async m => {
        markedRef.current.add(m.id)
        const { error: markError } = await supabase.rpc('mark_message_read', { p_message_id: m.id })
        if (markError) markedRef.current.delete(m.id)
      }),
    ).then(() => {
      window.dispatchEvent(new Event('messages-read')) // the Shell recounts its badge
      router.refresh() // drops the cached unread counts on other pages
    })
  }, [messages, currentUserId, router])

  async function handleSend(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    setSending(true)
    setError(null)
    const supabase = createSupabaseBrowserClient()
    const { data, error: sendError } = await supabase.rpc('send_message', {
      p_recipient_id: participantId,
      p_content: draft,
    })
    setSending(false)
    if (sendError || !data || data.length === 0) {
      setError('Could not send message. Try again.')
      return
    }
    arrivedRef.current.add((data[0] as MessageRow).id)
    setMessages(prev => [...prev, data[0] as MessageRow])
    setDraft('')
    setTimeout(() => bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 50)
  }

  async function handleAttach(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-picking the same file later
    if (!file || attaching || sending) return

    setAttaching(true)
    setError(null)
    try {
      const supabase = createSupabaseBrowserClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        setError('Could not attach photo. Try again.')
        return
      }

      const contentType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      const ext = contentType === 'image/png' ? 'png' : 'jpeg'
      // tenant-media path is {coachId}/{clientId}/{file}; coach is the sender.
      const path = `${currentUserId}/${participantId}/${Date.now()}_chat.${ext}`

      const urlRes = await fetch('/api/storage/signed-upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ path, content_type: contentType, size: file.size }),
      })
      if (!urlRes.ok) throw new Error(`signed-upload-url ${urlRes.status}`)
      const { signed_url, path: confirmedPath } = (await urlRes.json()) as { signed_url: string; path: string }

      const putRes = await fetch(signed_url, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file })
      if (!putRes.ok) throw new Error(`photo PUT ${putRes.status}`)

      const { data, error: sendError } = await supabase.rpc('send_message', {
        p_recipient_id: participantId,
        p_content: '',
        p_image_path: confirmedPath,
      })
      if (sendError || !data || data.length === 0) {
        setError('Could not send photo. Try again.')
        return
      }
      arrivedRef.current.add((data[0] as MessageRow).id)
      setMessages(prev => [...prev, data[0] as MessageRow])
      setTimeout(() => bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 50)
    } catch {
      setError('Could not send photo. Try again.')
    } finally {
      setAttaching(false)
    }
  }

  async function handleLoadOlder() {
    if (messages.length === 0) return
    setLoadingOlder(true)
    const supabase = createSupabaseBrowserClient()
    const cursor = messages[0].created_at
    const { data, error: loadError } = await supabase.rpc('get_conversation', {
      p_participant_id: participantId,
      p_cursor: cursor,
    })
    setLoadingOlder(false)
    if (loadError) return
    const older = (data ?? []) as MessageRow[]
    setHasMore(older.length >= 50)
    setMessages(prev => [...[...older].reverse(), ...prev])
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '14px 28px', borderBottom: `1px solid ${T.border}`, background: T.white }}>
        <a href="/messages" style={{ fontSize: 12, color: T.primary, textDecoration: 'none', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ArrowLeft size={14} aria-hidden />
          Back to Messages
        </a>
        <div style={{ fontFamily: font.heading, fontWeight: 800, fontSize: 16, color: T.onSurface, marginTop: 4 }}>{participantName}</div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {hasMore && (
          <button
            onClick={handleLoadOlder}
            disabled={loadingOlder}
            style={{
              alignSelf: 'center',
              background: 'none',
              border: 'none',
              color: T.primary,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              marginBottom: 8,
            }}
          >
            {loadingOlder ? 'Loading…' : 'Load older messages'}
          </button>
        )}

        {messages.map(m => {
          const isMine = m.sender_id === currentUserId
          return (
            <div key={m.id} className={arrivedRef.current.has(m.id) ? 'enter' : undefined} style={{ display: 'flex', justifyContent: isMine ? 'flex-end' : 'flex-start' }}>
              <div
                style={{
                  maxWidth: '60%',
                  background: isMine ? T.primary : T.surfaceLow,
                  color: isMine ? '#fff' : T.onSurface,
                  borderRadius: 8,
                  padding: m.image_path ? 4 : '9px 14px',
                }}
              >
                {m.image_path && <ChatImage path={m.image_path} token={token} />}
                {m.content && (
                  <div style={{ fontSize: 13, lineHeight: 1.5, padding: m.image_path ? '6px 10px 2px' : 0 }}>{m.content}</div>
                )}
                <div style={{ fontSize: 10, opacity: 0.7, marginTop: 3, textAlign: 'right', padding: m.image_path ? '0 8px 4px' : 0 }}>{fmtTime(m.created_at)}</div>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSend} style={{ padding: '16px 28px', borderTop: `1px solid ${T.border}`, background: T.white, display: 'flex', gap: 10, alignItems: 'center' }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg"
          onChange={handleAttach}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={attaching || sending}
          aria-label="Attach photo"
          style={{
            width: 38,
            height: 38,
            flexShrink: 0,
            borderRadius: 8,
            border: 'none',
            background: T.surfaceLow,
            color: T.muted,
            cursor: attaching ? 'default' : 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Paperclip size={18} aria-hidden />
        </button>
        <input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Type a message..."
          style={{
            flex: 1,
            padding: '10px 14px',
            borderRadius: 8,
            border: 'none',
            background: T.surfaceLow,
            outline: 'none',
            fontSize: 13,
            fontFamily: font.body,
            color: T.onSurface,
          }}
        />
        <Btn type="submit" disabled={!draft.trim()} pending={sending}>
          {sending ? 'Sending…' : 'Send'}
        </Btn>
      </form>
      {error && <p style={{ color: T.red, fontSize: 12, padding: '0 28px 10px' }}>{error}</p>}
    </div>
  )
}
