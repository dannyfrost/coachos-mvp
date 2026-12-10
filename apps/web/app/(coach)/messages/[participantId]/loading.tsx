import { Skeleton } from '../../../../lib/design-system'
import styles from '../_components/messages.module.css'

// Mirrors the conversation view: header line + alternating chat bubbles.
export default function MessagesLoading() {
  const bubbles = ['60%', '45%', '70%', '52%']
  return (
    <div className="chat" aria-busy="true">
      <div className={`chat-head ${styles.chatHead}`}>
        <Skeleton w={160} h={18} />
      </div>
      <div className={`chat-list ${styles.msgs}`}>
        {bubbles.map((w, i) => (
          <div key={i} className={`${styles.line} ${i % 2 ? styles.mineLine : ''}`}>
            <Skeleton w={w} h={36} radius={6} />
          </div>
        ))}
      </div>
    </div>
  )
}
