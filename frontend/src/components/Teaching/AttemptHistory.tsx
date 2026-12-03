import type { TeachingAnswerValue, TeachingAssistance, TeachingStepAttempts } from '@/services/teachingSession'

/**
 * Only what the record stores: the first and the latest valid submission.
 * Old attempts are not replayed and the UI never claims they were saved.
 */
export default function AttemptHistory({ attempts }: { attempts: TeachingStepAttempts }) {
  const first = attempts.first
  const latest = attempts.latest ?? attempts.first
  return (
    <div className="space-y-1 text-[12px] leading-5">
      <p>
        <span className="text-teach-ink-3">首答：</span>
        <span className="break-words text-teach-ink-2">{answerText(first.answer)}</span>
        <span className="text-teach-ink-3">（{outcomeText(first.outcome)}，{assistanceText(first.assistance)}）</span>
      </p>
      {attempts.latest && attempts.latest.id !== first.id && (
        <p>
          <span className="text-teach-ink-3">最后一答：</span>
          <span className="break-words text-teach-ink-2">{answerText(latest.answer)}</span>
          <span className="text-teach-ink-3">（{outcomeText(latest.outcome)}，{assistanceText(latest.assistance)}）</span>
        </p>
      )}
      <p className="text-[11px] text-teach-ink-3">只保留首答和最后一答，不宣称保存全部尝试。</p>
    </div>
  )
}

export function outcomeText(outcome: 'matched' | 'not_matched' | 'observed'): string {
  return outcome === 'matched' ? '正确' : outcome === 'not_matched' ? '未匹配' : '已观察'
}

export function assistanceText(assistance: TeachingAssistance): string {
  return assistance === 'none' ? '无提示' : assistance === 'hint' ? '有提示' : '看过解析'
}

export function answerText(answer: TeachingAnswerValue | undefined): string {
  if (answer === undefined) return '无'
  if (typeof answer === 'string' || typeof answer === 'number' || typeof answer === 'boolean') return String(answer)
  if (Array.isArray(answer)) return answer.length ? answer.join('、') : '空'
  if (Array.isArray(answer.route)) return `${answer.route.join(' → ')}（${answer.changes} 次）`
  return Object.entries(answer).map(([key, value]) => `${key}=${Array.isArray(value) ? value.join('/') : value}`).join('，')
}
