'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { T, font, Btn } from '../../../../../lib/design-system'

export type MessageRow = {
  id: string
  sender_id: string
  recipient_id: string
  content: string
  read_at: string | null
  created_at: string
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString([], { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })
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
  const [messages, setMessages] = useState(initialMessages)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasMore, setHasMore] = useState(initialMessages.length >= 50)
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

  // iOS Safari overlays the keyboard instead of resizing the page, so size the
  // app to the visual viewport while it is open.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    function fit() {
      if (!vv || vv.scale > 1.01) return
      if (window.innerHeight - vv.height > 120) {
        root.style.setProperty('--app-h', `${vv.height}px`)
        window.scrollTo(0, 0)
      } else {
        root.style.removeProperty('--app-h')
      }
    }
    vv.addEventListener('resize', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      root.style.removeProperty('--app-h')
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
    unread.forEach(m => {
      markedRef.current.add(m.id)
      supabase.rpc('mark_message_read', { p_message_id: m.id })
    })
  }, [messages, currentUserId])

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
                  padding: '9px 14px',
                }}
              >
                <div style={{ fontSize: 14, lineHeight: 1.5 }}>{m.content}</div>
                <div style={{ fontSize: 10, opacity: 0.7, marginTop: 3, textAlign: 'right' }}>{fmtTime(m.created_at)}</div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="chat-composer" style={{ borderTop: `1px solid ${T.border}`, background: T.white }}>
        {error && <p role="alert" style={{ color: T.red, fontSize: 13, margin: '0 0 8px' }}>{error}</p>}
        <form onSubmit={handleSend} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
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
