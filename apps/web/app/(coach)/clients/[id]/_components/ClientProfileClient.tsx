'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { buildDays, sparkPoints, trendOf, type LogData, type MealEntryData, type Trend } from './days'
import s from './file.module.css'

type UserStatus = 'pending' | 'active' | 'paused' | 'suspended' | 'banned' | 'deactivated'

export type ClientProfileClientProps = {
  clientId: string
  clientCreatedAt: string
  onboardingCompleted: boolean
  age: number | null
  heightCm: number | null
  conditionNotes: string | null
  platformUser: { full_name: string; email: string; status: string; created_at: string }
  subscription: { status: string; start_date: string | null; end_date: string | null } | null
  flashCard: { id: string; status: string; last_log_at: string | null; computed_at: string | null; notes: string | null } | null
  logs: LogData[]
  photoUrlMap: Record<string, string>
  planAssignments: { id: string; title: string; plan_type: string; status: string; assigned_at: string }[]
  messages: { id: string; fromClient: boolean; content: string; read_at: string | null; created_at: string }[]
  absenceEvents: { id: string; trigger_date: string; level: string; action_taken: string; created_at: string; resolved_at: string | null }[]
  mealEntries: MealEntryData[]
}

const LABEL: Record<string, string> = {
  green: 'On track',
  yellow: 'Needs attention',
  red: 'At risk',
  escalated_to_coach: 'Escalated',
}
// Falls back to the raw value, capitalised.
const label = (v: string) => LABEL[v] ?? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ')
const HEALTH_CLASS: Record<string, string> = { green: s.good, yellow: s.warn, red: s.badText }

// UTC keeps server and browser text identical for date-only values.
function fmtDate(iso: string | null | undefined, year = false): string {
  if (!iso) return 'not set'
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' })
}

type Rpc = 'pause_client' | 'unpause_client' | 'deactivate_client' | 'reactivate_client'
const AFTER: Record<Rpc, [UserStatus, string]> = {
  pause_client: ['paused', 'pause'],
  unpause_client: ['active', 'unpause'],
  deactivate_client: ['deactivated', 'deactivate'],
  reactivate_client: ['active', 'reactivate'],
}

function Spark({ trend, name, caption }: { trend: Trend; name: string; caption: string }) {
  return (
    <div className={s.trend} title={`Latest ${name}: ${fmtDate(trend.latestDate, true)}`}>
      <b>{trend.latest.toLocaleString('en')}</b>
      {trend.values.length > 1 && (
        <svg viewBox="0 0 130 30" preserveAspectRatio="none" role="img" aria-label={`${name} trend over ${trend.values.length} logs`}>
          <polyline points={sparkPoints(trend.values)} />
        </svg>
      )}
      <span>{caption}</span>
    </div>
  )
}

