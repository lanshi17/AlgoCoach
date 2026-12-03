import type { LearningProgressSnapshot } from '@/services/teachingHome'

/**
 * Reads the prebuilt snapshot only. It never re-reads storage, lessons or the
 * review queue, so the home page keeps one source for "what is saved".
 */
export default function LearningProgressSummary({ progress }: { progress: LearningProgressSnapshot | null }) {
  if (!progress) return null
  const hasLesson = Boolean(progress.lessonId && progress.lessonTitle)
  const stepLabel = hasLesson
    ? `第 ${progress.stepIndex + 1} / ${progress.stepTotal} 步`
    : '还没有进行中的课程'
  const stepDetail = hasLesson
    ? [progress.lessonTitle, progress.stepTitle].filter(Boolean).join(' · ')
    : '开始一门课程后，这里会显示当前步骤。'
  const review = progress.nextReview
  return (
    <section aria-labelledby="learning-progress-heading" className="teach-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="learning-progress-heading" className="teach-section-title">学习进度</h2>
        <p className="text-meta text-teach-ink-3">
          已完成 {progress.completedLessons} / {progress.totalLessons} 门内置课程
        </p>
      </div>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="meta-label text-teach-ink-3">当前课程步骤</dt>
          <dd className="mt-1 text-[18px] font-semibold leading-6 tracking-num text-teach-ink">{stepLabel}</dd>
          <dd className="mt-1 break-words text-[12px] leading-5 text-teach-ink-2">{stepDetail}</dd>
        </div>
        <div className="min-w-0">
          <dt className="meta-label text-teach-ink-3">已保存证据</dt>
          <dd className="mt-1 text-[18px] font-semibold leading-6 tracking-num text-teach-ink">{progress.savedEvidence} 条</dd>
          <dd className="mt-1 text-[12px] leading-5 text-teach-ink-2">只保留每步的首答和最后一答，不宣称保存全部尝试。</dd>
        </div>
        <div className="min-w-0">
          <dt className="meta-label text-teach-ink-3">下一张复习卡</dt>
          <dd className="mt-1 break-words text-[14px] font-semibold leading-6 text-teach-ink">
            {review ? review.title : '暂无复习卡'}
          </dd>
          <dd className="mt-1 text-[12px] leading-5 text-teach-ink-2">
            {review
              ? `${review.dueNow ? '已到期' : '计划到期'}：${formatDate(review.due)}`
              : '完成带复习卡的课程后才会安排。'}
          </dd>
        </div>
      </dl>
    </section>
  )
}

export function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })
    : iso
}
