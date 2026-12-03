import { Check } from 'lucide-react'
import type { TeachingLessonDefinition } from '@/features/teaching/courses'

type Props = {
  lesson: TeachingLessonDefinition
  currentIndex: number
  completed: boolean
}

/**
 * Progress only. Steps are not links: advancing stays gated by a saved attempt,
 * so the rail cannot bypass the lesson's own next-step rule.
 */
export default function LessonProgressRail({ lesson, currentIndex, completed }: Props) {
  const current = lesson.steps[currentIndex]
  return (
    <>
      <nav aria-label="课程进度" className="teach-surface p-4 xl:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-label font-medium uppercase tracking-[0.12em] text-teach-ink-3">课程进度</p>
          <p className="text-meta text-teach-ink-2">第 {currentIndex + 1} / {lesson.steps.length} 步</p>
        </div>
        <div className="mt-2 flex gap-1.5" aria-hidden="true">
          {lesson.steps.map((step, index) => (
            <span
              key={step.id}
              className={`h-1.5 min-w-0 flex-1 rounded-full ${index < currentIndex || completed ? 'bg-teach-accent' : index === currentIndex ? 'bg-teach-ink' : 'bg-teach-divider'}`}
            />
          ))}
        </div>
        <p className="mt-2 truncate text-[13px] font-medium leading-5 text-teach-ink">{current?.title}</p>
      </nav>

      <nav aria-label="课程步骤" className="teach-surface hidden p-4 xl:block">
        <p className="text-label font-medium uppercase tracking-[0.12em] text-teach-ink-3">课程步骤</p>
        <ol className="mt-3 space-y-1">
          {lesson.steps.map((step, index) => {
            const isCurrent = index === currentIndex
            const isDone = index < currentIndex
            return (
              <li key={step.id} aria-current={isCurrent ? 'step' : undefined}>
                <div className={`flex min-w-0 items-center gap-2.5 rounded-[10px] px-2 py-2 ${isCurrent ? 'bg-teach-canvas' : ''}`}>
                  <span
                    aria-hidden="true"
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] font-medium tabular-nums
                      ${isCurrent
                        ? 'border-teach-accent text-teach-accent'
                        : isDone || completed
                          ? 'border-teach-outline text-teach-ink-2'
                          : 'border-teach-divider text-teach-ink-3'}`}
                  >
                    {isDone || (completed && !isCurrent) ? <Check size={12} /> : index + 1}
                  </span>
                  <span className={`min-w-0 text-[13px] leading-5 ${isCurrent ? 'font-medium text-teach-ink' : 'text-teach-ink-2'}`}>
                    {step.title}
                  </span>
                </div>
              </li>
            )
          })}
        </ol>
        <p className="mt-3 border-t border-teach-divider pt-3 text-[11px] leading-5 text-teach-ink-3">
          {completed ? '课程已完成；完成不等于判题通过。' : '先形成一次有效尝试并看过反馈，再进入下一步。'}
        </p>
      </nav>
    </>
  )
}