export default function ClientProfileClient({
  clientId,
  clientCreatedAt,
  age,
  heightCm,
  conditionNotes,
  platformUser,
  subscription,
  flashCard,
  logs,
  photoUrlMap,
  planAssignments,
  messages,
  absenceEvents,
  mealEntries,
}: ClientProfileClientProps) {
  const [status, setStatus] = useState<UserStatus>(platformUser.status as UserStatus)
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false)

  const [notes, setNotes] = useState(flashCard?.notes ?? '')
  const [notesSaving, setNotesSaving] = useState(false)
  const [notesSaved, setNotesSaved] = useState(false)
  const [notesError, setNotesError] = useState<string | null>(null)

  const [photo, setPhoto] = useState<{ url: string; alt: string } | null>(null)
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [allAbsences, setAllAbsences] = useState(false)
  const [showEmpty, setShowEmpty] = useState(false)

  // "Today" and message times depend on the browser's timezone, so they fill in after mount.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])

  async function run(rpc: Rpc) {
    setActionLoading(true)
    setActionError(null)
    const supabase = createSupabaseBrowserClient()
    const { error } = await supabase.rpc(rpc, { p_client_id: clientId })
    setActionLoading(false)
    setConfirmingDeactivate(false)
    if (error) setActionError(`Could not ${AFTER[rpc][1]} client. Try again.`)
    else setStatus(AFTER[rpc][0])
  }

  async function handleSaveNotes() {
    if (!flashCard) return
    setNotesSaving(true)
    setNotesSaved(false)
    setNotesError(null)
    const supabase = createSupabaseBrowserClient()
    const { error } = await supabase.rpc('update_flash_card_notes', { p_card_id: flashCard.id, p_notes: notes })
    setNotesSaving(false)
    if (error) {
      setNotesError('Could not save notes. Try again.')
    } else {
      setNotesSaved(true)
      setTimeout(() => setNotesSaved(false), 2000)
    }
  }

  const allDays = buildDays(logs, mealEntries)
  const isEmptyDay = (d: (typeof allDays)[number]) =>
    !d.breakfast && !d.lunch && !d.dinner && d.snacks.length === 0 && d.log?.weight == null && !d.log?.steps && !d.log?.questions
  const days = showEmpty ? allDays : allDays.filter(d => !isEmptyDay(d))
  const hiddenDays = allDays.length - allDays.filter(d => !isEmptyDay(d)).length
  const weight = trendOf(logs, 'weight')
  const steps = trendOf(logs, 'steps')
  const today = now?.toLocaleDateString('en-CA') // YYYY-MM-DD
  const fromClient = messages.filter(m => m.fromClient).length
  const lastMessage = messages[0] ?? null
  const unresolved = absenceEvents.filter(e => !e.resolved_at).length

  const toggleDay = (date: string) => setOpenDay(d => (d === date ? null : date))

  const thumb = (key: string | null | undefined, alt: string) => {
    const url = key ? photoUrlMap[key] : undefined
    if (!url) return null
    return (
      <button type="button" className={s.thumb} onClick={() => setPhoto({ url, alt })} aria-label={`Open ${alt.toLowerCase()}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt} />
      </button>
    )
  }

  const meal = (date: string, entry: MealEntryData, name: string) => (
    <div key={entry.id} className={s.meal}>
      {thumb(entry.photo_key, `${name} photo`)}
      {entry.description ? (
        <button type="button" className={s.text} onClick={() => toggleDay(date)} aria-expanded={openDay === date}>
          {entry.description}
        </button>
      ) : (
        <span className="mute">No description</span>
      )}
    </div>
  )

  const cell = (date: string, entry: MealEntryData | null, name: string) =>
    entry ? meal(date, entry, name) : <span className={s.dash} aria-label="No entry">&ndash;</span>

  return (
    <div className={`screen ${s.screen}`}>
      <header className={s.head}>
        <h1>{platformUser.full_name}</h1>
        {flashCard ? (
          <span className={`${s.tag} ${HEALTH_CLASS[flashCard.status] ?? ''}`}>
            {label(flashCard.status)} <small className="mute">as of {fmtDate(flashCard.computed_at)}</small>
          </span>
        ) : (
          <span className={`${s.tag} mute`}>Health not computed yet</span>
        )}
        {(weight || steps) && (
          <div className={s.trends}>
            {weight && (
              <Spark trend={weight} name="weight" caption={weight.days > 0 ? `kg, ${weight.change > 0 ? '+' : ''}${weight.change.toFixed(1)} in ${weight.days} days` : 'kg'} />
            )}
            {steps && <Spark trend={steps} name="steps" caption={`steps, avg ${steps.average.toLocaleString('en')}`} />}
          </div>
        )}
        <div className={s.acts}>
          <a className="b main tap" href={`/messages/${clientId}`}>Message</a>
          {status === 'active' && <button type="button" className="b" disabled={actionLoading} onClick={() => run('pause_client')}>Pause</button>}
          {status === 'paused' && <button type="button" className="b" disabled={actionLoading} onClick={() => run('unpause_client')}>Unpause</button>}
          {(status === 'active' || status === 'paused') && !confirmingDeactivate && (
            <button type="button" className="b" disabled={actionLoading} onClick={() => setConfirmingDeactivate(true)}>Deactivate</button>
          )}
          {status === 'deactivated' && <button type="button" className="b" disabled={actionLoading} onClick={() => run('reactivate_client')}>Reactivate</button>}
        </div>
      </header>

      <div className={s.facts}>
        <div><small>Status</small><b>{label(status)}</b></div>
        <div><small>Age</small><b>{age ?? 'Not set'}</b></div>
        <div><small>Height</small><b>{heightCm !== null ? `${heightCm} cm` : 'Not set'}</b></div>
        <div><small>Conditions</small><b>{conditionNotes?.trim() || 'None reported'}</b></div>
        <div>
          <small>Subscription</small>
          <b className={subscription && subscription.status !== 'active' ? s.badText : ''}>
            {subscription
              ? `${subscription.status === 'active' ? '' : `${label(subscription.status)}, `}${fmtDate(subscription.start_date, true)} to ${fmtDate(subscription.end_date, true)}`
              : 'None'}
          </b>
        </div>
        <div><small>Last log</small><b>{flashCard?.last_log_at ? fmtDate(flashCard.last_log_at, true) : 'None'}</b></div>
        <div><small>Member since</small><b>{fmtDate(clientCreatedAt, true)}</b></div>
        <div><small>Email</small><b>{platformUser.email}</b></div>
      </div>

      {confirmingDeactivate && (
        <div className={s.confirm}>
          <span>This marks the client as deactivated. Their data is preserved and they can be reactivated anytime. Confirm?</span>
          <button type="button" className={`b ${s.danger}`} disabled={actionLoading} onClick={() => run('deactivate_client')}>{actionLoading ? '…' : 'Confirm deactivate'}</button>
          <button type="button" className="b" disabled={actionLoading} onClick={() => setConfirmingDeactivate(false)}>Cancel</button>
        </div>
      )}
      {actionError && <p className={`bad ${s.confirm}`} role="alert">{actionError}</p>}

      <div className={s.grid}>
        <section className={s.panel}>
          <div className={s.panelHead}>
            <h2>Daily log</h2>
            <span>{days.length} {days.length === 1 ? 'day' : 'days'} shown</span>
            {hiddenDays > 0 && (
              <button type="button" className="b" onClick={() => setShowEmpty(v => !v)}>
                {showEmpty ? 'Hide empty days' : `Show ${hiddenDays} empty ${hiddenDays === 1 ? 'day' : 'days'}`}
              </button>
            )}
          </div>
          <div className={s.table}>
          {days.length === 0 ? (
            <div className="empty">No logs or meals recorded yet.</div>
          ) : (
            <>
              <div className={`r cols ${s.row}`}>
                <span className={s.day}>Day</span>
                <span>Weight</span>
                <span>Steps</span>
                <span>Breakfast</span>
                <span>Lunch</span>
                <span>Dinner</span>
                <span>Snacks</span>
                <span>Question</span>
              </div>
              {days.map(d => (
                <div key={d.date} className={`r ${s.row} ${openDay === d.date ? s.open : ''}`}>
                  <span className={s.day}>
                    {d.date === today ? 'Today' : fmtDate(d.date, d.date.slice(0, 4) !== days[0].date.slice(0, 4))}
                  </span>
                  <span className={s.weight}>
                    {thumb(d.log?.weight_photo_key, 'Scale photo')}
                    {d.log?.weight != null ? d.log.weight.toFixed(1) : <span className={s.dash} aria-label="None">&ndash;</span>}
                  </span>
                  <span>{d.log?.steps != null ? d.log.steps.toLocaleString('en') : <span className={s.dash} aria-label="None">&ndash;</span>}</span>
                  {cell(d.date, d.breakfast, 'Breakfast')}
                  {cell(d.date, d.lunch, 'Lunch')}
                  {cell(d.date, d.dinner, 'Dinner')}
                  {d.snacks.length > 0 ? (
                    <div className={s.snacks}>{d.snacks.map(m => meal(d.date, m, `Snack ${m.slot ?? 1}`))}</div>
                  ) : (
                    <span className={s.dash} aria-label="No entry">&ndash;</span>
                  )}
                  {d.log?.questions ? (
                    <button type="button" className={`${s.text} mute`} onClick={() => toggleDay(d.date)} aria-expanded={openDay === d.date}>
                      {d.log.questions}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </>
          )}
          </div>
        </section>

        <aside className={s.side}>
          <section>
            <h2>Coach notes</h2>
            {flashCard ? (
              <>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder="Add coach notes" aria-label="Coach notes" />
                <div className={s.save}>
                  <button type="button" className="b" disabled={notesSaving} onClick={handleSaveNotes}>{notesSaving ? 'Saving…' : 'Save notes'}</button>
                  {notesSaved && <span role="status">Saved</span>}
                  {notesError && <span className="bad" role="alert">{notesError}</span>}
                </div>
              </>
            ) : (
              <p className="mute">Notes open once health is first computed.</p>
            )}
          </section>

          <section>
            <h2>Plans</h2>
            {planAssignments.length === 0 && <p className="mute">No plans assigned yet.</p>}
            {planAssignments.map(p => (
              <div key={p.id} className={s.li}>
                <div>{p.title}, {p.plan_type}</div>
                <span>{label(p.status)}, {fmtDate(p.assigned_at)}</span>
              </div>
            ))}
          </section>

          <section>
            {/* The query returns at most 50, so a full page is not a total. */}
            <h2>Messages, {messages.length >= 50 ? 'last 50' : `${messages.length} total`} ({fromClient} from client)</h2>
            {lastMessage ? (
              <a className={s.message} href={`/messages/${clientId}`}>
                <span className="mute">
                  {lastMessage.fromClient ? 'From client' : 'To client'}
                  {now && `, ${new Date(lastMessage.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                </span>
                <span className={s.clamp}>{lastMessage.content}</span>
              </a>
            ) : (
              <p className="mute">No messages yet.</p>
            )}
          </section>

          <section>
            <h2>
              Absences
              {absenceEvents.length > 0 && (unresolved > 0 ? <span className="bad">, {unresolved} unresolved</span> : ', all resolved')}
            </h2>
            {absenceEvents.length === 0 && <p className="mute">No absence events recorded.</p>}
            {(allAbsences ? absenceEvents : absenceEvents.slice(0, 5)).map(e => (
              <div key={e.id} className={s.li}>
                <div>{e.level}, {fmtDate(e.trigger_date)}</div>
                <span>{label(e.action_taken)}{e.resolved_at && `, resolved ${fmtDate(e.resolved_at)}`}</span>
              </div>
            ))}
            {absenceEvents.length > 5 && (
              <button type="button" className="b" onClick={() => setAllAbsences(v => !v)}>
                {allAbsences ? 'Show less' : `Show all ${absenceEvents.length}`}
              </button>
            )}
          </section>
        </aside>
      </div>

      {photo && (
        <div className={`modal-backdrop ${s.lightbox}`} onClick={() => setPhoto(null)} role="dialog" aria-label={photo.alt}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="modal-panel" src={photo.url} alt={photo.alt} onClick={e => e.stopPropagation()} />
          <button type="button" className="b" onClick={() => setPhoto(null)} aria-label="Close photo">Close</button>
        </div>
      )}
    </div>
  )
}
