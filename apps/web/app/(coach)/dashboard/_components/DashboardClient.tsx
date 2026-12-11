'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { ChevronDown, LayoutGrid, List, RotateCw } from 'lucide-react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { buildRows, rowsFor, shortDate, DAYS, type Alert, type Client, type FlashCard, type Log, type Row, type Tab } from './today'
import s from './today.module.css'

type Props = {
  today: string
  clients: Client[]
  flashCards: FlashCard[]
  logs: Log[]
  alerts: Alert[]
  planByClientId: Record<string, { title: string; week: number }>
  trialEndsAt: string | null
  unreadCount: number
  loadFailed: boolean
}

const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'needs', label: 'Who needs me?', empty: 'Nobody needs you right now.' },
  { id: 'losing', label: 'Who is losing weight?', empty: `Nobody is down over ${DAYS} days.` },
  { id: 'asked', label: 'Who asked something?', empty: `No questions in the last ${DAYS} days.` },
  { id: 'showed', label: 'Who showed up?', empty: 'No check-ins yet today.' },
  { id: 'all', label: 'Everyone', empty: 'No clients to show.' },
]

const STATUS_LABEL: Record<string, string> = { red: 'At risk', yellow: 'Needs attention', green: 'On track' }

function seen(days: Row['days']): string {
  const i = days.map(d => !!d).lastIndexOf(true)
  if (i < 0) return 'Never'
  const ago = days.length - 1 - i
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : `${ago} days ago`
}

function Spark({ points }: { points: Row['points'] }) {
  if (points.length < 2) return <svg className={s.spark} aria-hidden="true" />
  const kgs = points.map(p => p[1])
  const lo = Math.min(...kgs)
  const span = Math.max(...kgs) - lo
  const xy = points.map(([day, kg]) => [(day * 56) / (DAYS - 1), span ? 18 - ((kg - lo) / span) * 18 : 9])
  const [x, y] = xy[xy.length - 1]
  return (
    <svg className={s.spark} viewBox="0 0 56 18" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={xy.map(p => p.join()).join(' ')} vectorEffect="non-scaling-stroke" />
      {/* dashed tail: no weigh-in since */}
      {x < 56 && <line x1={x} y1={y} x2={56} y2={y} vectorEffect="non-scaling-stroke" />}
    </svg>
  )
}

