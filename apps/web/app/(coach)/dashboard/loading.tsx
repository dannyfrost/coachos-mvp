import { Skeleton, Card } from '../../../lib/design-system'

// Mirrors DashboardClient: greeting, KPI strip, flash card grid.
export default function DashboardLoading() {
  return (
    <div className="page-pad" aria-busy="true">
      <Skeleton w={260} h={28} style={{ marginBottom: 24 }} />
      <div className="kpi-strip" style={{ marginBottom: 28 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <Skeleton w={56} h={22} style={{ marginBottom: 8 }} />
            <Skeleton w={90} h={12} />
          </div>
        ))}
      </div>
      <Skeleton w={110} h={16} style={{ marginBottom: 16 }} />
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <Skeleton w="55%" h={16} style={{ marginBottom: 12 }} />
            <Skeleton h={12} style={{ marginBottom: 8 }} />
            <Skeleton w="80%" h={12} style={{ marginBottom: 16 }} />
            <Skeleton h={32} radius={8} />
          </Card>
        ))}
      </div>
    </div>
  )
}
