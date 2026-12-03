import type { TeachingAttempt, TeachingRecord } from '@/services/teachingSession'
import { weightedFacts } from './bfsLesson'
import { findTeachingLesson, normalizeLessonProgress } from './courses'

export type TeachingRelationType = 'implementation' | 'condition' | 'transfer'

export interface TeachingRelation {
  id: string
  title: string
  type: TeachingRelationType
  /** One sentence the learner can inspect, not a mastery score. */
  statement: string
  /** Where the relation holds — and where it stops holding. */
  scope: string
  counterexample?: string
  lessonId: string
  stepIds: readonly string[]
}

export const TEACHING_RELATIONS: readonly TeachingRelation[] = [
  {
    id: 'fifo-queue-bfs-layer-order',
    title: 'FIFO 队列让 BFS 先处理浅层',
    type: 'implementation',
    statement: '先入队的节点层数不大于后入队的节点，所以按队列顺序出队时，浅层节点先被处理。',
    scope: '每次移动成本相同、按边数分层时成立；这里说明的是处理顺序，不是「队列导致最短」的因果。',
    lessonId: 'bfs-foundations',
    stepIds: ['maze-trace'],
  },
  {
    id: 'bfs-equal-cost-shortest-path',
    title: 'BFS 只在等正代价时等于最短路',
    type: 'condition',
    statement: 'BFS 保证的是最少边数；当每条边的成本相同且为正时，最少边数才同时是最低总代价。',
    scope: '按边数处理的无权或等权正代价图；带权图需要按代价排序的算法。',
    counterexample: 'A→B 一条边但代价 10；A→C→B 两条边、总代价 2。最少边数是 1，最低总代价是 2。',
    lessonId: 'bfs-foundations',
    stepIds: ['weighted-boundary', 'maze-predict'],
  },
  {
    id: 'state-graph-word-transformation',
    title: '单词变换是状态图上的 BFS',
    type: 'transfer',
    statement: '把每个词看成状态、一次合法改字看成一条边，最短变换次数就是起点到终点的 BFS 距离。',
    scope: '词表固定、每次只改一个字母时成立；合法但更长的路线存在，不代表它最短。',
    counterexample: 'hit–hot–dot–lot–log–cog 合法但有 5 次变换；最短是 4 次，例如 hit–hot–dot–dog–cog。',
    lessonId: 'bfs-foundations',
    stepIds: ['word-transfer'],
  },
  {
    id: 'round-robin-quantum',
    title: '时间片同时影响首次响应和切换次数',
    type: 'implementation',
    statement: '较短的时间片让就绪队列中的旧进程更早重新获得 CPU，但连续片段之间的切换也会变多。',
    scope: '非抢占式到达、FIFO 就绪队列、切换成本记为 0 的固定夹具；不能直接外推到带优先级或真实开销的调度器。',
    lessonId: 'round-robin',
    stepIds: ['rr-experiment', 'rr-predict'],
  },
]

export function findTeachingRelation(relationId: string): TeachingRelation | null {
  return TEACHING_RELATIONS.find(relation => relation.id === relationId) ?? null
}

export type RelationEvidenceState = 'none' | 'touched' | 'assisted' | 'independent' | 'due'

export interface RelationEvidence {
  relation: TeachingRelation
  state: RelationEvidenceState
  label: string
  reason: string
  attempts: TeachingAttempt[]
  cardId?: string
  due?: string
}

/**
 * Derives evidence from lesson attempts only. Agent co-occurrence and mastery
 * scores are deliberately not inputs, and one correct attempt never claims the
 * whole relation is mastered.
 */
export function deriveRelationEvidence(record: TeachingRecord | null, now: Date): RelationEvidence[] {
  return TEACHING_RELATIONS.map(relation => {
    const progress = record?.lessons[relation.lessonId]
    const normalized = progress ? normalizeLessonProgress(relation.lessonId, progress) : null
    const currentVersion = findTeachingLesson(relation.lessonId)?.contentVersion
    const attempts: TeachingAttempt[] = []
    for (const stepId of relation.stepIds) {
      const stored = progress?.attemptsByStep[stepId]
      if (!stored) continue
      attempts.push(stored.first)
      if (stored.latest) attempts.push(stored.latest)
    }
    // Older course versions stay as historical evidence but never prove the
    // current content's relation.
    const firsts = relation.stepIds
      .map(stepId => progress?.attemptsByStep[stepId]?.first)
      .filter((attempt): attempt is TeachingAttempt =>
        Boolean(attempt) && attempt!.contentVersion === currentVersion)
    const independent = firsts.some(attempt =>
      (attempt.kind === 'transfer' || attempt.kind === 'boundary')
      && attempt.outcome === 'matched' && attempt.assistance === 'none')
    const dueEntry = Object.entries(record?.reviewCards ?? {})
      .filter(([, state]) => state.relationId === relation.id && Date.parse(state.card.due) <= now.getTime())
      .sort((a, b) => Date.parse(a[1].card.due) - Date.parse(b[1].card.due))[0]
    const base = { relation, attempts }
    if (dueEntry) {
      return {
        ...base,
        state: 'due',
        label: '待复习',
        reason: '这张关系卡已到期，先回想并作答，再自评。',
        cardId: dueEntry[0],
        due: dueEntry[1].card.due,
      }
    }
    if (independent) {
      return {
        ...base,
        state: 'independent',
        label: '有独立证据',
        reason: '迁移或边界题的首答独立正确；只支持这一条关系，不代表整门课已掌握。',
      }
    }
    if (attempts.some(attempt => attempt.assistance !== 'none')) {
      return { ...base, state: 'assisted', label: '有提示', reason: '先用过提示或看过解析，这一轮不算无提示证据。' }
    }
    if (normalized?.completed) {
      return { ...base, state: 'touched', label: '已接触', reason: '课程已完成，但还没有独立正确的迁移或边界首答。' }
    }
    if (attempts.length || (normalized?.migrated && progress?.status === 'completed')) {
      return {
        ...base,
        state: 'touched',
        label: '已接触',
        reason: normalized?.migrated
          ? '旧版进度已保留；当前版本还没有独立正确的迁移或边界首答。'
          : '已有课程记录，但还没有独立正确的迁移或边界首答。',
      }
    }
    return { ...base, state: 'none', label: '暂无可用记录', reason: '还没有支持这条关系的作答记录，不能据此宣称已掌握。' }
  })
}

/** Real evidence for a recommendation; falls back to the true reason rather than guessing a weakness. */
export function teachingReviewReason(record: TeachingRecord | null, lessonId: string): string {
  const attempts = record?.lessons[lessonId]?.attemptsByStep['weighted-boundary']
  const boundary = attempts?.latest ?? attempts?.first
  const current = findTeachingLesson(lessonId)?.contentVersion
  if (boundary && boundary.contentVersion === current
    && boundary.outcome === 'not_matched' && boundary.assistance === 'none'
    && confusedMinimumEdgesWithCost(boundary.answer)) {
    return '上次作答把最低代价和最少步数填成了同一个数'
  }
  return '已到期'
}

/** Only a structured answer that reuses the edge count as the cost supports this weakness. */
function confusedMinimumEdgesWithCost(answer: TeachingAttempt['answer']): boolean {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return false
  const facts = weightedFacts()
  const structured = answer as Record<string, unknown>
  const minEdges = structured.minEdges
  const minCost = structured.minCost
  return typeof minEdges === 'number' && typeof minCost === 'number'
    && minEdges === facts.minEdges
    && minCost === facts.minEdges
    && facts.minEdges !== facts.minCost
}
