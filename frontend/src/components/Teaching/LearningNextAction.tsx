import type { ReactNode } from 'react'
import Button from '@/components/Common/Button'

type Props = {
  kindLabel: string
  title: string
  reason: string
  meta?: ReactNode
  primaryLabel: string
  primaryIcon?: ReactNode
  onPrimary: () => void
  disabled?: boolean
  notice?: ReactNode
  trailingNote?: ReactNode
}

/**
 * The single primary action on the learning home. It renders the selector's
 * decision verbatim: no ranking, no second call to action, no guessed reason.
 */
export default function LearningNextAction({
  kindLabel, title, reason, meta, primaryLabel, primaryIcon, onPrimary, disabled = false, notice, trailingNote,
}: Props) {
  return (
    <section aria-labelledby="learning-next-action-title" className="teach-section p-6 sm:p-8">
      <p className="text-label font-medium uppercase tracking-[0.12em] text-teach-ink-3">{kindLabel}</p>
      <h2 id="learning-next-action-title" className="teach-section-title mt-2 text-balance">{title}</h2>
      {meta && <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-teach-ink-3">{meta}</div>}
      <p className="teach-body mt-3 max-w-2xl">{reason}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="primary" shape="pill" onClick={onPrimary} disabled={disabled}>
          {primaryIcon}
          {primaryLabel}
        </Button>
        {trailingNote && <span className="text-meta text-teach-ink-2">{trailingNote}</span>}
      </div>
      {notice && <div className="mt-4">{notice}</div>}
    </section>
  )
}
