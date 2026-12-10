import { Skeleton } from '../../../../lib/design-system'

export default function ClientProfileLoading() {
  return (
    <div className="screen">
      <div className="bar">
        <Skeleton w={220} h={30} />
      </div>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="r" style={{ ['--cols' as string]: '1fr', minHeight: 60 }}>
          <Skeleton h={24} />
        </div>
      ))}
    </div>
  )
}
