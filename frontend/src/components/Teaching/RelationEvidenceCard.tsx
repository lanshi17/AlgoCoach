import type { RelationEvidence } from '@/features/teaching/relations'
import { assistanceText, outcomeText } from './AttemptHistory'
import EvidenceStatusBadge from './EvidenceStatusBadge'

type Props = {
  evidence: RelationEvidence
  onStartReview: (lessonId: string, cardId: string) => void
  onOpenLesson: (lessonId: string) => void
}

/**
 * One relation card. The badge, the reason and the citation all come from
 * `deriveRelationEvidence`; nothing here infers mastery from Agent data.
 */
export default function RelationEvidenceCard({ evidence, onStartReview, onOpenLesson }: Props) {
  const { relation, state, label, reason, attempts, cardId } = evidence
  return (
    <article className="teach-surface teach-card-hover flex min-w-0 flex-col p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 text-[14px] font-medium leading-5 text-teach-ink">{relation.title}</h3>
        <EvidenceStatusBadge state={state} label={label} />
      </div>
      <p className="mt-2 text-[12px] leading-5 text-teach-ink-2">{relation.statement}</p>
      <p className="mt-1.5 text-[11px] leading-5 text-teach-ink-3">成立范围：{relation.scope}</p>
      {relation.counterexample && <p className="mt-1 text-[11px] leading-5 text-teach-ink-2">反例：{relation.counterexample}</p>}
      <p className="mt-2 text-[11px] leading-5 text-teach-ink-2">{reason}</p>
      <p className="mt-1 text-[11px] leading-5 text-teach-ink-3">
        证据引用：{attempts.length
          ? attempts.slice(0, 2).map(attempt => `${attempt.stepId} 第 ${attempt.attemptNo} 次（${outcomeText(attempt.outcome)}，${assistanceText(attempt.assistance)}）`).join('；')
          : '暂无可用记录'}
      </p>
      <div className="mt-auto pt-3">
        {state === 'due' && cardId
          ? (
            <button
              type="button"
              onClick={() => onStartReview(relation.lessonId, cardId)}
              className="inline-flex h-11 items-center rounded-full bg-ink-950 px-3.5 text-[12px] font-medium text-canvas transition-colors hover:bg-accent md:h-8"
            >
              开始到期回想
            </button>
          )
          : (
            <button
              type="button"
              onClick={() => onOpenLesson(relation.lessonId)}
              className="inline-flex h-11 items-center rounded-full border border-teach-outline px-3.5 text-[12px] text-teach-ink-2 transition-colors hover:border-teach-ink-3 hover:text-teach-ink md:h-8"
            >
              {state === 'none' ? '去课程看看' : '回到课程'}
            </button>
          )}
      </div>
    </article>
  )
}
