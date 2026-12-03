import { Clock3 } from 'lucide-react'
import Button from '@/components/Common/Button'
import { formatDate } from './LearningProgressSummary'

export interface ReviewDueItem {
  id: string
  kindLabel: string
  title: string
  due: string
  dueNow: boolean
}

type Props = {
  items: readonly ReviewDueItem[]
  onOpen: (id: string) => void
}

/**
 * Shows what is actually due, and why. The action is secondary: the learning
 * home keeps exactly one primary action (the next step).
 */
export default function ReviewDueCard({ items, onOpen }: Props) {
  if (!items.length) return null
  return (
    <section aria-labelledby="review-due-heading" className="teach-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="review-due-heading" className="teach-section-title">到期复习</h2>
        <p className="text-meta text-teach-ink-3">{items.length} 项到期</p>
      </div>
      <ul className="mt-3 divide-y divide-teach-divider">
        {items.map(item => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-teach-outline px-2 py-0.5 text-[11px] text-teach-ink-2">
              <Clock3 size={12} aria-hidden="true" />
              {item.dueNow ? '已到期' : '未到期'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium leading-5 text-teach-ink">{item.title}</p>
              <p className="text-[12px] leading-5 text-teach-ink-3">{item.kindLabel} · {formatDate(item.due)}</p>
            </div>
            <Button size="sm" shape="pill" onClick={() => onOpen(item.id)} disabled={!item.dueNow}>
              开始回想
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
