'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  const fileInputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // True while the reader is at the newest message; resizes keep them there.
  const pinnedRef = useRef(true)
  const listHeightRef = useRef(0)
  // Distance from the bottom to restore after older messages are prepended.
  const restoreRef = useRef<number | null>(null)
  const sendingRef = useRef(false)
  const markedRef = useRef(new Set<string>())
  // Messages that arrived while the page was open; history never animates.
  const arrivedRef = useRef(new Set<string>())

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (restoreRef.current !== null) {
      list.scrollTop = list.scrollHeight - restoreRef.current
      restoreRef.current = null
    } else if (pinnedRef.current) {
      list.scrollTop = list.scrollHeight
    }
  }, [messages])

  // Keyboard, rotation or composer growth shrinks the list: stay at the newest.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const observer = new ResizeObserver(() => {
      listHeightRef.current = list.clientHeight
      if (pinnedRef.current) list.scrollTop = list.scrollHeight
    })
    observer.observe(list)
    return () => observer.disconnect()
  }, [])

  // Signed-URL endpoints authenticate by Bearer token, so grab the access token.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient()
    supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null))
  }, [])

  // iOS Safari overlays the keyboard instead of resizing the page, so size the
  // app to the visual viewport while it is open.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    function reset() {
      root.style.removeProperty('--app-h')
      root.style.removeProperty('--composer-safe')
    }
    function fit() {
      if (!vv || vv.scale > 1.01) return
      // Some iOS versions shrink innerHeight with the keyboard, some do not.
      if (Math.max(window.innerHeight, root.clientHeight) - vv.height > 120) {
        root.style.setProperty('--app-h', `${vv.height}px`)
        // The keyboard covers the home indicator: its inset would be a blank gap.
        root.style.setProperty('--composer-safe', '0px')
        // Safari pans the page to reveal the focused field; undo that.
        window.scrollTo(0, 0)
      } else {
        reset()
      }
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
      reset()
    }
  }, [])

  // Auto-grow the composer up to its max height.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    // The momentary collapse above moves scrollTop; re-pin before onScroll sees it.
    const list = listRef.current
    if (list && pinnedRef.current) list.scrollTop = list.scrollHeight
  }, [draft])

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

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault()
    const content = draft
    // A ref, not state: two Enter presses can land before a re-render.
    if (!content.trim() || sendingRef.current) return
    sendingRef.current = true
    setSending(true)
    setError(null)
    try {
      const supabase = createSupabaseBrowserClient()
      const { data, error: sendError } = await supabase.rpc('send_message', {
        p_recipient_id: participantId,
        p_content: content,
      })
      if (sendError || !data || data.length === 0) throw sendError ?? new Error('empty response')
      const sent = data[0] as MessageRow
      arrivedRef.current.add(sent.id)
      pinnedRef.current = true
      setMessages(prev => [...prev, sent])
      // Keep anything typed while the request was in flight.
      setDraft(d => (d.startsWith(content) ? d.slice(content.length) : d))
    } catch {
      setError('Could not send message. Your text is kept; try again.')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Touch keyboards keep Enter as newline and use the Send button.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    if (window.matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    handleSend()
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
      pinnedRef.current = true
      setMessages(prev => [...prev, data[0] as MessageRow])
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
    const list = listRef.current
    if (list) restoreRef.current = list.scrollHeight - list.scrollTop
    pinnedRef.current = false
    setMessages(prev => [...[...older].reverse(), ...prev])
  }

  return (
    <div className="chat">
      <div className="chat-head" style={{ display: 'flex', alignItems: 'center', gap: 4, borderBottom: `1px solid ${T.border}`, background: T.white }}>
        <a href="/messages" aria-label="Back to Messages" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, marginLeft: -12, flexShrink: 0, color: T.primary }}>
          <ArrowLeft size={20} aria-hidden />
        </a>
        <div style={{ fontFamily: font.heading, fontWeight: 800, fontSize: 16, color: T.onSurface, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{participantName}</div>
      </div>

      <div
        ref={listRef}
        className="chat-list"
        onScroll={e => {
          const el = e.currentTarget
          // A scroll caused by the list resizing is not the reader scrolling away.
          if (el.clientHeight !== listHeightRef.current) return
          pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        {hasMore && (
          <button
            onClick={handleLoadOlder}
            disabled={loadingOlder}
            style={{
              alignSelf: 'center',
              flexShrink: 0,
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
                className="chat-bubble"
                style={{
                  background: isMine ? T.primary : T.surfaceLow,
                  color: isMine ? '#fff' : T.onSurface,
                  borderRadius: 8,
                  padding: m.image_path ? 4 : '9px 14px',
                }}
              >
                {m.image_path && <ChatImage path={m.image_path} token={token} />}
                {m.content && (
                  <div style={{ fontSize: 14, lineHeight: 1.5, padding: m.image_path ? '6px 10px 2px' : 0 }}>{m.content}</div>
                )}
                <div style={{ fontSize: 10, opacity: 0.7, marginTop: 3, textAlign: 'right', padding: m.image_path ? '0 8px 4px' : 0 }}>{fmtTime(m.created_at)}</div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="chat-composer" style={{ borderTop: `1px solid ${T.border}`, background: T.white }}>
        {error && <p role="alert" style={{ color: T.red, fontSize: 13, margin: '0 0 8px' }}>{error}</p>}
        <form onSubmit={handleSend} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <input ref={fileInputRef} type="file" accept="image/png,image/jpeg" onChange={handleAttach} style={{ display: 'none' }} />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={attaching || sending}
            aria-label="Attach photo"
            aria-busy={attaching || undefined}
            style={{
              width: 44,
              height: 44,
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
            {attaching ? <span className="btn-spin" style={{ margin: 0 }} aria-hidden="true" /> : <Paperclip size={18} aria-hidden />}
          </button>
          <textarea
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            aria-label="Message"
            placeholder="Type a message..."
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 44,
              maxHeight: 140,
              resize: 'none',
              padding: '10px 14px',
              borderRadius: 8,
              border: 'none',
              background: T.surfaceLow,
              outlineColor: T.primary,
              fontSize: 16,
              lineHeight: '24px',
              fontFamily: font.body,
              color: T.onSurface,
            }}
          />
          {/* Pressing Send must not blur the textarea and drop the keyboard. */}
          <div onMouseDown={e => e.preventDefault()}>
            <Btn type="submit" disabled={!draft.trim()} pending={sending} style={{ minHeight: 44, minWidth: 64 }}>
              {sending ? 'Sending…' : 'Send'}
            </Btn>
          </div>
        </form>
      </div>
    </div>
  )
}
