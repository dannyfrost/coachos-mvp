import { Skeleton } from '../../../lib/design-system'

// Mirrors DashboardClient: question tabs, then one row per client.
export default function DashboardLoading() {
  return (
    <div className="screen" aria-busy="true">
      <div className="bar">
        <Skeleton w="min(520px, 100%)" h={22} />
      </div>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="r" style={{ ['--cols' as string]: 'minmax(0, 1fr) minmax(0, 2fr)' }}>
          <Skeleton w="60%" h={14} />
          <Skeleton h={14} />
        </div>
      ))}
    </div>
  )
}
