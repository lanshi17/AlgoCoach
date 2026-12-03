import type { ReactNode } from 'react'
import type { TeachingStepDefinition } from '@/features/teaching/courses'

type Props = {
  step: TeachingStepDefinition
  index: number
  total: number
  hintSlot?: ReactNode
}

/** Step title, learning goal and the hint entry point — nothing that computes. */
export default function LessonStepHeader({ step, index, total, hintSlot }: Props) {
  return (
    <header>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-label font-medium uppercase tracking-[0.12em] text-teach-ink-3">第 {index + 1} 步</p>
        <p className="text-meta text-teach-ink-3">共 {total} 步</p>
      </div>
      <h2 id="lesson-step-title" className="teach-section-title mt-1 text-balance">{step.title}</h2>
      <p className="mt-3 text-label font-medium uppercase tracking-[0.12em] text-teach-ink-3">学习目标</p>
      <p className="teach-body mt-1 max-w-3xl">{step.prompt}</p>
      {hintSlot && <div className="mt-3">{hintSlot}</div>}
    </header>
  )
}
