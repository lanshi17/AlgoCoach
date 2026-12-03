import { Lightbulb, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TeachingStepAttempts } from '@/services/teachingSession'

type Props = {
  attempts?: TeachingStepAttempts
  hintLevel: 0 | 1 | 2
  completed: boolean
  children: ReactNode
}

/**
 * The evidence panel separates three states that must never merge: a saved
 * answer, the help that answer used, and course completion.
 */
export default function EvidencePanel({ attempts, hintLevel, completed, children }: Props) {
  const assistance = hintLevel === 2 ? '看过解析' : hintLevel === 1 ? '用过提示' : '未使用提示'
  return (
    <section aria-labelledby="lesson-evidence-heading" className="teach-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="lesson-evidence-heading" className="text-[16px] font-semibold leading-6 text-teach-ink">证据</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teach-outline px-2.5 py-1 text-[11px] leading-4 text-teach-ink-2">
            <ShieldCheck size={12} aria-hidden="true" />
            {attempts ? `已保存作答 · ${assistance}` : '还没有保存的作答'}
          </span>
          {completed && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teach-success/45 px-2.5 py-1 text-[11px] leading-4 text-teach-success">
              <Lightbulb size={12} aria-hidden="true" />
              课程已完成
            </span>
          )}
        </div>
      </div>
      <div className="mt-3">
        {attempts
          ? children
          : <p className="text-[12px] leading-5 text-teach-ink-3">这一步还没有保存的作答证据；提交后会保留首答和最后一答。</p>}
      </div>
      {completed && (
        <p className="mt-2 text-[11px] leading-5 text-teach-ink-3">完成只表示「学完此课」，不是判题通过，也不等于无提示的独立证据。</p>
      )}
    </section>
  )
}