export default function DashboardClient({
  today,
  clients,
  flashCards,
  logs,
  alerts,
  planByClientId,
  trialEndsAt,
  unreadCount,
  loadFailed,
}: Props) {
  const [cards, setCards] = useState(flashCards)
  const [tab, setTab] = useState<Tab>('needs')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [view, setView] = useState<'cards' | 'list'>('cards')
  const [flipped, setFlipped] = useState<string | null>(null)
  useEffect(() => {
    try {
      if (localStorage.getItem('today-view') === 'list') setView('list')
    } catch {}
  }, [])
  function chooseView(v: 'cards' | 'list') {
    setView(v)
    try {
      localStorage.setItem('today-view', v)
    } catch {}
  }
  // Drafts live here so closing a row does not lose an unsaved note.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [message, setMessage] = useState<Record<string, { text: string; bad?: boolean }>>({})

  const rows = useMemo(() => buildRows(clients, cards, logs, alerts, today), [clients, cards, logs, alerts, today])

  const term = search.trim().toLowerCase()
  const shown = rowsFor(tab, rows).filter(
    r =>
      (!term || r.name.toLowerCase().includes(term)) &&
      (!status || (status === 'paused' ? r.clientStatus === 'paused' : r.card?.status === status))
  )

  const active = rows.filter(r => r.clientStatus === 'active')
  const missing = active.filter(r => !r.today).length

  function pick(next: Tab) {
    setTab(next)
    setSearch('')
    setStatus('')
  }

  // `action` resolves to false on failure.
  async function run(clientId: string, okText: string, failText: string, action: () => Promise<boolean>) {
    setBusy(b => ({ ...b, [clientId]: true }))
    setMessage(m => ({ ...m, [clientId]: { text: '' } }))
    let ok = false
    try {
      ok = await action()
    } catch {}
    setMessage(m => ({ ...m, [clientId]: ok ? { text: okText } : { text: failText, bad: true } }))
    setBusy(b => ({ ...b, [clientId]: false }))
  }

  function refresh(clientId: string) {
    run(clientId, 'Refreshed', 'Refresh failed.', async () => {
      const { data, error } = await createSupabaseBrowserClient().rpc('refresh_flash_card', { p_client_id: clientId })
      const updated = (data as FlashCard[] | null)?.[0]
      if (error || !updated) return false
      setCards(prev => [...prev.filter(c => c.client_id !== clientId), updated])
      return true
    })
  }

  function saveNote(card: FlashCard, notes: string) {
    run(card.client_id, 'Saved', 'Note not saved.', async () => {
      const { error } = await createSupabaseBrowserClient().rpc('update_flash_card_notes', {
        p_card_id: card.id,
        p_notes: notes,
      })
      if (error) return false
      setCards(prev => prev.map(c => (c.id === card.id ? { ...c, notes } : c)))
      return true
    })
  }

  return (
    <div className={`screen ${s.screen}`}>
      <div className="bar">
        <div className="qtabs">
          {TABS.map(t => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => pick(t.id)}>
              {t.label}
              <sup>{rowsFor(t.id, rows).length}</sup>
            </button>
          ))}
        </div>
        <div className={s.toggle} role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'cards'} onClick={() => chooseView('cards')}><LayoutGrid size={14} aria-hidden="true" />Cards</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => chooseView('list')}><List size={14} aria-hidden="true" />List</button>
        </div>
        <div className={s.find}>
          <input
            className={s.input}
            type="search"
            aria-label="Search clients"
            placeholder="Search clients"
            value={search}
            onChange={e => { setSearch(e.target.value); setTab('all') }}
          />
          <select
            className={s.input}
            aria-label="Filter by status"
            value={status}
            onChange={e => { setStatus(e.target.value); setTab('all') }}
          >
            <option value="">Any status</option>
            <option value="red">At risk</option>
            <option value="yellow">Needs attention</option>
            <option value="green">On track</option>
            <option value="paused">Paused</option>
          </select>
        </div>
      </div>

      <div className={s.stats}>
        <div>
          <b>{active.length}</b>
          <span>active clients</span>
        </div>
        <div className={missing ? s.statBad : undefined}>
          <b>{missing}</b>
          <span>not checked in today</span>
        </div>
        <div>
          <b>{active.length ? Math.round(((active.length - missing) / active.length) * 100) : 0}%</b>
          <span>adherence today</span>
        </div>
        <a href="/messages" className={unreadCount ? s.statHot : undefined}>
          <b>{unreadCount}</b>
          <span>unread {unreadCount === 1 ? 'message' : 'messages'}</span>
        </a>
        {trialEndsAt && (
          <div className={s.warn}>
            <b>{shortDate(trialEndsAt)}</b>
            <span>trial ends</span>
          </div>
        )}
      </div>
      {loadFailed && <div className={s.line}><span className="bad" role="alert">Some data did not load. Reload the page.</span></div>}

      {view === 'cards' && shown.length > 0 && (
        <div className={s.cards}>
          {shown.map(r => {
            const card = r.card
            const isFlipped = flipped === r.id
            const draft = card ? drafts[card.id] ?? card.notes ?? '' : ''
            const plan = planByClientId[r.id]
            const maxSteps = Math.max(1, ...r.days.map(d => d?.steps ?? 0))
            const steps = r.steps?.toLocaleString('en-US')
            const msg = message[r.id]
            const tone = r.clientStatus === 'paused' ? 'paused' : card?.status ?? 'none'
            return (
              <article key={r.id} className={s.flip} data-flipped={isFlipped ? '' : undefined} data-status={tone}>
                <div className={s.inner}>
                  <div className={`${s.face} ${s.front}`} aria-hidden={isFlipped}>
                    <header>
                      <div>
                        <a className={s.who} href={`/clients/${r.id}`}>{r.name}</a>
                        {r.why && <span className={`${s.why} ${r.rank === 0 ? 'bad' : s.warn}`} title={r.why}>{r.why}</span>}
                      </div>
                      <span className={s.chip}>{r.clientStatus === 'paused' ? 'Paused' : card ? STATUS_LABEL[card.status] ?? card.status : 'New'}</span>
                    </header>
                    <div className={s.metrics}>
                      <div>
                        <small>Weight</small>
                        <strong>{r.kg?.toFixed(1) ?? '-'}<em>kg</em></strong>
                      </div>
                      <div>
                        <small>{DAYS} days</small>
                        <strong className={s.trend}>
                          <Spark points={r.points} />
                          {r.change === null ? '-' : `${r.change > 0 ? '+' : ''}${r.change.toFixed(1)}`}
                        </strong>
                      </div>
                      <div>
                        <small>Steps</small>
                        <strong className={r.stepsDate === today ? '' : 'mute'}>{steps ?? '-'}</strong>
                      </div>
                    </div>
                    <div className={s.checkins}>
                      <small>Check-ins</small>
                      <span className={s.days}>{r.days.map((d, i) => <i key={i} data-on={d ? '' : undefined} />)}</span>
                      <b>{r.logged}/{DAYS}</b>
                      <span className={r.today ? '' : 'mute'}>{seen(r.days)}</span>
                    </div>
                    {r.question && (
                      <p className={s.ask} title={r.question}>
                        <small>Question</small>
                        {r.question}
                      </p>
                    )}
                    <footer>
                      <a className="b main tap" href={`/messages/${r.id}`}>{r.question ? 'Reply' : 'Message'}</a>
                      <button type="button" className="b" tabIndex={isFlipped ? -1 : 0} onClick={() => setFlipped(r.id)}>
                        Details <RotateCw size={12} aria-hidden="true" />
                      </button>
                    </footer>
                  </div>

                  <div className={`${s.face} ${s.back}`} aria-hidden={!isFlipped}>
                    <header>
                      <strong>{r.name}</strong>
                      <button type="button" className="b" tabIndex={isFlipped ? 0 : -1} onClick={() => setFlipped(null)}>
                        Back <RotateCw size={12} aria-hidden="true" />
                      </button>
                    </header>
                    <dl className={s.facts2}>
                      <div><dt>Status</dt><dd>{card ? `${STATUS_LABEL[card.status] ?? card.status}${card.reason && card.status !== 'green' ? `: ${card.reason}` : ''}` : 'No status yet'}</dd></div>
                      <div><dt>Plan</dt><dd>{plan ? `${plan.title}, week ${plan.week}` : 'No plan'}</dd></div>
                      <div><dt>Steps</dt><dd>{steps ?? '-'}{r.stepsDate && r.stepsDate !== today ? ` (${shortDate(r.stepsDate)})` : ''}</dd></div>
                    </dl>
                    <div className={s.bars} role="img" aria-label={`Steps, last ${DAYS} days`}>
                      {r.days.map((d, i) => (
                        <i key={i} data-on={d ? '' : undefined} style={{ height: d?.steps ? Math.max(4, (d.steps / maxSteps) * 26) : 4 }} />
                      ))}
                    </div>
                    {card && (
                      <textarea
                        className={`${s.input} ${s.note}`}
                        aria-label={`Coach notes for ${r.name}`}
                        placeholder="Coach note"
                        tabIndex={isFlipped ? 0 : -1}
                        value={draft}
                        onChange={e => setDrafts(d => ({ ...d, [card.id]: e.target.value }))}
                      />
                    )}
                    <footer>
                      {card && (
                        <button type="button" className="b main" tabIndex={isFlipped ? 0 : -1} disabled={busy[r.id] || draft === (card.notes ?? '')} onClick={() => saveNote(card, draft)}>
                          Save note
                        </button>
                      )}
                      <button type="button" className="b" tabIndex={isFlipped ? 0 : -1} disabled={busy[r.id]} onClick={() => refresh(r.id)}>
                        {busy[r.id] ? 'Working...' : 'Refresh'}
                      </button>
                      <a className="b tap" tabIndex={isFlipped ? 0 : -1} href={`/clients/${r.id}`}>Open profile</a>
                      {msg?.text && <span role="status" className={msg.bad ? 'bad' : 'mute'}>{msg.text}</span>}
                    </footer>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {view === 'list' && (<>
      {shown.length > 0 && (
        <div className="r cols">
          <span>Client</span>
          <span>kg</span>
          <span>{DAYS} days</span>
          <span className={s.wide}>Steps</span>
          <span className={s.wide}>Last {DAYS} days</span>
          <span className={s.xl}>Plan</span>
          <span className={s.xl}>Last seen</span>
          <span className={s.wide}>Question</span>
          <span />
        </div>
      )}

      {shown.map(r => {
        const expanded = open === r.id
        const card = r.card
        const draft = card ? drafts[card.id] ?? card.notes ?? '' : ''
        const plan = planByClientId[r.id]
        const maxSteps = Math.max(1, ...r.days.map(d => d?.steps ?? 0))
        const steps = r.steps?.toLocaleString('en-US')
        const msg = message[r.id]
        return (
          <Fragment key={r.id}>
            <div className="r" data-status={r.clientStatus === 'paused' ? 'paused' : card?.status}>
              <div>
                <a className={`${s.who} cut`} href={`/clients/${r.id}`}>{r.name}</a>
                {r.why && <span className={`${s.why} cut ${r.rank === 0 ? 'bad' : s.warn}`} title={r.why}>{r.why}</span>}
              </div>
              <span>{r.kg?.toFixed(1) ?? <span className="mute">-</span>}</span>
              <span className={s.trend}>
                <Spark points={r.points} />
                {r.change === null ? <span className="mute">-</span> : `${r.change > 0 ? '+' : ''}${r.change.toFixed(1)}`}
              </span>
              <span
                className={`${s.wide}${r.stepsDate === today ? '' : ' mute'}`}
                title={r.stepsDate ? shortDate(r.stepsDate) : undefined}
              >
                {steps ?? '-'}
              </span>
              <span className={`${s.wide} ${s.strip}`} title={`${r.logged} of ${DAYS} days logged`}>
                <span className={s.days}>
                  {r.days.map((d, i) => <i key={i} data-on={d ? '' : undefined} />)}
                </span>
                {r.logged}/{DAYS}
              </span>
              <span className={`${s.xl} cut ${plan ? '' : 'mute'}`}>{plan ? `${plan.title}, wk ${plan.week}` : 'No plan'}</span>
              <span className={`${s.xl} ${r.today ? '' : 'mute'}`}>{seen(r.days)}</span>
              <span
                className={`${s.question} cut mute`}
                title={r.question ? `${shortDate(r.questionDate!)}: ${r.question}` : undefined}
              >
                {r.question}
              </span>
              <span className={s.act}>
                <a className="b tap" href={`/messages/${r.id}`}>{r.question ? 'Reply' : 'Message'}</a>
                <button
                  type="button"
                  className={`b ${s.more}${card?.notes ? ` ${s.noted}` : ''}`}
                  aria-expanded={expanded}
                  aria-label={`Details and notes for ${r.name}${card?.notes ? ' (has a note)' : ''}`}
                  onClick={() => setOpen(expanded ? null : r.id)}
                >
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              </span>
            </div>

            {expanded && (
              <div className={s.detail}>
                <div className={s.facts}>
                  <strong>
                    {card ? STATUS_LABEL[card.status] ?? card.status : 'No status yet'}
                    {card?.reason && card.status !== 'green' ? `: ${card.reason}` : ''}
                  </strong>
                  {plan && <span className="mute">{plan.title}, week {plan.week}</span>}
                  {r.question && <span>{shortDate(r.questionDate!)}: {r.question}</span>}
                  <span className="mute">{r.logged}/{DAYS} days logged, {steps ?? 'no'} steps</span>
                  <div className={s.bars} role="img" aria-label={`Check-ins and steps, last ${DAYS} days`}>
                    {r.days.map((d, i) => (
                      <i
                        key={i}
                        data-on={d ? '' : undefined}
                        style={{ height: d?.steps ? Math.max(4, (d.steps / maxSteps) * 26) : 4 }}
                      />
                    ))}
                  </div>
                </div>
                {card && (
                  <textarea
                    className={`${s.input} ${s.note}`}
                    aria-label={`Coach notes for ${r.name}`}
                    placeholder="Coach note"
                    value={draft}
                    onChange={e => setDrafts(d => ({ ...d, [card.id]: e.target.value }))}
                  />
                )}
                <div className={s.buttons}>
                  {card && (
                    <button
                      type="button"
                      className="b main"
                      disabled={busy[r.id] || draft === (card.notes ?? '')}
                      onClick={() => saveNote(card, draft)}
                    >
                      Save note
                    </button>
                  )}
                  <button type="button" className="b" disabled={busy[r.id]} onClick={() => refresh(r.id)}>
                    {busy[r.id] ? 'Working...' : 'Refresh status'}
                  </button>
                  <a className="b tap" href={`/clients/${r.id}`}>Open profile</a>
                  {msg?.text && <span role="status" className={msg.bad ? 'bad' : 'mute'}>{msg.text}</span>}
                </div>
              </div>
            )}
          </Fragment>
        )
      })}

      </>)}

      {shown.length === 0 && (
        <div className="empty">
          {rows.length === 0 ? (
            <>No clients yet. <a href="/clients" className="b tap">Go to Clients</a></>
          ) : term || status ? (
            'No clients match.'
          ) : (
            TABS.find(t => t.id === tab)!.empty
          )}
        </div>
      )}
    </div>
  )
}
