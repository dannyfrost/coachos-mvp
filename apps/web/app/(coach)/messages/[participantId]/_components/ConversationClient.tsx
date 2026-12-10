'use client'

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { Btn } from '../../../../../lib/design-system'
import { clock, withDays } from '../../_lib/format'
import styles from '../../_components/messages.module.css'

export type MessageRow = {
  id: string
  sender_id: string
  recipient_id: string
  content: string
  image_path: string | null
  read_at: string | null
  created_at: string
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

  if (failed) return <div className={styles.imgFailed}>Photo unavailable</div>
  if (!url) return <div className={`${styles.img} ${styles.imgLoading}`} aria-label="Loading photo" />
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="Shared photo" className={styles.img} />
}

export default function ConversationClient({
  participantId,
  participantName,
  isClient,
  currentUserId,
  initialMessages,
}: {
  participantId: string
  participantName: string
  isClient: boolean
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
      router.refresh() // the list beside the chat shows the last message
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
      router.refresh()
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
      <div className={`chat-head ${styles.chatHead}`}>
        <a href="/messages" aria-label="Back to Messages" className={styles.back}>
          <ArrowLeft size={20} aria-hidden />
        </a>
        <h2 className="cut">{participantName}</h2>
        {isClient && (
          <a href={`/clients/${participantId}`} className="b tap">Open client file</a>
        )}
      </div>

      <div
        ref={listRef}
        className={`chat-list ${styles.msgs}`}
        onScroll={e => {
          const el = e.currentTarget
          // A scroll caused by the list resizing is not the reader scrolling away.
          if (el.clientHeight !== listHeightRef.current) return
          pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
      >
        {hasMore && (
          <button type="button" onClick={handleLoadOlder} disabled={loadingOlder} className={styles.older}>
            {loadingOlder ? 'Loading…' : 'Load older messages'}
          </button>
        )}
        {messages.length === 0 && <div className={styles.dayLabel}>No messages yet</div>}

        {withDays(messages).map(({ message: m, day }) => {
          const isMine = m.sender_id === currentUserId
          return (
            <Fragment key={m.id}>
              {day && <div className={styles.dayLabel}>{day}</div>}
              <div className={`${styles.line} ${isMine ? styles.mineLine : ''} ${arrivedRef.current.has(m.id) ? 'enter' : ''}`}>
                <div className={`chat-bubble ${styles.bubble} ${isMine ? styles.mine : ''} ${m.image_path ? styles.photo : ''}`}>
                  {m.image_path && <ChatImage path={m.image_path} token={token} />}
                  {m.content && <p>{m.content}</p>}
                  <time dateTime={m.created_at}>{clock(m.created_at)}</time>
                </div>
              </div>
            </Fragment>
          )
        })}
      </div>

      <div className={`chat-composer ${styles.composer}`}>
        {error && <p role="alert" className={`bad ${styles.err}`}>{error}</p>}
        <form onSubmit={handleSend}>
          <input ref={fileInputRef} type="file" accept="image/png,image/jpeg" onChange={handleAttach} hidden />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={attaching || sending}
            aria-label="Attach photo"
            aria-busy={attaching || undefined}
            className={`b ${styles.attach}`}
          >
            {attaching ? <span className="btn-spin" style={{ margin: 0 }} aria-hidden="true" /> : 'Photo'}
          </button>
          <textarea
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            aria-label="Message"
            placeholder="Type a message"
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
