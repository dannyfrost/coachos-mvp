'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { listTime, preview } from '../_lib/format'
import styles from './messages.module.css'

export type ConversationRow = {
  participant_id: string
  participant_name: string
  participant_role: string
  last_message: string | null
  last_message_at: string | null
  unread_count: number
}

export default function MessagesClient({
  conversations,
  loadError = false,
  activeId,
  children,
}: {
  conversations: ConversationRow[]
  loadError?: boolean
  /** Defaults to the participant in the URL. */
  activeId?: string
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const open = activeId ?? pathname.match(/^\/messages\/([^/]+)/)?.[1]
  const [filter, setFilter] = useState<'all' | 'unread'>('all')

  const unread = conversations.filter(c => c.unread_count > 0)
  const rows = filter === 'unread' ? unread : conversations

  return (
    <div className={styles.work} data-open={!!open}>
      <div className={styles.list}>
        <div className="bar">
          <div className="qtabs">
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              All<sup>{conversations.length}</sup>
            </button>
            <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>
              Unread<sup>{unread.length}</sup>
            </button>
          </div>
        </div>
        {loadError ? (
          <div className="empty bad">Failed to load conversations.</div>
        ) : rows.length === 0 ? (
          <div className="empty">{filter === 'unread' ? 'Nothing unread.' : 'No conversations yet.'}</div>
        ) : (
          rows.map(c => (
            <a
              key={c.participant_id}
              href={`/messages/${c.participant_id}`}
              aria-current={c.participant_id === open ? 'page' : undefined}
              className={`${styles.conv} ${c.unread_count > 0 ? styles.unread : ''}`}
            >
              <span className={`cut ${styles.name}`}>{c.participant_name}</span>
              <span className={styles.time}>{listTime(c.last_message_at)}</span>
              <span className={`cut ${styles.last}`}>{preview(c.last_message, c.last_message_at)}</span>
              {c.unread_count > 0 && (
                <span className={styles.count} aria-label={`${c.unread_count} unread`}>{c.unread_count}</span>
              )}
            </a>
          ))
        )}
      </div>
      <div className={styles.pane}>{children}</div>
    </div>
  )
}
