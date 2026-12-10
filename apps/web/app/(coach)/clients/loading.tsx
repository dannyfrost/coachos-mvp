import { Skeleton } from '../../../lib/design-system'

export default function ClientsLoading() {
  return (
    <div className="screen">
      <div className="bar">
        <Skeleton w={320} h={24} style={{ maxWidth: '100%' }} />
      </div>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="r" style={{ ['--cols' as string]: '1fr' }}>
          <Skeleton h={18} />
        </div>
      ))}
    </div>
  )
}
