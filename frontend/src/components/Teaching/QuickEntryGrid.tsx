import type { ReactNode } from 'react'
import Button from '@/components/Common/Button'

export interface QuickEntry {
  id: string
  icon: ReactNode
  title: string
  description: string
  actionLabel: string
  disabled?: boolean
  onOpen: () => void
}

/**
 * Secondary destinations only. Each card states its disabled reason in text,
 * so FOCUS never hides the entry behind colour alone.
 */
export default function QuickEntryGrid({ entries }: { entries: readonly QuickEntry[] }) {
  return (
    <section aria-labelledby="quick-entry-heading">
      <h2 id="quick-entry-heading" className="sr-only">快速入口</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {entries.map(entry => (
          <article key={entry.id} className="teach-surface teach-card-hover flex min-w-0 flex-col p-4">
            <span className="grid h-9 w-9 place-items-center rounded-[10px] border border-teach-hairline bg-teach-canvas text-teach-ink-2">
              {entry.icon}
            </span>
            <h3 className="mt-3 text-[14px] font-medium leading-5 text-teach-ink">{entry.title}</h3>
            <p className="mt-1 flex-1 text-[12px] leading-5 text-teach-ink-2">{entry.description}</p>
            <Button size="sm" shape="pill" className="mt-3 self-start" disabled={entry.disabled} onClick={entry.onOpen}>
              {entry.actionLabel}
            </Button>
          </article>
        ))}
      </div>
    </section>
  )
}
