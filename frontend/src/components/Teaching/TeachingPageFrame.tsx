import type { ReactNode } from 'react'

type Props = {
  rail: ReactNode
  header: ReactNode
  children: ReactNode
  evidence: ReactNode
}

/**
 * Desktop: step rail on the left, experiment and evidence in one column.
 * Mobile: the rail becomes a horizontal progress strip above the experiment,
 * so the controls never get pushed below a banner.
 */
export default function TeachingPageFrame({ rail, header, children, evidence }: Props) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[224px_minmax(0,1fr)]">
      <div className="min-w-0 xl:sticky xl:top-4">{rail}</div>
      <div className="min-w-0 space-y-4">
        <section aria-labelledby="lesson-step-title" className="teach-section p-5 sm:p-6">
          {header}
          <div className="mt-5">{children}</div>
        </section>
        {evidence}
      </div>
    </div>
  )
}
