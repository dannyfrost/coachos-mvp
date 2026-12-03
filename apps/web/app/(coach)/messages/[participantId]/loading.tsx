import { Skeleton } from '../../../../lib/design-system'

// Mirrors the conversation view: header line + alternating chat bubbles.
export default function MessagesLoading() {
  const bubbles = [
    { align: 'flex-start', w: '60%' },
    { align: 'flex-end', w: '45%' },
    { align: 'flex-start', w: '70%' },
    { align: 'flex-end', w: '52%' },
  ] as const
  return (
    <div className="page-pad" aria-busy="true">
      <Skeleton w={180} h={20} style={{ marginBottom: 24 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {bubbles.map((b, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: b.align }}>
            <Skeleton w={b.w} h={44} radius={12} />
          </div>
        ))}
      </div>
    </div>
  )
}
